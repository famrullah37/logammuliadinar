import "server-only";
import { randomBytes } from "node:crypto";
import { BusinessError, queryOne, withTransaction, type Tx } from "./db";
import { addAutoCash, changeStock, lockPriceRow, syncZakatReserve } from "./ledger";

export type TxStatus = "pending" | "confirmed" | "completed" | "cancelled";
export const TX_STATUSES: TxStatus[] = ["pending", "confirmed", "completed", "cancelled"];

/** Token link nota: 24 byte acak → 32 karakter base64url, tidak bisa ditebak. */
const newToken = () => randomBytes(24).toString("base64url");
export const RECEIPT_TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;

/**
 * Ubah status transaksi. Saat pertama kali menjadi 'completed', nota diterbitkan dalam
 * UPDATE yang sama: nomor urut dari sequence, waktu selesai, dan token link.
 * Nomor nota tidak pernah berubah/hilang walau status diubah lagi (mis. dibatalkan).
 */
function completionUpdate(table: "orders" | "buyback_requests") {
  const numberCol = table === "orders" ? "invoice_number" : "receipt_number";
  const prefix = table === "orders" ? "LMD/INV/" : "LMD/BB/";
  const seq = table === "orders" ? "invoice_seq" : "buyback_receipt_seq";
  return `
    UPDATE ${table} SET
      status = $1::text,
      completed_at = CASE WHEN $1::text = 'completed' AND completed_at IS NULL THEN now() ELSE completed_at END,
      ${numberCol} = CASE WHEN $1::text = 'completed' AND ${numberCol} IS NULL
        THEN '${prefix}' || to_char(now() AT TIME ZONE 'Asia/Jakarta', 'YYYY') || '/' || lpad(nextval('${seq}')::text, 6, '0')
        ELSE ${numberCol} END,
      receipt_token = CASE WHEN $1::text = 'completed' AND receipt_token IS NULL THEN $3::text ELSE receipt_token END
    WHERE id = $2
    RETURNING id, status, ${numberCol} AS receipt_number, receipt_token`;
}

export interface StatusResult {
  id: string;
  status: TxStatus;
  receipt_number: string | null;
  receipt_token: string | null;
}

const isActive = (s: TxStatus) => s !== "cancelled";

/** Pengguna panel yang melakukan perubahan (untuk jejak audit & aturan role). */
export interface Actor {
  id: string;
  role: string;
}

const REVERSE_ADMIN_ONLY =
  "Transaksi yang sudah selesai hanya bisa dibatalkan atau diubah oleh admin (kas, stok, dan nota ikut terkoreksi).";

/**
 * Ubah status pesanan + efek sampingnya dalam satu transaksi:
 * - batal  → stok dikembalikan; aktif lagi dari batal → stok dipotong lagi
 * - masuk 'completed'  → nota terbit + kas masuk (total transfer termasuk kode unik)
 * - keluar 'completed' → kas keluar sebagai koreksi
 */
export function setOrderStatus(id: string, status: TxStatus, actor: Actor | null = null): Promise<StatusResult | null> {
  return withTransaction((tx) => applyOrderStatus(tx, id, status, actor));
}

/** Jumlah keping yang saat ini terpotong dari stok untuk pesanan ini (riwayat stok: keluar − kembali). */
async function stockTakenForOrder(tx: Tx, priceId: string, orderNumber: string): Promise<number> {
  const r = await tx.queryOne<{ n: number }>(
    `SELECT COALESCE(-SUM(change), 0)::int AS n FROM stock_movements
      WHERE price_id = $1 AND ref = $2 AND reason IN ('order', 'order_cancel')`,
    [priceId, orderNumber],
  );
  return Math.max(0, r?.n ?? 0);
}

