import "server-only";
import type { NextRequest } from "next/server";
import { getSessionUser } from "./auth";
import { query } from "./db";
import { clientIp } from "./rate-limit";

interface AuditOptions {
  /** id / nomor data yang diubah */
  target?: string | null;
  /** nilai non-rahasia (JANGAN memasukkan password/token) */
  detail?: Record<string, unknown>;
  /** pelaku; bila tidak diisi diambil dari sesi yang sedang login */
  userId?: string | null;
  email?: string | null;
}

/**
 * S-05: catat satu kejadian ke audit_log. Tidak pernah melempar error — kegagalan mencatat
 * tidak boleh menggagalkan aksi utama (hanya ditulis ke log server).
 */
export async function audit(req: NextRequest | null, action: string, opts: AuditOptions = {}): Promise<void> {
  try {
    let { userId, email } = opts;
    if (userId === undefined) {
      const me = await getSessionUser();
      userId = me?.id ?? null;
      email = email ?? me?.email ?? null;
    }
    await query(
      "INSERT INTO audit_log (user_id, email, action, target, ip, detail) VALUES ($1, $2, $3, $4, $5, $6)",
      [userId, email ?? null, action, opts.target ?? null, req ? clientIp(req) : null, opts.detail ? JSON.stringify(opts.detail) : null],
    );
  } catch (err) {
    console.error(`[audit] gagal mencatat ${action}:`, (err as Error).message);
  }
}
