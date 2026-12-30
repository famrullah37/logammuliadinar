import { NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { expireStaleOrders } from "@/lib/order-expiry";

// Admin/kasir: jumlah pesanan online yang masih "Menunggu" (tanda di menu Pesanan).
// Dipanggil berkala oleh AdminNav; proxy TIDAK memperpanjang sesi untuk endpoint ini.
export async function GET() {
  const denied = await requireStaff();
  if (denied) return denied;

  await expireStaleOrders();
  try {
    const [row] = await query<{ n: number }>(
      "SELECT count(*)::int AS n FROM orders WHERE status = 'pending' AND channel = 'online'",
    );
    return NextResponse.json({ pending: row?.n ?? 0 }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("GET /api/admin/orders/pending-count", err);
    return NextResponse.json({ error: "Gagal memuat jumlah pesanan" }, { status: 500 });
  }
}
