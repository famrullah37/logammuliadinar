import "server-only";
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { passwordVersion, SESSION_COOKIE, verifySessionToken } from "./session";
import { queryOne } from "./db";

type ScryptParams = { N: number; r: number; p: number };
const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opt: ScryptParams & { maxmem: number }) => Promise<Buffer>;
const KEY_LEN = 64;
/**
 * S-10: parameter scrypt setara rekomendasi OWASP (N=2^15, r=8, p=3 ≈ 32 MiB per hash).
 * Format baru: scrypt$N$r$p$<salt hex>$<hash hex>. Format lama scrypt$<salt>$<hash> (N=2^14, r=8, p=1)
 * tetap bisa diverifikasi dan diperbarui otomatis saat login berhasil. Harus sama dengan scripts/create-admin.mjs.
 */
export const SCRYPT: ScryptParams = { N: 32768, r: 8, p: 3 };
const LEGACY: ScryptParams = { N: 16384, r: 8, p: 1 };
const maxmem = (q: ScryptParams) => 256 * q.N * q.r + 1024 * 1024;

function parseHash(stored: string): { params: ScryptParams; salt: Buffer; hash: Buffer } | null {
  const parts = stored.split("$");
  if (parts[0] !== "scrypt") return null;
  if (parts.length === 3) return { params: LEGACY, salt: Buffer.from(parts[1], "hex"), hash: Buffer.from(parts[2], "hex") };
  if (parts.length === 6) {
    const [N, r, p] = parts.slice(1, 4).map(Number);
    if (![N, r, p].every((x) => Number.isInteger(x) && x > 0) || N > 2 ** 20) return null;
    return { params: { N, r, p }, salt: Buffer.from(parts[4], "hex"), hash: Buffer.from(parts[5], "hex") };
  }
  return null;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, KEY_LEN, { ...SCRYPT, maxmem: maxmem(SCRYPT) });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const h = parseHash(stored);
  if (!h || !h.salt.length || !h.hash.length) return false;
  const actual = await scrypt(password, h.salt, h.hash.length, { ...h.params, maxmem: maxmem(h.params) });
  return timingSafeEqual(actual, h.hash);
}

/** Hash dibuat dengan parameter lebih lemah dari SCRYPT → perlu diperbarui (saat login berhasil). */
export function needsRehash(stored: string): boolean {
  const h = parseHash(stored);
  return !h || h.params.N < SCRYPT.N || h.params.r < SCRYPT.r || h.params.p < SCRYPT.p;
}

export type Role = "admin" | "kasir";
export const ROLES: Role[] = ["admin", "kasir"];

export interface SessionUser {
  id: string;
  email: string;
  name: string | null;
  role: Role;
  /** id sesi (baris admin_sessions) — untuk logout/ganti password; jangan dikirim ke klien */
  sessionId: string;
}

/**
 * A-08: umur maksimum satu sesi walau terus aktif. Setelah itu wajib login ulang
 * (batas 15 menit tanpa aktivitas tetap berlaku).
 */
export const SESSION_MAX_HOURS = 12;
/** A-02: lama penyimpanan log aktivitas (keputusan pemilik, 31 Des 2026). */
export const AUDIT_RETENTION_YEARS = 2;

/** S-09: buat sesi baru di server untuk pengguna; mengembalikan id sesi untuk dimasukkan ke token. */
export async function createSession(userId: string): Promise<string> {
  const sid = randomBytes(16).toString("base64url");
  await queryOne("INSERT INTO admin_sessions (id, user_id) VALUES ($1, $2)", [sid, userId]);
  // Bersihkan sesi yang sudah lama tidak dipakai (idle 15 menit → kedaluwarsa; simpan 1 hari).
  await queryOne("DELETE FROM admin_sessions WHERE last_seen < now() - interval '1 day'").catch(() => null);
  // A-02: log aktivitas disimpan 2 tahun; kunci idempotensi POS cukup 30 hari.
  await queryOne(`DELETE FROM audit_log WHERE at < now() - make_interval(years => ${AUDIT_RETENTION_YEARS})`).catch(() => null);
  await queryOne("DELETE FROM store_idempotency WHERE created_at < now() - interval '30 days'").catch(() => null);
  return sid;
}

/** S-09: cabut sesi (logout) — token yang sudah tersalin ikut tidak berlaku. */
export async function revokeSession(sid: string): Promise<void> {
  await queryOne("DELETE FROM admin_sessions WHERE id = $1", [sid]);
}

/**
 * Pengguna panel admin yang sedang login, atau null.
 * Selain tanda tangan token, dicek ke database: akun masih ada, aktif, dan password belum diganti.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const store = await cookies();
  const session = verifySessionToken(store.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const user = await queryOne<Omit<SessionUser, "sessionId"> & { password_hash: string; active: boolean; live: boolean }>(
    `SELECT u.id, u.email, u.name, u.role, u.active, u.password_hash,
            EXISTS (SELECT 1 FROM admin_sessions s WHERE s.id = $2 AND s.user_id = u.id
                     AND s.created_at > now() - make_interval(hours => ${SESSION_MAX_HOURS})) AS live
       FROM admin_users u WHERE u.id = $1`,
    [session.userId, session.sid],
  ).catch(() => null); // id bukan uuid / DB error → anggap tidak terautentikasi
  if (!user || !user.active || !user.live || passwordVersion(user.password_hash) !== session.pwdVersion) return null;
  // Catat aktivitas (paling sering sekali per menit) untuk pembersihan sesi lama.
  await queryOne(
    "UPDATE admin_sessions SET last_seen = now() WHERE id = $1 AND last_seen < now() - interval '1 minute'",
    [session.sid],
  ).catch(() => null);
  return { id: user.id, email: user.email, name: user.name, role: user.role, sessionId: session.sid };
}

/** id pengguna yang sedang login (role apa pun), atau null. */
export async function getAdminId(): Promise<string | null> {
  return (await getSessionUser())?.id ?? null;
}

const UNAUTHENTICATED = () => NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
const FORBIDDEN = () => NextResponse.json({ error: "Anda tidak punya akses untuk fitur ini" }, { status: 403 });

/**
 * Dipakai di awal route handler khusus admin (pemilik): 401 bila belum login, 403 bila role lain.
 * Ini bawaan untuk semua API admin; hanya endpoint yang memang untuk kasir memakai requireStaff.
 */
export async function requireAdmin(): Promise<NextResponse | null> {
  const user = await getSessionUser();
  if (!user) return UNAUTHENTICATED();
  return user.role === "admin" ? null : FORBIDDEN();
}

/** Endpoint yang boleh dipakai admin maupun kasir (transaksi toko, pesanan, buyback, lihat stok). */
export async function requireStaff(): Promise<NextResponse | null> {
  return (await getSessionUser()) ? null : UNAUTHENTICATED();
}
