import { NextRequest, NextResponse } from "next/server";
import { BusinessError, queryOne, withTransaction } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { addAutoCash, changeStock } from "@/lib/ledger";
import { UUID_RE } from "@/lib/queries";
import { audit } from "@/lib/audit";

type Body = { mode?: "set" | "adjust" | "purchase" | "untrack" | "visibility" | "backorder"; value?: unknown; unit_cost?: unknown; note?: unknown; show_when_empty?: unknown; backorder_limit?: unknown };

/**
 * Admin: ubah stok satu baris harga (brand × pecahan).
 * - purchase: stok masuk dari pusat (jumlah + harga beli per keping) → lot FIFO baru + kas keluar otomatis
 * - set: tetapkan jumlah stok (stock opname / mulai melacak); selisih + jadi lot, selisih − diambil FIFO
 * - adjust: tambah/kurangi (±); tambah jadi lot, kurang diambil FIFO
 * - untrack: berhenti melacak stok (tidak dibatasi)
 * - backorder: { backorder_limit } — batas keping inden (null = tanpa batas, 0 = tidak boleh)
 * - visibility: { show_when_empty } — barang ini tetap tampil di daftar publik saat stoknya kosong atau tidak
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as Body;

  if (body.mode === "backorder") {
    const raw = body.backorder_limit;
    const limit = raw === null || raw === "" ? null : Number(raw);
    if (limit !== null && (!Number.isInteger(limit) || limit < 0 || limit > 100000)) {
      return NextResponse.json({ error: "Batas inden harus bilangan bulat ≥ 0 (kosong = tanpa batas)" }, { status: 400 });
    }
    try {
      const row = await queryOne<{ backorder_limit: number | null }>(
        "UPDATE prices SET backorder_limit = $1 WHERE id = $2 RETURNING backorder_limit",
        [limit, id],
      );
      if (!row) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
      await audit(req, "stock.backorder_limit", { target: id, detail: { backorder_limit: limit } });
      return NextResponse.json(row);
    } catch (err) {
      console.error("PATCH /api/admin/stock/[id] (backorder)", err);
      return NextResponse.json({ error: "Gagal menyimpan batas inden" }, { status: 500 });
    }
  }

  if (body.mode === "visibility") {
    if (typeof body.show_when_empty !== "boolean") return NextResponse.json({ error: "Pilihan tampil tidak valid" }, { status: 400 });
    try {
      const row = await queryOne<{ show_when_empty: boolean }>(
        "UPDATE prices SET show_when_empty = $1 WHERE id = $2 RETURNING show_when_empty",
        [body.show_when_empty, id],
      );
      if (!row) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });
      await audit(req, "stock.visibility", { target: id, detail: { show_when_empty: body.show_when_empty } });
      return NextResponse.json(row);
    } catch (err) {
      console.error("PATCH /api/admin/stock/[id] (visibility)", err);
      return NextResponse.json({ error: "Gagal menyimpan pilihan tampil" }, { status: 500 });
    }
  }
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 300) || null : null;
  const value = Number(body.value);
  const hasCost = body.unit_cost !== undefined && body.unit_cost !== null && body.unit_cost !== "";
  const unitCost = hasCost ? Number(body.unit_cost) : undefined;

  if (body.mode !== "untrack" && (!Number.isInteger(value) || Math.abs(value) > 1_000_000)) {
    return NextResponse.json({ error: "Jumlah harus bilangan bulat" }, { status: 400 });
  }
  if (unitCost !== undefined && (!Number.isFinite(unitCost) || unitCost < 0 || unitCost > 1e12)) {
    return NextResponse.json({ error: "Harga modal tidak valid" }, { status: 400 });
  }

  try {
    const result = await withTransaction(async (tx) => {
      const row = await tx.queryOne<{ id: string; stock: number | null; label: string }>(
        `SELECT pr.id, pr.stock, b.name || ' ' || p.name || ' ' || v.type_name AS label
           FROM prices pr JOIN brands b ON b.id = pr.brand_id
           JOIN product_variants v ON v.id = pr.variant_id JOIN products p ON p.id = v.product_id
          WHERE pr.id = $1 FOR UPDATE OF pr`,
        [id],
      );
      if (!row) throw new BusinessError("Tidak ditemukan", 404);
      const tracked = { id: row.id, stock: row.stock };

      switch (body.mode) {
        case "untrack":
          await tx.query("UPDATE prices SET stock = NULL WHERE id = $1", [id]);
          await tx.query("UPDATE stock_lots SET qty_remaining = 0 WHERE price_id = $1 AND qty_remaining > 0", [id]);
          return { stock: null };

        case "purchase": {
          if (value <= 0) throw new BusinessError("Jumlah stok masuk harus lebih dari 0", 400);
          if (unitCost === undefined || unitCost <= 0) throw new BusinessError("Harga beli dari pusat per keping wajib diisi", 400);
          if (tracked.stock === null) {
            await tx.query("UPDATE prices SET stock = 0 WHERE id = $1", [id]); // mulai dilacak
            tracked.stock = 0;
          }
          const stock = await changeStock(tx, tracked, value, "purchase", null, note, unitCost);
          await addAutoCash(
            tx, "out", value * unitCost, "pembelian_stok",
            `Pembelian dari pusat: ${row.label} × ${value} @ ${unitCost.toLocaleString("id-ID")}${note ? ` (${note})` : ""}`,
            `STOK-${id.slice(0, 8)}`,
          );
          return { stock };
        }

        case "set": {
          if (value < 0) throw new BusinessError("Stok tidak boleh negatif", 400);
          if (tracked.stock === null) {
            await tx.query("UPDATE prices SET stock = 0 WHERE id = $1", [id]);
            tracked.stock = 0;
          }
          const diff = value - tracked.stock;
          if (diff === 0) return { stock: value };
          return { stock: await changeStock(tx, tracked, diff, "set", null, note ?? "Set stok", unitCost) };
        }

        case "adjust": {
          if (tracked.stock === null) throw new BusinessError("Stok belum dilacak. Tetapkan jumlah stok terlebih dahulu.", 400);
          if (value === 0) throw new BusinessError("Jumlah penyesuaian tidak boleh 0", 400);
          return { stock: await changeStock(tx, tracked, value, "adjust", null, note, unitCost) };
        }

        default:
          throw new BusinessError("Mode tidak valid", 400);
      }
    });
    await audit(req, `stock.${body.mode}`, { target: id, detail: { value: body.mode === "untrack" ? null : value, unit_cost: unitCost ?? null, note, stock: result.stock } });
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof BusinessError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("PATCH /api/admin/stock/[id]", err);
    return NextResponse.json({ error: "Gagal mengubah stok" }, { status: 500 });
  }
}
