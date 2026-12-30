import "server-only";
import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, verifyPassword } from "./auth";
import { queryOne } from "./db";
import { rateLimit } from "./rate-limit";
import { audit } from "./audit";

/**
 * A-03: aksi sangat sensitif (mis. rekening tujuan transfer) wajib memasukkan ulang password akun
 * yang sedang login. Sesi yang tertinggal di perangkat lain / dicuri tidak cukup untuk mengganti rekening.
 * Mengembalikan response error, atau null bila password benar.
 */
export async function requirePasswordConfirm(req: NextRequest, password: unknown, action: string): Promise<NextResponse | null> {
  const me = await getSessionUser();
  if (!me) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  if (typeof password !== "string" || !password || password.length > 200) {
    return NextResponse.json({ error: "Masukkan password Anda untuk mengonfirmasi perubahan rekening" }, { status: 403 });
  }
  const limited = await rateLimit("login", req);
  if (limited) return limited;
  const row = await queryOne<{ password_hash: string }>("SELECT password_hash FROM admin_users WHERE id = $1", [me.id]);
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    await audit(req, "auth.reauth_failed", { userId: me.id, email: me.email, detail: { action } });
    return NextResponse.json({ error: "Password salah" }, { status: 403 });
  }
  return null;
}
