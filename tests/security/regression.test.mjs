// Regresi umum: fitur utama & penjagaan akses tetap berjalan setelah perbaikan keamanan.
// Hanya untuk server & database LOKAL:
//   BASE_URL=http://localhost:3100 DATABASE_URL=postgresql://... ADMIN_EMAIL=... ADMIN_PASSWORD=... node --test "tests/security/*.test.mjs"
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
if (/logammuliadinar\.com/.test(BASE)) throw new Error("Test ini tidak boleh dijalankan ke produksi");
const RUN = Date.now().toString(36);
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
const refs = [];
let price, adminCookie;

const req = (path, { method = "GET", body, cookie, ip = `reg-${RUN}`, headers = {} } = {}) =>
  fetch(BASE + path, {
    method,
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}), "X-Real-IP": ip, ...headers },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });

before(async () => {
  await db.connect();
  price = (await db.query("SELECT id, variant_id, brand_id FROM prices WHERE harga_beli > 0 ORDER BY id LIMIT 1")).rows[0];
  const r = await req("/api/auth/login", {
    method: "POST", ip: `reg-login-${RUN}`,
    body: { email: process.env.ADMIN_EMAIL ?? "admin@lokal.test", password: process.env.ADMIN_PASSWORD ?? "admin12345" },
  });
  assert.equal(r.status, 200, "login admin uji gagal — buat dengan scripts/create-admin.mjs");
  adminCookie = r.headers.get("set-cookie").split(";")[0];
});

after(async () => {
  const R = refs.filter(Boolean);
  await db.query("DELETE FROM zakat_reserves WHERE order_number = ANY($1)", [R]);
  await db.query("DELETE FROM cash_entries WHERE ref = ANY($1)", [R]);
  await db.query("DELETE FROM stock_allocations WHERE ref = ANY($1)", [R]);
  await db.query("DELETE FROM stock_movements WHERE ref = ANY($1)", [R]);
  await db.query("DELETE FROM stock_lots WHERE ref = ANY($1)", [R]);
  await db.query("DELETE FROM orders WHERE order_number = ANY($1)", [R]);
  await db.query("DELETE FROM buyback_requests WHERE request_number = ANY($1)", [R]);
  await db.end();
});

test("halaman publik terbuka", async () => {
  for (const p of ["/", "/buyback", "/artikel", "/sitemap.xml", "/robots.txt", "/api/prices"]) {
    assert.equal((await req(p)).status, 200, p);
  }
});

test("buyback online & cek pesanan berjalan", async () => {
  let r = await req("/api/buyback", {
    method: "POST", ip: `reg-bb-${RUN}`,
    body: { variant_id: price.variant_id, brand_id: price.brand_id, quantity: 1, seller_name: "Uji", seller_phone: "081211112222", handover_method: "store" },
  });
  assert.equal(r.status, 201);
  refs.push((await r.json()).request.request_number);

  r = await req("/api/orders", {
    method: "POST", ip: `reg-o-${RUN}`,
    body: { variant_id: price.variant_id, brand_id: price.brand_id, quantity: 1, buyer_name: "Uji", buyer_phone: "081299990000", delivery_method: "pickup", payment_method: "transfer" },
  });
  assert.equal(r.status, 201);
  const num = (await r.json()).order.order_number;
  refs.push(num);
  r = await req("/api/orders/lookup", { method: "POST", ip: `reg-l-${RUN}`, body: { order_number: num, phone: "081299990000" } });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.ok(!("buyer_phone" in j) && !("buyer_email" in j), "lookup tidak boleh membocorkan kontak pembeli");
});

test("transaksi toko oleh admin menerbitkan nota", async () => {
  const r = await req("/api/admin/store", {
    method: "POST", cookie: adminCookie,
    body: { kind: "sale", price_id: price.id, quantity: 1, name: "Pelanggan toko", payment_method: "cash" },
  });
  assert.equal(r.status, 201);
  const j = await r.json();
  refs.push(j.number);
  assert.match(j.receipt_number, /^LMD\/INV\//);
  assert.equal((await req(`/nota/${j.receipt_token}`)).status, 200);
});

test("penjagaan akses: tanpa login 401, halaman admin dialihkan, lintas situs 403", async () => {
  for (const p of ["/api/admin/orders", "/api/admin/data", "/api/admin/users", "/api/admin/cash"]) {
    assert.equal((await req(p)).status, 401, p);
  }
  assert.equal((await req("/admin/kas")).status, 307);
  const r = await req("/api/admin/brands", { method: "POST", cookie: adminCookie, body: { name: "x" }, headers: { Origin: "https://evil.example" } });
  assert.equal(r.status, 403);
});
