// Bantuan bersama untuk test keamanan (server & database LOKAL saja).
import pg from "pg";

export const BASE = process.env.BASE_URL ?? "http://localhost:3100";
if (/logammuliadinar\.com/.test(BASE)) throw new Error("Test ini tidak boleh dijalankan ke produksi");
export const ADMIN = { email: process.env.ADMIN_EMAIL ?? "admin@lokal.test", password: process.env.ADMIN_PASSWORD ?? "admin12345" };

export const newDb = async () => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  return db;
};

export function client(ip) {
  let cookie = null;
  const call = async (path, { method = "GET", body, headers = {} } = {}) => {
    const r = await fetch(BASE + path, {
      method,
      redirect: "manual",
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}), "X-Real-IP": ip, ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    const setCookie = r.headers.get("set-cookie");
    if (setCookie) cookie = setCookie.split(";")[0];
    return r;
  };
  return {
    call,
    get cookie() { return cookie; },
    set cookie(v) { cookie = v; },
    login: async (email, password) => (await call("/api/auth/login", { method: "POST", body: { email, password } })).status,
  };
}

/** Bersihkan pesanan/buyback uji beserta kas, zakat, stok terkait. */
export async function cleanupRefs(db, refs) {
  const R = refs.filter(Boolean);
  if (!R.length) return;
  await db.query("DELETE FROM zakat_reserves WHERE order_number = ANY($1)", [R]);
  await db.query("DELETE FROM cash_entries WHERE ref = ANY($1)", [R]);
  await db.query("DELETE FROM stock_allocations WHERE ref = ANY($1)", [R]);
  await db.query("DELETE FROM stock_movements WHERE ref = ANY($1)", [R]);
  await db.query("DELETE FROM stock_lots WHERE ref = ANY($1)", [R]);
  await db.query("DELETE FROM orders WHERE order_number = ANY($1)", [R]);
  await db.query("DELETE FROM buyback_requests WHERE request_number = ANY($1)", [R]);
}
