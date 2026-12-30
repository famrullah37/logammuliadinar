import "server-only";
import { randomInt } from "node:crypto";
import { BusinessError, PG, pgErrorCode, withTransaction, type Tx } from "./db";
import { changeStock, lockPriceRow } from "./ledger";
import { applyBuybackStatus, applyOrderStatus, type Actor, type StatusResult } from "./receipts";

/**
 * Transaksi langsung di toko (offline) yang diinput admin. Langsung berstatus selesai dalam
 * satu transaksi database: stok, kas, penyisihan zakat (penjualan), dan nota terbit sekaligus,
 * memakai logika yang sama dengan pesanan/buyback online.
 */

export interface StoreCustomer {
  /** Pengguna panel yang memproses transaksi (jejak audit). */
  actor: Actor;
  /** S-15: kunci dari klien; kiriman ulang dengan kunci sama tidak membuat transaksi kedua */
  idempotencyKey?: string | null;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
}

/** Satu baris keranjang kasir. */
export interface StoreLine {
  priceId: string;
  quantity: number;
  /** Harga khusus per keping (hanya admin). Kosong = harga hari ini. */
  unitPrice?: number;
}

export interface StoreSaleInput extends StoreCustomer {
  lines: StoreLine[];
  paymentMethod: "cash" | "transfer";
}

export interface StoreBuybackInput extends StoreCustomer {
  lines: StoreLine[];
  payoutMethod: "cash" | "transfer";
  bank: { bank: string; number: string; holder: string } | null;
  hasCertificate: boolean;
  hasPackaging: boolean;
}

const today = () => new Date().toISOString().slice(0, 10).replace(/-/g, "");
const MAX_ATTEMPTS = 8;

/** Kunci baris harga semua produk di keranjang (urut id agar tidak saling menunggu). */
async function lockLines(tx: Tx, lines: StoreLine[]) {
  const sorted = [...lines].sort((a, b) => a.priceId.localeCompare(b.priceId));
  const out: (StoreLine & { variant_id: string; brand_id: string; row: NonNullable<Awaited<ReturnType<typeof lockPriceRow>>> })[] = [];
  for (const l of sorted) {
    const ids = await tx.queryOne<{ variant_id: string; brand_id: string }>(
      "SELECT variant_id, brand_id FROM prices WHERE id = $1",
      [l.priceId],
    );
    if (!ids) throw new BusinessError("Produk tidak ditemukan", 404);
    const row = await lockPriceRow(tx, ids.variant_id, ids.brand_id);
    if (!row) throw new BusinessError("Produk tidak ditemukan", 404);
    out.push({ ...l, ...ids, row });
  }
  // Kembalikan dalam urutan keranjang (urutan baris di nota).
  return lines.map((l) => out.find((o) => o.priceId === l.priceId)!);
}

/** Sisipkan baris dengan nomor acak; ulangi bila nomor bentrok. */
async function insertWithNumber<T>(tx: Tx, prefix: string, sql: string, values: unknown[]): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    await tx.query("SAVEPOINT store_insert");
    try {
      const row = await tx.queryOne<T>(sql, [`${prefix}-${today()}-${randomInt(1000, 10000)}`, ...values]);
      await tx.query("RELEASE SAVEPOINT store_insert");
      return row!;
    } catch (err) {
      await tx.query("ROLLBACK TO SAVEPOINT store_insert");
      if (pgErrorCode(err) === PG.UNIQUE_VIOLATION && attempt < MAX_ATTEMPTS) continue;
      throw err;
    }
  }
}

export type StoreResult = StatusResult & { number: string; total: number };

/** Transaksi dengan kunci idempotensi ini sudah pernah diproses (hasilnya diambil ulang oleh route). */
export class DuplicateStoreRequest extends Error {}

/**
 * S-15: klaim kunci di awal transaksi. Bila kunci sedang dipakai transaksi lain yang belum selesai,
 * INSERT menunggu; setelah transaksi itu commit, kunci dianggap duplikat. Bila transaksi itu gagal
 * (rollback), kunci bebas lagi sehingga kiriman ulang diproses normal.
 */
