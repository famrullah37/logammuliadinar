import { NextResponse } from "next/server";
import { queryOne } from "@/lib/db";
import { requireStaff } from "@/lib/auth";
import { UUID_RE } from "@/lib/queries";
import { PROOF_EXT, type ProofType } from "@/lib/payment-proof";

// Admin/kasir: lihat file bukti transfer. Disajikan dengan header ketat (tanpa skrip, tidak di-cache).
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = await requireStaff();
  if (denied) return denied;
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });

  const row = await queryOne<{ content_type: ProofType; data: Buffer; order_number: string }>(
    `SELECT p.content_type, p.data, o.order_number
       FROM payment_proofs p JOIN orders o ON o.id = p.order_id WHERE p.id = $1`,
    [id],
  ).catch(() => null);
  if (!row) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });

  return new NextResponse(new Uint8Array(row.data), {
    headers: {
      "Content-Type": row.content_type,
      "Content-Length": String(row.data.length),
      "Content-Disposition": `inline; filename="bukti-${row.order_number}.${PROOF_EXT[row.content_type]}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      // File dari publik: tidak boleh menjalankan skrip walau dibuka langsung.
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