/** Baris produk pesanan, dikunci untuk perubahan status (urut harga agar tidak saling menunggu). */
interface LockedOrderItem { id: string; variant_id: string; brand_id: string; quantity: number; stock_held: boolean; label: string }
async function lockOrderItems(tx: Tx, orderId: string): Promise<LockedOrderItem[]> {
  return tx.query<LockedOrderItem>(
    `SELECT i.id, i.variant_id, i.brand_id, i.quantity, i.stock_held, b.name || ' ' || p.name || ' ' || v.type_name AS label
       FROM order_items i
       JOIN product_variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id JOIN brands b ON b.id = i.brand_id
      WHERE i.order_id = $1 ORDER BY i.variant_id, i.brand_id FOR UPDATE OF i`,
    [orderId],
  );
}

/** Versi setOrderStatus di dalam transaksi yang sudah berjalan (dipakai juga oleh transaksi toko). */
export async function applyOrderStatus(tx: Tx, id: string, status: TxStatus, actor: Actor | null = null): Promise<StatusResult | null> {
  const old = await tx.queryOne<{
    status: TxStatus; order_number: string; total_bayar: number; total_harga: number; delivery_method: string; ongkir: number | null;
    channel: string; payment_method: string;
  }>(
    "SELECT status, order_number, total_bayar, total_harga, delivery_method, ongkir, channel, payment_method FROM orders WHERE id = $1 FOR UPDATE",
    [id],
  );
  if (!old) return null;

  if (old.status !== status) {
    if (old.status === "completed" && actor && actor.role !== "admin") throw new BusinessError(REVERSE_ADMIN_ONLY, 403);
    // S-12: pembayaran transfer online diverifikasi admin (cek mutasi rekening) sebelum dinyatakan lunas.
    if (status === "completed" && old.channel === "online" && old.payment_method === "transfer" && actor && actor.role !== "admin") {
      throw new BusinessError("Pesanan transfer online hanya bisa diselesaikan admin setelah transfer dicek di rekening.", 403);
    }
    if (status === "completed" && old.delivery_method === "delivery" && old.ongkir === null) {
      throw new BusinessError("Isi ongkos kirim terlebih dahulu sebelum menyelesaikan pesanan (isi 0 bila gratis ongkir).");
    }
    // Stok per baris dihitung dari RIWAYAT STOK pesanan ini (bukan ditebak dari flag), sehingga benar juga
    // untuk pesanan yang dibuat sebelum stok produknya mulai dilacak:
    // - batal: hanya stok yang benar-benar pernah dipotong untuk pesanan ini yang dikembalikan
    // - selesai: sisa yang belum dipotong dipotong sekarang (ditolak bila stok belum cukup)
    // - menunggu / dikonfirmasi: dipotong bila cukup; bila tidak, baris tetap menunggu stok
    // Produk yang stoknya tidak dilacak (NULL) tidak mengubah stok.
    const items = await lockOrderItems(tx, id);
    let allHeld = true;
    for (const it of items) {
      const row = await lockPriceRow(tx, it.variant_id, it.brand_id);
      const tracked = !!row && row.stock !== null;
      const taken = tracked ? await stockTakenForOrder(tx, row!.id, old.order_number) : 0;
      let held: boolean;
      if (!isActive(status)) {
        if (taken > 0) await changeStock(tx, row, taken, "order_cancel", old.order_number);
        held = false;
      } else if (!tracked) {
        held = true;
      } else {
        const need = it.quantity - taken;
        if (need > 0) {
          const enough = row!.stock! >= need;
          if (status === "completed" && !enough) {
            throw new BusinessError(`Stok ${it.label} belum cukup untuk pesanan ini. Tambahkan stok (Set / Masuk dari pusat) terlebih dahulu.`);
          }
          if (enough) await changeStock(tx, row, -need, "order", old.order_number);
          held = enough;
        } else {
          held = true;
        }
      }
      if (held !== it.stock_held) await tx.query("UPDATE order_items SET stock_held = $1 WHERE id = $2", [held, it.id]);
      allHeld &&= held;
    }
    // Ringkasan di header (dipakai daftar & pembatalan otomatis): true bila semua baris sudah memotong stok.
    await tx.query("UPDATE orders SET stock_held = $1 WHERE id = $2", [isActive(status) ? allHeld : true, id]);
    const amount = old.total_bayar;
    if (status === "completed") {
      await addAutoCash(tx, "in", amount, "penjualan", `Penjualan ${old.order_number}`, old.order_number);
    } else if (old.status === "completed") {
      await addAutoCash(tx, "out", amount, "koreksi", `Koreksi penjualan ${old.order_number} (${status})`, old.order_number);
    }
    // Penyisihan zakat 2,5% dari harga jual mengikuti status selesai.
    if (status === "completed" || old.status === "completed") {
      await syncZakatReserve(tx, { id, order_number: old.order_number, total_harga: old.total_harga }, status === "completed");
    }
    if (actor) await tx.query("UPDATE orders SET status_by = $1 WHERE id = $2", [actor.id, id]);
  }
  return tx.queryOne<StatusResult>(completionUpdate("orders"), [status, id, newToken()]);
}

