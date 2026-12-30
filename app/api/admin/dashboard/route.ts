import { NextResponse } from "next/server";
import { query, queryOne } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { expireStaleOrders } from "@/lib/order-expiry";
import { todayJakarta } from "@/lib/period";

const JKT_DATE = (col: string) => `(${col} AT TIME ZONE 'Asia/Jakarta')::date`;
/** Stok dianggap menipis bila tersisa sebanyak ini atau kurang. */
const LOW_STOCK = 3;
const RISKY = `(a.action LIKE 'bank_accounts.%' OR a.action LIKE 'user.%' OR a.action LIKE '%.delete'
  OR a.action IN ('login.failed','login.disabled','auth.password_change_failed','auth.reauth_failed','store.buyback','stock.set','stock.adjust','stock.untrack'))`;

// Admin & kasir: ringkasan hari ini. Nilai uang (penjualan, kas) dan log hanya untuk admin.
export async function GET() {
  const me = await getSessionUser();
  if (!me) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const isAdmin = me.role === "admin";

  await expireStaleOrders();
  const today = todayJakarta();
  try {
    const [open, sales, buyback, cash, price, lowStock, latestOrders, latestBuyback, risky] = await Promise.all([
      queryOne<Record<string, number>>(
        `SELECT
           (SELECT count(*)::int FROM orders WHERE status = 'pending' AND channel = 'online') AS orders_pending,
           (SELECT count(*)::int FROM orders WHERE status = 'confirmed' AND channel = 'online') AS orders_confirmed,
           (SELECT count(*)::int FROM orders WHERE status IN ('pending','confirmed') AND delivery_method = 'delivery' AND ongkir IS NULL) AS need_ongkir,
           (SELECT count(*)::int FROM buyback_requests WHERE status = 'pending' AND channel = 'online') AS buyback_pending,
           (SELECT count(*)::int FROM buyback_requests WHERE status = 'confirmed' AND channel = 'online') AS buyback_confirmed`,
      ),
      queryOne<Record<string, number>>(
        `SELECT count(*)::int AS transaksi,
                COALESCE(SUM((SELECT SUM(i.quantity) FROM order_items i WHERE i.order_id = o.id)), 0)::int AS keping,
                COALESCE(SUM(total_bayar), 0) AS nilai,
                count(*) FILTER (WHERE channel = 'store')::int AS toko, count(*) FILTER (WHERE channel = 'online')::int AS online
           FROM orders o WHERE status = 'completed' AND ${JKT_DATE("completed_at")} = $1`,
        [today],
      ),
      queryOne<Record<string, number>>(
        `SELECT count(*)::int AS transaksi,
                COALESCE(SUM((SELECT SUM(i.quantity) FROM buyback_items i WHERE i.buyback_id = r.id)), 0)::int AS keping,
                COALESCE(SUM(COALESCE(total_final, total_estimasi)), 0) AS nilai
           FROM buyback_requests r WHERE status = 'completed' AND ${JKT_DATE("completed_at")} = $1`,
        [today],
      ),
      isAdmin
        ? queryOne<Record<string, number>>(
            `SELECT COALESCE(SUM(amount) FILTER (WHERE direction = 'in' AND entry_date = $1), 0) AS masuk,
                    COALESCE(SUM(amount) FILTER (WHERE direction = 'out' AND entry_date = $1), 0) AS keluar,
                    COALESCE(SUM(CASE WHEN direction = 'in' THEN amount ELSE -amount END), 0) AS saldo
               FROM cash_entries`,
            [today],
          )
        : null,
      queryOne<{ updated_at: string | null; today: boolean }>(
        `SELECT max(updated_at) AS updated_at, COALESCE(${JKT_DATE("max(updated_at)")} = $1, false) AS today FROM prices`,
        [today],
      ),
      query(
        `SELECT pr.id, pr.stock, b.name AS brand_name, p.name AS product_name, v.type_name
           FROM prices pr JOIN brands b ON b.id = pr.brand_id
           JOIN product_variants v ON v.id = pr.variant_id JOIN products p ON p.id = v.product_id
          WHERE pr.stock IS NOT NULL AND pr.stock <= ${LOW_STOCK}
          ORDER BY pr.stock, p.name, v.weight, b.name LIMIT 10`,
      ),
      query(
        // Ringkasan keranjang: produk baris pertama + jumlah jenis produk & keping.
        `SELECT o.id, o.order_number, o.buyer_name, o.total_bayar, o.payment_method, o.delivery_method, o.created_at,
                (SELECT SUM(i.quantity) FROM order_items i WHERE i.order_id = o.id)::int AS quantity,
                (SELECT count(*) FROM order_items i WHERE i.order_id = o.id)::int AS item_count,
                f.product_name, f.type_name, f.brand_name
           FROM orders o
           LEFT JOIN LATERAL (SELECT p.name AS product_name, v.type_name, b.name AS brand_name
                                FROM order_items i JOIN product_variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id
                                JOIN brands b ON b.id = i.brand_id WHERE i.order_id = o.id ORDER BY i.line LIMIT 1) f ON true
          WHERE o.status = 'pending' AND o.channel = 'online' ORDER BY o.created_at DESC LIMIT 5`,
      ),
      query(
        `SELECT r.id, r.request_number, r.seller_name, r.total_estimasi, r.created_at,
                (SELECT SUM(i.quantity) FROM buyback_items i WHERE i.buyback_id = r.id)::int AS quantity,
                (SELECT count(*) FROM buyback_items i WHERE i.buyback_id = r.id)::int AS item_count,
                f.product_name, f.type_name, f.brand_name
           FROM buyback_requests r
           LEFT JOIN LATERAL (SELECT p.name AS product_name, v.type_name, b.name AS brand_name
                                FROM buyback_items i JOIN product_variants v ON v.id = i.variant_id JOIN products p ON p.id = v.product_id
                                JOIN brands b ON b.id = i.brand_id WHERE i.buyback_id = r.id ORDER BY i.line LIMIT 1) f ON true
          WHERE r.status = 'pending' AND r.channel = 'online' ORDER BY r.created_at DESC LIMIT 5`,
      ),
      isAdmin
        ? query(
            `SELECT a.id, a.at, a.action, a.email, u.name AS user_name
               FROM audit_log a LEFT JOIN admin_users u ON u.id = a.user_id
              WHERE ${RISKY} AND a.at > now() - interval '7 days'
              ORDER BY a.id DESC LIMIT 6`,
          )
        : [],
    ]);

    return NextResponse.json({
      today,
      role: me.role,
      open,
      // Kasir melihat jumlah transaksi, tanpa nilai rupiah.
      sales: isAdmin ? sales : { ...sales, nilai: null },
      buyback: isAdmin ? buyback : { ...buyback, nilai: null },
      cash,
      price,
      low_stock: lowStock,
      latest_orders: latestOrders,
      latest_buyback: latestBuyback,
      risky,
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("GET /api/admin/dashboard", err);
    return NextResponse.json({ error: "Gagal memuat dashboard" }, { status: 500 });
  }
}
