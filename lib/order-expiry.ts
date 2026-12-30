import "server-only";
import { query, withTransaction } from "./db";
import { applyOrderStatus } from "./receipts";
import { audit } from "./audit";

/**
 * S-02: pesanan online berstatus "Menunggu" yang tidak dikonfirmasi admin dibatalkan otomatis —
 * stok yang ditahan dan kode unik transfer dilepas. Mencegah stok "dikunci" pesanan palsu/terlupakan.
 * - Normal: setelah 24 jam.
 * - Permintaan tinggi: bila stok produk itu sudah habis (0), setelah 60 menit, agar pembeli lain bisa membeli.
 * Pesanan inden (stock_held = false, tidak menahan stok) tidak dibatalkan otomatis.
 * Pesanan yang sudah "Dikonfirmasi", transaksi toko, dan produk yang stoknya tidak dilacak (NULL)
 * hanya mengikuti batas normal / tidak disentuh sesuai aturan di atas.
 */
export const ORDER_EXPIRY_MINUTES = 24 * 60;
export const ORDER_EXPIRY_SOLD_OUT_MINUTES = 60;

// Paling sering sekali per menit per proses (0 = setiap panggilan, untuk pengujian).
const THROTTLE_MS = Number(process.env.ORDER_EXPIRY_THROTTLE_MS ?? 60 * 1000);
const g = globalThis as unknown as { lmdOrderExpiryAt?: number };

export async function expireStaleOrders(): Promise<void> {
  const now = Date.now();
  if (THROTTLE_MS > 0 && g.lmdOrderExpiryAt && now - g.lmdOrderExpiryAt < THROTTLE_MS) return;
  g.lmdOrderExpiryAt = now;
  try {
    const rows = await query<{ id: string }>(
      `SELECT o.id FROM orders o
        WHERE o.status = 'pending' AND o.channel = 'online' AND o.stock_held
          AND (o.created_at < now() - make_interval(mins => $1)
               OR (o.created_at < now() - make_interval(mins => $2) AND EXISTS (
                     SELECT 1 FROM order_items i JOIN prices pr ON pr.variant_id = i.variant_id AND pr.brand_id = i.brand_id
                      WHERE i.order_id = o.id AND pr.stock = 0)))
        ORDER BY o.created_at LIMIT 100`,
      [ORDER_EXPIRY_MINUTES, ORDER_EXPIRY_SOLD_OUT_MINUTES],
    );
    for (const { id } of rows) {
      await withTransaction(async (tx) => {
        // Cek ulang di dalam transaksi: admin mungkin baru saja mengonfirmasi.
        const cur = await tx.queryOne<{ status: string }>("SELECT status FROM orders WHERE id = $1 FOR UPDATE", [id]);
        if (cur?.status !== "pending") return;
        await applyOrderStatus(tx, id, "cancelled", null);
      });
      await audit(null, "order.auto_cancel", { userId: null, email: null, target: id });
    }
    if (rows.length) console.log(`[order-expiry] ${rows.length} pesanan online belum dikonfirmasi dibatalkan otomatis`);
  } catch (err) {
    // Tidak boleh mengganggu halaman/checkout; dicoba lagi pada panggilan berikutnya.
    console.error("[order-expiry] gagal:", (err as Error).message);
  }
}
