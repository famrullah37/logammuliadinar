import { NextRequest, NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { BusinessError, query, queryOne, withTransaction } from "@/lib/db";
import { getSessionUser, requireAdmin } from "@/lib/auth";
import { addAutoCash, changeStock } from "@/lib/ledger";
import { UUID_RE } from "@/lib/queries";
import { audit } from "@/lib/audit";

/** Admin: daftar nama vendor yang pernah dipakai (saran isian), terbaru dulu. */
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  const rows = await query<{ vendor: string }>(
    `SELECT vendor FROM stock_lots WHERE vendor IS NOT NULL GROUP BY vendor ORDER BY max(created_at) DESC LIMIT 50`,
  );
  return NextResponse.json({ vendors: rows.map((r) => r.vendor) });
}

/** Maks. baris produk dalam satu faktur stok masuk. */
const MAX_LINES = 50;
const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

interface Line { priceId: string; quantity: number; unitCost: number }

/**
 * Admin: stok masuk dari pusat untuk BANYAK produk sekaligus (satu faktur).
 * Satu transaksi: tiap baris → lot FIFO baru (modal per keping) + stok bertambah; kas keluar dicatat SEKALI
 * sebesar total faktur. Header Idempotency-Key mencegah faktur tercatat dua kali (klik ganda / jaringan putus).
 */
export async function POST(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const me = await getSessionUser();
  if (!me) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });

  const body = (await req.json().catch(() => null)) as { items?: unknown; note?: unknown; vendor?: unknown } | null;
  if (!body || !Array.isArray(body.items) || body.items.length === 0) return bad("Isi minimal satu produk");
  if (body.items.length > MAX_LINES) return bad(`Maksimal ${MAX_LINES} baris per faktur`);
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 200) || null : null;
  const vendor = typeof body.vendor === "string" ? body.vendor.trim().replace(/\s+/g, " ") : "";
  if (!vendor) return bad("Nama vendor wajib diisi");
  if (vendor.length > 120) return bad("Nama vendor maksimal 120 karakter");

  const lines: Line[] = [];
  for (const it of body.items as { price_id?: unknown; quantity?: unknown; unit_cost?: unknown }[]) {
    if (typeof it?.price_id !== "string" || !UUID_RE.test(it.price_id)) return bad("Pilih produk di setiap baris");
    const quantity = Number(it.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100_000) return bad("Jumlah harus bilangan bulat lebih dari 0");
    const unitCost = Number(it.unit_cost);
    if (!Number.isFinite(unitCost) || unitCost <= 0 || unitCost > 1e12) return bad("Harga pembelian per keping wajib diisi");
    lines.push({ priceId: it.price_id, quantity, unitCost });
  }

  const idem = req.headers.get("idempotency-key")?.trim() || null;
  if (idem && !/^[A-Za-z0-9_-]{8,100}$/.test(idem)) return bad("Idempotency-Key tidak valid");
  const idemKey = idem ? `${me.id}:stok:${idem}` : null;

  try {
    const result = await withTransaction(async (tx) => {
      if (idemKey) {
        const claimed = await tx.queryOne(
          "INSERT INTO store_idempotency (key, user_id) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING RETURNING key",
          [idemKey, me.id],
        );
        if (!claimed) return null; // faktur yang sama sudah/sedang diproses
      }
      const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
      const ref = `STOK-${date}-${randomInt(1000, 10000)}`;
      // Kunci baris harga dalam urutan id tetap (tidak saling menunggu).
      const ids = [...new Set(lines.map((l) => l.priceId))].sort();
      const rows = new Map<string, { id: string; stock: number | null; label: string }>();
      for (const id of ids) {
        const row = await tx.queryOne<{ id: string; stock: number | null; label: string }>(
          `SELECT pr.id, pr.stock, b.name || ' ' || p.name || ' ' || v.type_name AS label
             FROM prices pr JOIN brands b ON b.id = pr.brand_id
             JOIN product_variants v ON v.id = pr.variant_id JOIN products p ON p.id = v.product_id
            WHERE pr.id = $1 FOR UPDATE OF pr`,
          [id],
        );
        if (!row) throw new BusinessError("Salah satu produk tidak ditemukan (mungkin sudah dihapus). Muat ulang halaman.", 404);
        if (row.stock === null) {
          await tx.query("UPDATE prices SET stock = 0 WHERE id = $1", [id]); // mulai dilacak
          row.stock = 0;
        }
        rows.set(id, row);
      }
      let total = 0;
      for (const l of lines) {
        const row = rows.get(l.priceId)!;
        row.stock = await changeStock(tx, row, l.quantity, "purchase", ref, note, l.unitCost);
        total += l.quantity * l.unitCost;
      }
      // Asal barang di setiap lot faktur ini.
      await tx.query("UPDATE stock_lots SET vendor = $1 WHERE ref = $2", [vendor, ref]);
      const pieces = lines.reduce((s, l) => s + l.quantity, 0);
      const detail = lines.map((l) => `${rows.get(l.priceId)!.label} × ${l.quantity} @ ${l.unitCost.toLocaleString("id-ID")}`).join("; ");
      const desc = `Pembelian dari ${vendor}${note ? ` (${note})` : ""}: ${detail}`;
      await addAutoCash(tx, "out", total, "pembelian_stok", desc.length > 500 ? `${desc.slice(0, 497)}...` : desc, ref);
      const out = { ref, vendor, lines: lines.length, pieces, total };
      if (idemKey) await tx.query("UPDATE store_idempotency SET result = $2 WHERE key = $1", [idemKey, JSON.stringify(out)]);
      return out;
    });
    if (!result) {
      const prev = await queryOne<{ result: unknown }>("SELECT result FROM store_idempotency WHERE key = $1", [idemKey]);
      if (prev?.result) return NextResponse.json(prev.result, { status: 200 });
      return NextResponse.json({ error: "Faktur yang sama sedang diproses. Muat ulang halaman Stok." }, { status: 409 });
    }
    await audit(req, "stock.purchase_batch", { userId: me.id, email: me.email, target: result.ref,
      detail: { vendor: result.vendor, lines: result.lines, pieces: result.pieces, total: result.total, note } });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof BusinessError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("POST /api/admin/stock/purchase", err);
    return NextResponse.json({ error: "Gagal menyimpan stok masuk" }, { status: 500 });
  }
}