/**
 * Ubah status buyback + efek sampingnya dalam satu transaksi:
 * - masuk 'completed'  → nilai final disimpan, stok bertambah, kas keluar, nota terbit
 * - keluar 'completed' → stok dikurangi kembali, kas masuk sebagai koreksi
 */
export function setBuybackStatus(
  id: string, status: TxStatus, totalFinal?: number, actor: Actor | null = null,
): Promise<StatusResult | null> {
  return withTransaction((tx) => applyBuybackStatus(tx, id, status, totalFinal, actor));
}

/** Versi setBuybackStatus di dalam transaksi yang sudah berjalan (dipakai juga oleh transaksi toko). */
export async function applyBuybackStatus(
  tx: Tx, id: string, status: TxStatus, totalFinal?: number, actor: Actor | null = null,
): Promise<StatusResult | null> {
  const old = await tx.queryOne<{
    status: TxStatus; request_number: string; total_estimasi: number; total_final: number | null;
  }>(
    "SELECT status, request_number, total_estimasi, total_final FROM buyback_requests WHERE id = $1 FOR UPDATE",
    [id],
  );
  if (!old) return null;

  if (old.status !== status) {
    const isAdmin = !actor || actor.role === "admin";
    if (old.status === "completed" && !isAdmin) throw new BusinessError(REVERSE_ADMIN_ONLY, 403);
    const items = await tx.query<{ variant_id: string; brand_id: string; quantity: number; subtotal: number }>(
      "SELECT variant_id, brand_id, quantity, subtotal FROM buyback_items WHERE buyback_id = $1 ORDER BY variant_id, brand_id",
      [id],
    );
    const estimasi = Number(old.total_estimasi);
    if (status === "completed") {
      const final = totalFinal ?? old.total_final ?? old.total_estimasi;
      // Kasir hanya boleh menurunkan nilai (hasil pengecekan barang), tidak menaikkan di atas estimasi.
      if (!isAdmin && final > old.total_estimasi) {
        throw new BusinessError("Kasir tidak bisa menetapkan nilai final di atas estimasi. Minta admin bila perlu.", 403);
      }
      await tx.query("UPDATE buyback_requests SET total_final = $1 WHERE id = $2", [final, id]);
      for (const it of items) {
        // Modal per keping = bagian baris ini dari nilai final (sebanding dengan estimasinya).
        const share = estimasi > 0 ? Number(it.subtotal) / estimasi : 1 / items.length;
        const row = await lockPriceRow(tx, it.variant_id, it.brand_id);
        await changeStock(tx, row, it.quantity, "buyback", old.request_number, null, (Number(final) * share) / it.quantity);
      }
      await addAutoCash(tx, "out", final, "buyback", `Buyback ${old.request_number}`, old.request_number);
    } else if (old.status === "completed") {
      const final = old.total_final ?? old.total_estimasi;
      for (const it of items) {
        const row = await lockPriceRow(tx, it.variant_id, it.brand_id);
        await changeStock(tx, row, -it.quantity, "buyback_cancel", old.request_number);
      }
      await addAutoCash(tx, "in", final, "koreksi", `Koreksi buyback ${old.request_number} (${status})`, old.request_number);
    }
    if (actor) await tx.query("UPDATE buyback_requests SET status_by = $1 WHERE id = $2", [actor.id, id]);
  }
  return tx.queryOne<StatusResult>(completionUpdate("buyback_requests"), [status, id, newToken()]);
}

