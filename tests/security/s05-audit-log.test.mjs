// S-05 · Login & aksi admin harus meninggalkan jejak audit (siapa, kapan, apa, dari IP mana).
// Hanya untuk server & database LOKAL:
//   BASE_URL=http://localhost:3100 DATABASE_URL=postgresql://... node --test "tests/security/*.test.mjs"
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
if (/logammuliadinar\.com/.test(BASE)) throw new Error("Test ini tidak boleh dijalankan ke produksi");
const RUN = Date.now().toString(36);
const IP = `s05-${RUN}`;
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
let cookie, adminId, since;
const KASIR = `s05-kasir-${RUN}@lokal.test`;
const SECRET_PW = `rahasia-${RUN}-xyz`;

const req = (path, { method = "GET", body } = {}) =>
  fetch(BASE + path, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}), "X-Real-IP": IP },
    body: body ? JSON.stringify(body) : undefined,
  });
/** Baris audit sejak test dimulai untuk aksi tertentu (tabel wajib ada). */
const logs = async (action) =>
  (await db.query("SELECT * FROM audit_log WHERE at >= $1 AND action = $2 ORDER BY id", [since, action])).rows;

before(async () => {
  await db.connect();
  since = (await db.query("SELECT now() AS t")).rows[0].t;
});

after(async () => {
  await db.query("DELETE FROM admin_users WHERE email = $1", [KASIR]).catch(() => {});
  await db.end();
});

test("login gagal tercatat (email & IP), tanpa password", async () => {
  const email = `s05-gagal-${RUN}@contoh.invalid`;
  const r = await req("/api/auth/login", { method: "POST", body: { email, password: SECRET_PW } });
  assert.equal(r.status, 401);
  const rows = (await logs("login.failed")).filter((x) => x.email === email);
  assert.equal(rows.length, 1, "percobaan login gagal harus tercatat");
  assert.equal(rows[0].ip, IP);
  assert.ok(!JSON.stringify(rows[0]).includes(SECRET_PW), "password tidak boleh ikut tercatat");
});

test("login berhasil tercatat dengan id pengguna", async () => {
  const r = await req("/api/auth/login", {
    method: "POST",
    body: { email: process.env.ADMIN_EMAIL ?? "admin@lokal.test", password: process.env.ADMIN_PASSWORD ?? "admin12345" },
  });
  assert.equal(r.status, 200);
  cookie = r.headers.get("set-cookie").split(";")[0];
  adminId = (await (await req("/api/auth/me")).json()).id;
  const rows = (await logs("login.success")).filter((x) => x.user_id === adminId);
  assert.equal(rows.length, 1);
});

test("ubah data master tercatat (buat & hapus brand)", async () => {
  let r = await req("/api/admin/brands", { method: "POST", body: { name: `Brand S05 ${RUN}` } });
  assert.equal(r.status, 201);
  const id = (await r.json()).id;
  r = await req(`/api/admin/brands/${id}`, { method: "DELETE" });
  assert.equal(r.status, 200);
  assert.equal((await logs("brands.create")).filter((x) => x.target === id && x.user_id === adminId).length, 1);
  assert.equal((await logs("brands.delete")).filter((x) => x.target === id && x.user_id === adminId).length, 1);
});

test("kas manual: catat & hapus tercatat beserta nominal", async () => {
  let r = await req("/api/admin/cash", { method: "POST", body: { direction: "out", category: "operasional", amount: 12345, description: `s05 ${RUN}` } });
  assert.equal(r.status, 201);
  const id = (await r.json()).id;
  r = await req(`/api/admin/cash/${id}`, { method: "DELETE" });
  assert.equal(r.status, 200);
  const del = (await logs("cash.delete")).filter((x) => x.target === id);
  assert.equal(del.length, 1, "hapus kas harus tercatat");
  assert.equal(Number(del[0].detail.amount), 12345);
  assert.equal((await logs("cash.create")).filter((x) => x.target === id).length, 1);
});

test("kelola pengguna & reset password tercatat, nilai password tidak", async () => {
  let r = await req("/api/admin/users", { method: "POST", body: { email: KASIR, role: "kasir", password: SECRET_PW } });
  assert.equal(r.status, 201);
  const uid = (await r.json()).id;
  r = await req(`/api/admin/users/${uid}`, { method: "PATCH", body: { password: `${SECRET_PW}-2`, active: false } });
  assert.equal(r.status, 200);
  const all = [...(await logs("user.create")), ...(await logs("user.update"))].filter((x) => x.target === uid);
  assert.equal(all.length, 2);
  assert.ok(!JSON.stringify(all).includes(SECRET_PW), "nilai password tidak boleh tercatat");
  const upd = all.find((x) => x.action === "user.update");
  assert.deepEqual([...upd.detail.fields].sort(), ["active", "password"]);
});

test("harga harian (konfirmasi harga tetap) tercatat", async () => {
  const r = await req("/api/admin/daily-prices", { method: "POST", body: { confirm: true } });
  assert.equal(r.status, 200);
  assert.ok((await logs("prices.confirm")).some((x) => x.user_id === adminId));
});

test("logout tercatat", async () => {
  const r = await req("/api/auth/logout", { method: "POST" });
  assert.equal(r.status, 200);
  assert.ok((await logs("logout")).some((x) => x.user_id === adminId));
});
