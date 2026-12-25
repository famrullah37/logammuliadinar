import { NextRequest, NextResponse } from "next/server";
import { queryOne } from "@/lib/db";
import { createSession, hashPassword, needsRehash, verifyPassword } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";
import { audit } from "@/lib/audit";

// Hash acak (scrypt, format sama) untuk perbandingan saat email tidak ditemukan.
const DUMMY_HASH =
  "scrypt$32768$8$3$00000000000000000000000000000000$" + "0".repeat(128);

export async function POST(req: NextRequest) {
  const limited = await rateLimit("login", req);
  if (limited) return limited;

  const body = (await req.json().catch(() => ({}))) as { email?: string; password?: string };
  const email = body.email?.trim().toLowerCase();
  const password = body.password ?? "";
  if (!email || !password || email.length > 254 || password.length > 200) {
    return NextResponse.json({ error: "Email dan password wajib diisi" }, { status: 400 });
  }
  // Batas per akun (selain per IP) memperlambat tebak password dari banyak IP.
  const limitedEmail = await rateLimit("loginEmail", req, email);
  if (limitedEmail) return limitedEmail;

  try {
    const user = await queryOne<{ id: string; password_hash: string; role: string; active: boolean }>(
      "SELECT id, password_hash, role, active FROM admin_users WHERE email = $1",
      [email],
    );
    // Email tidak terdaftar tetap menjalankan scrypt agar waktu respons tidak membocorkan email admin.
    const ok = await verifyPassword(password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !ok) {
      await audit(req, "login.failed", { userId: user?.id ?? null, email });
      return NextResponse.json({ error: "Email atau password salah" }, { status: 401 });
    }
    // Dicek setelah password benar agar status akun tidak bocor ke penebak password.
    if (!user.active) {
      await audit(req, "login.disabled", { userId: user.id, email });
      return NextResponse.json({ error: "Akun ini dinonaktifkan. Hubungi admin." }, { status: 403 });
    }

    // S-10: hash dengan parameter lama diperbarui sekali saat login berhasil.
    let passwordHash = user.password_hash;
    if (needsRehash(passwordHash)) {
      passwordHash = await hashPassword(password);
      await queryOne("UPDATE admin_users SET password_hash = $1 WHERE id = $2", [passwordHash, user.id]);
    }
    const sid = await createSession(user.id);
    await audit(req, "login.success", { userId: user.id, email, detail: { role: user.role } });
    const res = NextResponse.json({ success: true, role: user.role });
    res.cookies.set(SESSION_COOKIE, createSessionToken(user.id, passwordHash, sid), sessionCookieOptions());
    return res;
  } catch (err) {
    console.error("POST /api/auth/login", err);
    return NextResponse.json({ error: "Terjadi kesalahan server" }, { status: 500 });
  }
}
