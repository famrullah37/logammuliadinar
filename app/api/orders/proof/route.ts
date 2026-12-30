import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { query, queryOne } from "@/lib/db";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { normalizePhone } from "@/lib/validate";
import { audit } from "@/lib/audit";
import { detectProofType, PROOF_MAX_BYTES, PROOF_MAX_PER_ORDER } from "@/lib/payment-proof";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

/**
 * Publik: pembeli mengunggah bukti transfer (multipart: order_number, phone, file).
 * Hanya untuk pesanan online transfer yang masih Menunggu/Dikonfirmasi, dan nomor HP harus cocok.
 * File: JPG/PNG/WebP/PDF (dicek dari isi), maks. 2 MB, maks. 3 file per pesanan; disimpan di database.
 */
export async function POST(req: NextRequest) {
  const limited = await rateLimit("proof", req);
  if (limited) return limited;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return bad("Unggahan tidak valid");
  }
  const orderNumber = String(form.get("order_number") ?? "").trim().toUpperCase();
  const phone = normalizePhone(String(form.get("phone") ?? ""));
  const file = form.get("file");
  if (!orderNumber || !phone) return bad("Nomor pesanan dan nomor HP wajib diisi");
  if (!(file instanceof File) || file.size === 0) return bad("Pilih file bukti transfer");
  if (file.size > PROOF_MAX_BYTES) return bad("Ukuran file maksimal 2 MB");

  const data = new Uint8Array(await file.arrayBuffer());
  const type = detectProofType(data);
  if (!type) return bad("File harus foto (JPG, PNG, WebP) atau PDF");

  try {
    const order = await queryOne<{ id: string; status: string; channel: string; payment_method: string; proofs: number }>(
      `SELECT o.id, o.status, o.channel, o.payment_method,
              (SELECT count(*)::int FROM payment_proofs p WHERE p.order_id = o.id) AS proofs
         FROM orders o
        WHERE o.order_number = $1 AND regexp_replace(o.buyer_phone, '\\D', '', 'g') = $2`,
      [orderNumber, phone],
    );
    if (!order) return bad("Pesanan tidak ditemukan. Pastikan nomor pesanan dan nomor HP sudah benar.", 404);
    if (order.channel !== "online" || order.payment_method !== "transfer") return bad("Pesanan ini tidak memakai pembayaran transfer");
    if (order.status !== "pending" && order.status !== "confirmed") return bad("Pesanan ini sudah selesai atau dibatalkan", 409);
    if (order.proofs >= PROOF_MAX_PER_ORDER) return bad(`Maksimal ${PROOF_MAX_PER_ORDER} file bukti per pesanan. Hubungi kami via WhatsApp bila perlu.`, 409);

    const sha256 = createHash("sha256").update(data).digest("hex");
    const [row] = await query<{ id: string; uploaded_at: string }>(
      `INSERT INTO payment_proofs (order_id, content_type, size, sha256, data, ip)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, uploaded_at`,
      [order.id, type, data.length, sha256, Buffer.from(data), clientIp(req)],
    );
    await audit(req, "order.proof_uploaded", { userId: null, email: null, target: order.id, detail: { type, size: data.length } });
    return NextResponse.json({ success: true, uploaded_at: row.uploaded_at, count: order.proofs + 1 }, { status: 201 });
  } catch (err) {
    console.error("POST /api/orders/proof", err);
    return bad("Gagal mengunggah bukti transfer", 500);
  }
}
