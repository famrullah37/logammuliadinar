import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { expireStaleOrders } from "@/lib/order-expiry";

// Admin/kasir: jumlah pesanan & pengajuan buyback online yang masih "Menunggu" (tanda di menu).
// Dipanggil berkala oleh AdminNav; proxy TIDAK memperpanjang sesi untuk endpoint ini.
export async function GET() {
  const denied = await requireStaff();
  if (denied) return denied;

  await expireStaleOrders();
  try {
    const [row] = await query<{ orders: number; buyback: number }>(
      `SELECT (SELECT count(*)::int FROM orders WHERE status = 'pending' AND channel = 'online') AS orders,
              (SELECT count(*)::int FROM buyback_requests WHERE status = 'pending' AND channel = 'online') AS buyback`,
    );
    return NextResponse.json(
      { pending: row?.orders ?? 0, buyback: row?.buyback ?? 0 },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("GET /api/admin/orders/pending-count", err);
    return NextResponse.json({ error: "Gagal memuat jumlah pesanan" }, { status: 500 });
  }
}