async function claimKey(tx: Tx, input: StoreCustomer) {
  if (!input.idempotencyKey) return;
  const claimed = await tx.queryOne(
    "INSERT INTO store_idempotency (key, user_id) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING RETURNING key",
    [input.idempotencyKey, input.actor.id],
  );
  if (!claimed) throw new DuplicateStoreRequest();
}
async function saveResult(tx: Tx, input: StoreCustomer, result: StoreResult) {
  if (!input.idempotencyKey) return;
  await tx.query("UPDATE store_idempotency SET result = $2 WHERE key = $1", [input.idempotencyKey, JSON.stringify(result)]);
}

export function createStoreSale(input: StoreSaleInput): Promise<StoreResult> {
  return withTransaction(async (tx) => {
    await claimKey(tx, input);
    const lines = await lockLines(tx, input.lines);
    const priced = lines.map((l) => {
      if (l.row.stock !== null && l.row.stock < l.quantity) {
        throw new BusinessError(l.row.stock === 0 ? "Stok salah satu produk habis" : `Stok tidak cukup (tersisa ${l.row.stock})`);
      }
      const unit = l.unitPrice ?? Number(l.row.harga_beli);
      if (!(unit > 0)) throw new BusinessError("Harga jual produk ini belum diisi", 400);
      return { ...l, unit, subtotal: unit * l.quantity };
    });
    const total = priced.reduce((s, l) => s + l.subtotal, 0);
    const order = await insertWithNumber<{ id: string; order_number: string }>(
      tx,
      "TK",
      `INSERT INTO orders (
         order_number, total_harga,
         buyer_name, buyer_phone, buyer_email, delivery_method, payment_method, notes, channel, created_by
       ) VALUES ($1,$2,$3,$4,$5,'pickup',$6,$7,'store',$8)
       RETURNING id, order_number`,
      [total, input.name, input.phone, input.email, input.paymentMethod, input.notes, input.actor.id],
    );
    let line = 0;
    for (const l of priced) {
      await tx.query(
        `INSERT INTO order_items (order_id, line, variant_id, brand_id, quantity, harga_beli, subtotal, stock_held)
         VALUES ($1, $2, $3, $4, $5, $6, $7, true)`,
        [order.id, ++line, l.variant_id, l.brand_id, l.quantity, l.unit, l.subtotal],
      );
      await changeStock(tx, l.row, -l.quantity, "order", order.order_number);
    }
    const done = await applyOrderStatus(tx, order.id, "completed", input.actor);
    const result = { ...done!, number: order.order_number, total };
    await saveResult(tx, input, result);
    return result;
  });
}

export function createStoreBuyback(input: StoreBuybackInput): Promise<StoreResult> {
  return withTransaction(async (tx) => {
    await claimKey(tx, input);
    const lines = await lockLines(tx, input.lines);
    const priced = lines.map((l) => {
      const unit = l.unitPrice ?? Number(l.row.harga_buyback);
      if (!(unit > 0)) throw new BusinessError("Harga buyback produk ini belum diisi", 400);
      return { ...l, unit, subtotal: unit * l.quantity };
    });
    const total = priced.reduce((s, l) => s + l.subtotal, 0);
    const req = await insertWithNumber<{ id: string; request_number: string }>(
      tx,
      "BB",
      `INSERT INTO buyback_requests (
         request_number, total_estimasi,
         seller_name, seller_phone, seller_email, has_certificate, has_packaging, handover_method, notes,
         channel, payout_method, seller_bank, seller_account_number, seller_account_holder, created_by
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,'store',$8,'store',$9,$10,$11,$12,$13)
       RETURNING id, request_number`,
      [total, input.name, input.phone, input.email, input.hasCertificate, input.hasPackaging, input.notes,
        input.payoutMethod, input.bank?.bank ?? null, input.bank?.number ?? null, input.bank?.holder ?? null, input.actor.id],
    );
    let line = 0;
    for (const l of priced) {
      await tx.query(
        `INSERT INTO buyback_items (buyback_id, line, variant_id, brand_id, quantity, harga_buyback, subtotal)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [req.id, ++line, l.variant_id, l.brand_id, l.quantity, l.unit, l.subtotal],
      );
    }
    const done = await applyBuybackStatus(tx, req.id, "completed", total, input.actor);
    const result = { ...done!, number: req.request_number, total };
    await saveResult(tx, input, result);
    return result;
  });
}