// ── Data nota ──────────────────────────────────────────────────────
interface ReceiptBase {
  receipt_number: string;
  status: TxStatus;
  completed_at: string;
  created_at: string;
  reference: string; // nomor pesanan / nomor pengajuan
  customer_name: string;
  customer_phone: string | null;
  channel: "online" | "store";
  customer_email: string | null;
  /** baris produk di nota (urut baris) */
  lines: ReceiptLine[];
  total: number;
  notes: string | null;
}

export interface ReceiptLine {
  product_name: string;
  type_name: string;
  weight: number;
  purity: string;
  brand_name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

const ORDER_LINES = `(SELECT json_agg(json_build_object('product_name', p.name, 'type_name', v.type_name, 'weight', v.weight,
    'purity', v.purity, 'brand_name', b.name, 'quantity', i.quantity, 'unit_price', i.harga_beli, 'subtotal', i.subtotal) ORDER BY i.line)
    FROM order_items i JOIN product_variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id
    JOIN brands b ON b.id = i.brand_id WHERE i.order_id = o.id)`;
const BUYBACK_LINES = `(SELECT json_agg(json_build_object('product_name', p.name, 'type_name', v.type_name, 'weight', v.weight,
    'purity', v.purity, 'brand_name', b.name, 'quantity', i.quantity, 'unit_price', i.harga_buyback, 'subtotal', i.subtotal) ORDER BY i.line)
    FROM buyback_items i JOIN product_variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id
    JOIN brands b ON b.id = i.brand_id WHERE i.buyback_id = r.id)`;

export type Receipt =
  | (ReceiptBase & {
      kind: "order";
      kode_unik: number | null;
      ongkir: number | null;
      total_bayar: number;
      payment_method: "transfer" | "cod" | "cash";
      delivery_method: "pickup" | "delivery";
      delivery_address: string | null;
      delivery_city: string | null;
      delivery_postal_code: string | null;
    })
  | (ReceiptBase & {
      kind: "buyback";
      /** estimasi dari harga per baris; total = nilai final setelah barang dicek */
      total_estimasi: number;
      handover_method: "store" | "shipping";
      has_certificate: boolean;
      has_packaging: boolean;
      payout_method: "cash" | "transfer" | null;
      seller_bank: string | null;
      seller_account_number: string | null;
      seller_account_holder: string | null;
    });

export async function getReceiptByToken(token: string): Promise<Receipt | null> {
  if (!RECEIPT_TOKEN_RE.test(token)) return null;

  const order = await queryOne<Receipt>(
    `SELECT 'order' AS kind, o.invoice_number AS receipt_number, o.status, o.completed_at, o.created_at,
            o.order_number AS reference, o.buyer_name AS customer_name, o.buyer_phone AS customer_phone,
            o.buyer_email AS customer_email, o.channel, ${ORDER_LINES} AS lines, o.total_harga AS total, o.notes,
            o.kode_unik, o.ongkir, o.total_bayar, o.payment_method, o.delivery_method, o.delivery_address, o.delivery_city, o.delivery_postal_code
       FROM orders o
      WHERE o.receipt_token = $1 AND o.invoice_number IS NOT NULL`,
    [token],
  );
  if (order) return order;

  return queryOne<Receipt>(
    `SELECT 'buyback' AS kind, r.receipt_number, r.status, r.completed_at, r.created_at,
            r.request_number AS reference, r.seller_name AS customer_name, r.seller_phone AS customer_phone,
            r.seller_email AS customer_email, r.channel, ${BUYBACK_LINES} AS lines, COALESCE(r.total_final, r.total_estimasi) AS total,
            r.total_estimasi, r.notes, r.handover_method, r.has_certificate, r.has_packaging,
            r.payout_method, r.seller_bank, r.seller_account_number, r.seller_account_holder
       FROM buyback_requests r
      WHERE r.receipt_token = $1 AND r.receipt_number IS NOT NULL`,
    [token],
  );
}
