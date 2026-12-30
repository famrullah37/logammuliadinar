import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { getSessionUser, requireStaff } from "@/lib/auth";
import { maskAccount } from "@/lib/labels";
import { actorColumns, BUYBACK_ITEMS_JSON } from "@/lib/queries";

const STATUSES = ["pending", "confirmed", "completed", "cancelled"];

const SELECT = `
  SELECT r.*, ${actorColumns("r")}, ${BUYBACK_ITEMS_JSON("r")} AS items
    FROM buyback_requests r
`;

// Admin: daftar pengajuan buyback, opsional ?status=...
export async function GET(req: NextRequest) {
  const denied = await requireStaff();
  if (denied) return denied;

  const status = req.nextUrl.searchParams.get("status");
  try {
    const rows =
      status && STATUSES.includes(status)
        ? await query(`${SELECT} WHERE r.status = $1 ORDER BY r.created_at DESC`, [status])
        : await query(`${SELECT} ORDER BY r.created_at DESC`);
    // A-07: nomor rekening penjual utuh hanya untuk admin (yang mentransfer); kasir melihat ******1234.
    const isAdmin = (await getSessionUser())?.role === "admin";
    return NextResponse.json(isAdmin ? rows : rows.map((r) => ({
      ...r,
      seller_account_number: typeof r.seller_account_number === "string" ? maskAccount(r.seller_account_number) : r.seller_account_number,
    })));
  } catch (err) {
    console.error("GET /api/admin/buyback", err);
    return NextResponse.json({ error: "Gagal memuat pengajuan buyback" }, { status: 500 });
  }
}
