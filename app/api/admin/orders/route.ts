import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { expireStaleOrders } from "@/lib/order-expiry";
import { actorColumns, ORDER_SELECT } from "@/lib/queries";

// Bukti transfer: hanya metadata (id, jenis, ukuran, waktu), file diambil lewat /api/admin/proofs/[id].
const PROOFS = `(SELECT COALESCE(json_agg(json_build_object('id', p.id, 'content_type', p.content_type, 'size', p.size,
                   'uploaded_at', p.uploaded_at) ORDER BY p.uploaded_at), '[]'::json)
                   FROM payment_proofs p WHERE p.order_id = o.id) AS proofs`;
const SELECT = ORDER_SELECT.replace("SELECT o.*,", `SELECT o.*, ${actorColumns("o")}, ${PROOFS},`);

const STATUSES = ["pending", "confirmed", "completed", "cancelled"];

// Admin: daftar pesanan, opsional ?status=...
export async function GET(req: NextRequest) {
  const denied = await requireStaff();
  if (denied) return denied;

  await expireStaleOrders();
  const status = req.nextUrl.searchParams.get("status");
  try {
    const rows =
      status && STATUSES.includes(status)
        ? await query(`${SELECT} WHERE o.status = $1 ORDER BY o.created_at DESC`, [status])
        : await query(`${SELECT} ORDER BY o.created_at DESC`);
    return NextResponse.json(rows);
  } catch (err) {
    console.error("GET /api/admin/orders", err);
    return NextResponse.json({ error: "Gagal memuat pesanan" }, { status: 500 });
  }
}
