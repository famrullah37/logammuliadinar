import { NextRequest, NextResponse } from "next/server";
import { query } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { parsePeriod } from "@/lib/period";
import { UUID_RE } from "@/lib/queries";
import { ACTION_GROUPS } from "@/lib/audit-labels";

const PAGE_SIZE = 100;

/**
 * Admin: log aktivitas (audit_log) per periode WIB.
 * ?from=&to= (YYYY-MM-DD) · group=<ACTION_GROUPS> · user=<uuid> · risky=1 · before=<id> (halaman berikutnya)
 */
export async function GET(req: NextRequest) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const sp = req.nextUrl.searchParams;
  const period = parsePeriod(sp);
  if (!period) return NextResponse.json({ error: "Periode tidak valid" }, { status: 400 });

  const where = ["(a.at AT TIME ZONE 'Asia/Jakarta')::date BETWEEN $1 AND $2"];
  const values: unknown[] = [period.from, period.to];
  const add = (sql: (n: number) => string, v: unknown) => { values.push(v); where.push(sql(values.length)); };

  const group = sp.get("group");
  if (group) {
    if (!Object.hasOwn(ACTION_GROUPS, group)) return NextResponse.json({ error: "Kelompok tidak valid" }, { status: 400 });
    // Awalan dari whitelist (bukan input bebas).
    add((n) => `a.action LIKE ANY ($${n}::text[])`, ACTION_GROUPS[group].prefixes.map((p) => `${p}%`));
  }
  const user = sp.get("user");
  if (user) {
    if (!UUID_RE.test(user)) return NextResponse.json({ error: "Pengguna tidak valid" }, { status: 400 });
    add((n) => `a.user_id = $${n}`, user);
  }
  if (sp.get("risky") === "1") {
    where.push(`(a.action LIKE 'bank_accounts.%' OR a.action LIKE 'user.%' OR a.action LIKE '%.delete'
                 OR a.action IN ('login.failed','login.disabled','auth.password_change_failed','auth.reauth_failed','store.buyback',
                                 'stock.set','stock.adjust','stock.untrack'))`);
  }
  const before = sp.get("before");
  if (before) {
    if (!/^\d{1,18}$/.test(before)) return NextResponse.json({ error: "Halaman tidak valid" }, { status: 400 });
    add((n) => `a.id < $${n}`, before);
  }

  try {
    const [rows, users] = await Promise.all([
      query(
        `SELECT a.id, a.at, a.action, a.target, a.ip, a.detail, a.email,
                a.user_id, u.name AS user_name, u.role AS user_role,
                COALESCE(o.order_number, r.request_number, tu.email) AS target_label
           FROM audit_log a
           LEFT JOIN admin_users u ON u.id = a.user_id
           LEFT JOIN orders o ON a.target ~* '^[0-9a-f-]{36}$' AND o.id::text = a.target
           LEFT JOIN buyback_requests r ON a.target ~* '^[0-9a-f-]{36}$' AND r.id::text = a.target
           LEFT JOIN admin_users tu ON a.action LIKE 'user.%' AND tu.id::text = a.target
          WHERE ${where.join(" AND ")}
          ORDER BY a.id DESC
          LIMIT ${PAGE_SIZE + 1}`,
        values,
      ),
      query("SELECT id, email, name, role FROM admin_users ORDER BY role, email"),
    ]);
    const more = rows.length > PAGE_SIZE;
    return NextResponse.json({ ...period, entries: rows.slice(0, PAGE_SIZE), more, users });
  } catch (err) {
    console.error("GET /api/admin/audit", err);
    return NextResponse.json({ error: "Gagal memuat log" }, { status: 500 });
  }
}
