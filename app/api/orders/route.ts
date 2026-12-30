import { NextRequest, NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { BusinessError, PG, pgErrorCode, queryOne, withTransaction, type Tx } from "@/lib/db";
import { changeStock, lockPriceRow } from "@/lib/ledger";
import { expireStaleOrders } from "@/lib/order-expiry";
import { UUID_RE } from "@/lib/queries";
import { rateLimit } from "@/lib/rate-limit";
import { isValidEmail, isValidPhone, LIMITS, normalizePhone, tooLong } from "@/lib/validate";
import type { CreateOrderPayload } from "@/lib/types";

function generateOrderNumber(): string {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `LMD-${date}-${randomInt(1000, 10000)}`;
}

const MAX_INSERT_ATTEMPTS = 8;
/** Batas keping per produk (baris keranjang) pesanan online (stok ditahan sampai dibayar). Lebih dari ini lewat WhatsApp/toko. */
const ONLINE_MAX_QTY = 20;
/** Maks. jenis produk (baris) dalam satu pesanan online. */
const ONLINE_MAX_LINES = 10;
const KODE_UNIK_MIN = 100;
const KODE_UNIK_MAX = 999;
/** A-05: pesanan transfer "Menunggu" per nomor HP — satu pembeli tidak bisa menahan banyak kode unik. */
const MAX_PENDING_TRANSFER_PER_PHONE = 3;

/**
 * Kode unik transfer 100–999. Diutamakan 3 digit terakhir nomor HP pembeli (mudah dicocokkan admin);
 * bila sudah dipakai pesanan "Menunggu" lain dengan total harga sama, atau di luar rentang (mis. …045),
 * dipilih acak dari kode yang masih kosong. Kode cukup unik per total harga: transfer hanya tertukar bila
 * nominalnya sama persis. Unique index (total_harga, kode_unik) di DB tetap menjaga saat bersamaan.
 * Mengembalikan null bila semua kode untuk total itu sedang terpakai.
 */
async function pickKodeUnik(tx: Tx, totalHarga: number, phone: string): Promise<number | null> {
  const used = new Set(
    (await tx.query<{ kode_unik: number }>(
      "SELECT kode_unik FROM orders WHERE status = 'pending' AND kode_unik IS NOT NULL AND total_harga = $1",
      [totalHarga],
    )).map((r) => r.kode_unik),
  );
  const fromPhone = Number(phone.slice(-3));
  if (fromPhone >= KODE_UNIK_MIN && fromPhone <= KODE_UNIK_MAX && !used.has(fromPhone)) return fromPhone;
  const free: number[] = [];
  for (let k = KODE_UNIK_MIN; k <= KODE_UNIK_MAX; k++) if (!used.has(k)) free.push(k);
  return free.length ? free[randomInt(0, free.length)] : null;
}

// Publik (guest checkout): buat pesanan baru dengan snapshot harga saat ini.
export async function POST(req: NextRequest) {
  let body: CreateOrderPayload;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body tidak valid" }, { status: 400 });
  }

  const { buyer_name, buyer_phone, delivery_method, payment_method } = body;
  if (!buyer_name?.trim() || !buyer_phone?.trim() || !delivery_method || !payment_method) {
    return NextResponse.json({ error: "Field wajib tidak lengkap" }, { status: 400 });
  }
  // Keranjang: items[] (1–10 produk). Bentuk lama satu produk tetap diterima.
  const rawLines: unknown[] = Array.isArray(body.items)
    ? body.items
    : body.variant_id || body.brand_id ? [{ variant_id: body.variant_id, brand_id: body.brand_id, quantity: body.quantity }] : [];
  if (rawLines.length === 0) return NextResponse.json({ error: "Keranjang masih kosong" }, { status: 400 });
  if (rawLines.length > ONLINE_MAX_LINES) {
    return NextResponse.json({ error: `Maksimal ${ONLINE_MAX_LINES} jenis produk per pesanan online.` }, { status: 400 });
  }
  const merged = new Map<string, { variant_id: string; brand_id: string; quantity: number }>();
  for (const l of rawLines as { variant_id?: unknown; brand_id?: unknown; quantity?: unknown }[]) {
    if (typeof l?.variant_id !== "string" || typeof l?.brand_id !== "string" || !UUID_RE.test(l.variant_id) || !UUID_RE.test(l.brand_id)) {
      return NextResponse.json({ error: "Produk tidak valid" }, { status: 400 });
    }
    const q = l.quantity;
    if (typeof q !== "number" || !Number.isInteger(q) || q < 1) {
      return NextResponse.json({ error: "Jumlah tiap produk minimal 1 keping" }, { status: 400 });
    }
    const key = `${l.variant_id}|${l.brand_id}`;
    const prev = merged.get(key);
    merged.set(key, { variant_id: l.variant_id, brand_id: l.brand_id, quantity: (prev?.quantity ?? 0) + q });
  }
  // Urutan keranjang dipakai untuk nomor baris di nota; penguncian memakai urutan tetap (variant, brand)
  // agar dua pesanan bersamaan tidak saling menunggu (deadlock).
  const lines = [...merged.values()];
  const lockOrder = [...lines].sort((a, b) => (a.variant_id + a.brand_id).localeCompare(b.variant_id + b.brand_id));
  if (lines.some((l) => l.quantity > ONLINE_MAX_QTY)) {
    return NextResponse.json(
      { error: `Jumlah per produk pada pesanan online 1–${ONLINE_MAX_QTY} keping. Untuk jumlah lebih besar, hubungi kami via WhatsApp.` },
      { status: 400 },
    );
  }
  const multi = lines.length > 1;
  if (!["pickup", "delivery"].includes(delivery_method)) {
    return NextResponse.json({ error: "Metode pengiriman tidak valid" }, { status: 400 });
  }
  if (payment_method !== "transfer" && payment_method !== "cod") {
    return NextResponse.json({ error: "Metode pembayaran tidak valid" }, { status: 400 });
  }
  const isDelivery = delivery_method === "delivery";
  if (isDelivery && !body.delivery_address?.trim()) {
    return NextResponse.json({ error: "Alamat pengiriman wajib diisi" }, { status: 400 });
  }
  if (isDelivery && !body.delivery_city?.trim()) {
    return NextResponse.json({ error: "Kota tujuan wajib diisi" }, { status: 400 });
  }
  if (isDelivery && !/^\d{5}$/.test(body.delivery_postal_code?.trim() ?? "")) {
    return NextResponse.json({ error: "Kode pos harus 5 digit" }, { status: 400 });
  }
  if (!isValidPhone(buyer_phone)) {
    return NextResponse.json({ error: "Nomor WhatsApp tidak valid" }, { status: 400 });
  }
  if (body.buyer_email?.trim() && !isValidEmail(body.buyer_email.trim())) {
    return NextResponse.json({ error: "Email tidak valid" }, { status: 400 });
  }
  const lengthError = tooLong([
    ["Nama", buyer_name, LIMITS.name],
    ["Alamat", body.delivery_address, LIMITS.address],
    ["Kota", body.delivery_city, LIMITS.city],
    ["Kode pos", body.delivery_postal_code, LIMITS.postal],
    ["Catatan", body.notes, LIMITS.notes],
  ]);
  if (lengthError) return NextResponse.json({ error: lengthError }, { status: 400 });

  // Dihitung setelah validasi agar salah isi form tidak menghabiskan jatah.
  const limited = await rateLimit("order", req);
  if (limited) return limited;

  // Lepas stok & kode unik dari pesanan lama yang tidak pernah dikonfirmasi.
  await expireStaleOrders();

  if (payment_method === "transfer") {
    const pending = await queryOne<{ n: number }>(
      "SELECT count(*)::int AS n FROM orders WHERE status = 'pending' AND channel = 'online' AND payment_method = 'transfer' AND buyer_phone = $1",
      [normalizePhone(buyer_phone)],
    );
    if ((pending?.n ?? 0) >= MAX_PENDING_TRANSFER_PER_PHONE) {
      return NextResponse.json(
        { error: "Masih ada pesanan transfer dari nomor ini yang menunggu pembayaran. Selesaikan pembayaran pesanan sebelumnya atau hubungi kami via WhatsApp." },
        { status: 429 },
      );
    }
  }

  try {
    const order = await withTransaction(async (tx) => {
      // Kunci tiap baris harga: snapshot harga + cek & potong stok tanpa balapan.
      const locked: { variant_id: string; brand_id: string; quantity: number; harga: number; backorder: boolean;
        row: NonNullable<Awaited<ReturnType<typeof lockPriceRow>>> }[] = [];
      for (const l of lockOrder) {
        const row = await lockPriceRow(tx, l.variant_id, l.brand_id);
        if (!row) throw new BusinessError("Harga tidak ditemukan untuk kombinasi produk dan brand ini", 404);
        if (!(Number(row.harga_beli) > 0)) throw new BusinessError("Harga produk ini belum tersedia. Hubungi admin.", 409);
        // Stok kurang / kosong → baris tetap dicatat tanpa memotong stok; dipotong nanti saat barang tersedia.
        // Batas per barang (admin, menu Stok): NULL = tanpa batas, 0 = sesuai stok, N = maks. N keping melebihi stok.
        const backorder = row.stock !== null && row.stock < l.quantity;
        if (backorder && row.backorder_limit !== null) {
          const inden = await tx.queryOne<{ n: number }>(
            `SELECT COALESCE(SUM(i.quantity), 0)::int AS n FROM order_items i JOIN orders o ON o.id = i.order_id
              WHERE i.variant_id = $1 AND i.brand_id = $2 AND NOT i.stock_held AND o.status IN ('pending', 'confirmed')`,
            [l.variant_id, l.brand_id],
          );
          if ((inden?.n ?? 0) + l.quantity > row.backorder_limit) {
            throw new BusinessError(
              row.stock === 0
                ? multi
                  ? "Maaf, salah satu produk di keranjang sedang kosong dan belum bisa dipesan. Hapus produk itu atau hubungi kami via WhatsApp."
                  : "Maaf, stok produk ini sedang kosong dan belum bisa dipesan. Silakan hubungi kami via WhatsApp."
                : multi
                  ? "Jumlah salah satu produk di keranjang melebihi stok yang tersedia saat ini. Kurangi jumlahnya atau hubungi kami via WhatsApp."
                  : "Jumlah yang dipesan melebihi stok yang tersedia saat ini. Kurangi jumlah atau hubungi kami via WhatsApp.",
            );
          }
        }
        locked.push({ ...l, harga: Number(row.harga_beli), backorder, row });
      }
      const priced = lines.map((l) => locked.find((x) => x.variant_id === l.variant_id && x.brand_id === l.brand_id)!);

      const totalHarga = priced.reduce((s, l) => s + l.harga * l.quantity, 0);
      const allHeld = priced.every((l) => !l.backorder);
      const values = [
        totalHarga,
        buyer_name.trim(),
        normalizePhone(buyer_phone),
        body.buyer_email?.trim() || null,
        delivery_method,
        isDelivery ? body.delivery_address?.trim() || null : null,
        isDelivery ? body.delivery_city?.trim() || null : null,
        isDelivery ? body.delivery_postal_code?.trim() || null : null,
        payment_method,
        body.notes?.trim() || null,
      ];

      for (let attempt = 1; ; attempt++) {
        let kodeUnik: number | null = null;
        if (payment_method === "transfer") {
          // Percobaan pertama memakai ujung HP; setelah bentrok (bersamaan), acak.
          kodeUnik = await pickKodeUnik(tx, totalHarga, attempt === 1 ? normalizePhone(buyer_phone) : "");
          if (kodeUnik === null) {
            throw new BusinessError("Antrean transfer sedang penuh. Silakan coba beberapa saat lagi atau pilih COD.", 503);
          }
        }
        await tx.query("SAVEPOINT insert_order");
        try {
          const created = await tx.queryOne<{ id: string; order_number: string }>(
            `INSERT INTO orders (
               order_number, total_harga,
               buyer_name, buyer_phone, buyer_email, delivery_method,
               delivery_address, delivery_city, delivery_postal_code, payment_method, notes,
               kode_unik, total_transfer, stock_held
             ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
             RETURNING id, order_number, total_harga, kode_unik, total_transfer, ongkir, total_bayar, payment_method, delivery_method, status, NOT stock_held AS backorder`,
            [generateOrderNumber(), ...values, kodeUnik, kodeUnik === null ? null : totalHarga + kodeUnik, allHeld],
          );
          await tx.query("RELEASE SAVEPOINT insert_order");
          let line = 0;
          for (const l of priced) {
            await tx.query(
              `INSERT INTO order_items (order_id, line, variant_id, brand_id, quantity, harga_beli, subtotal, stock_held)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
              [created!.id, ++line, l.variant_id, l.brand_id, l.quantity, l.harga, l.harga * l.quantity, !l.backorder],
            );
            if (!l.backorder) await changeStock(tx, l.row, -l.quantity, "order", created!.order_number);
          }
          return created;
        } catch (err) {
          await tx.query("ROLLBACK TO SAVEPOINT insert_order");
          // Nomor pesanan atau kode unik bentrok → pilih ulang keduanya.
          if (pgErrorCode(err) === PG.UNIQUE_VIOLATION && attempt < MAX_INSERT_ATTEMPTS) continue;
          throw err;
        }
      }
    });
    return NextResponse.json({ success: true, order }, { status: 201 });
  } catch (err) {
    if (err instanceof BusinessError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("POST /api/orders", err);
    return NextResponse.json({ error: "Terjadi kesalahan server" }, { status: 500 });
  }
}
