// Fitur 31 Des 2026: keranjang multi-produk — satu pesanan / satu nota berisi beberapa brand × pecahan
// (online + kasir; buyback multi-produk di kasir). Batas online: 20 keping per produk, 10 produk per pesanan.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN, BASE, cleanupRefs, client, newDb } from "./helpers.mjs";

const RUN = Date.now().toString(36);
let db, admin, P, orig;
const refs = [];
let ipN = 0;

before(async () => {
  db = await newDb();
  admin = client(`cart-admin-${RUN}`);
  assert.equal(await admin.login(ADMIN.email, ADMIN.password), 200);
  P = (await db.query("SELECT id, variant_id, brand_id, harga_beli, harga_buyback FROM prices WHERE harga_beli > 0 AND harga_buyback > 0 ORDER BY id LIMIT 3")).rows
    .map((p) => ({ ...p, harga_beli: Number(p.harga_beli), harga_buyback: Number(p.harga_buyback) }));
  assert.ok(P.length >= 3, "butuh 3 baris harga di DB lokal");
  orig = (await db.query("SELECT id, stock, backorder_limit FROM prices WHERE id = ANY($1)", [P.map((p) => p.id)])).rows;
});
after(async () => {
  await cleanupRefs(db, refs);
  await db.query("DELETE FROM stock_lots WHERE note = $1", [`cart ${RUN}`]);
  for (const o of orig) await db.query("UPDATE prices SET stock = $2, backorder_limit = $3 WHERE id = $1", [o.id, o.stock, o.backorder_limit]);
  await db.end();
});

const setStock = (p, n, limit = null) => db.query("UPDATE prices SET stock = $2, backorder_limit = $3 WHERE id = $1", [p.id, n, limit]);
const stockOf = async (p) => (await db.query("SELECT stock FROM prices WHERE id = $1", [p.id])).rows[0].stock;
const line = (p, quantity) => ({ variant_id: p.variant_id, brand_id: p.brand_id, quantity });
const order = async (items, extra = {}) => {
  const r = await fetch(`${BASE}/api/orders`, {
    method: "POST", headers: { "Content-Type": "application/json", "X-Real-IP": `cart-${RUN}-${ipN++}` },
    body: JSON.stringify({ items, buyer_name: "Uji Keranjang", buyer_phone: `0813${String(Date.now()).slice(-8)}`,
      delivery_method: "pickup", payment_method: "cod", ...extra }),
  });
  const j = await r.json();
  if (j.order?.order_number) refs.push(j.order.order_number);
  return { status: r.status, order: j.order, error: j.error };
};
const itemsOf = async (no) => (await db.query(
  "SELECT i.variant_id, i.brand_id, i.quantity, i.harga_beli, i.subtotal, i.stock_held FROM order_items i JOIN orders o ON o.id = i.order_id WHERE o.order_number = $1 ORDER BY i.line", [no])).rows;
const idOf = async (no) => (await db.query("SELECT id FROM orders WHERE order_number = $1", [no])).rows[0].id;

describe("keranjang online", () => {
  test("3 produk (baris ganda digabung) → satu pesanan, total & stok per baris benar", async () => {
    for (const p of P) await setStock(p, 30);
    const o = await order([line(P[0], 2), line(P[1], 1), line(P[0], 3), line(P[2], 4)]);
    assert.equal(o.status, 201, o.error);
    const items = await itemsOf(o.order.order_number);
    assert.equal(items.length, 3, "baris ganda digabung jadi 3 produk");
    const q0 = items.find((i) => i.variant_id === P[0].variant_id && i.brand_id === P[0].brand_id);
    assert.equal(q0.quantity, 5);
    const expected = 5 * P[0].harga_beli + 1 * P[1].harga_beli + 4 * P[2].harga_beli;
    assert.equal(Number(o.order.total_harga), expected);
    assert.deepEqual([await stockOf(P[0]), await stockOf(P[1]), await stockOf(P[2])], [25, 29, 26]);
  });

  test("batas: >10 produk, >20 keping per produk (termasuk setelah digabung) ditolak", async () => {
    const many = Array.from({ length: 11 }, (_, i) => ({ ...line(P[0], 1), variant_id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}` }));
    assert.equal((await order(many)).status, 400);
    assert.equal((await order([line(P[0], 21)])).status, 400);
    assert.equal((await order([line(P[0], 12), line(P[0], 9)])).status, 400);
    assert.equal((await order([])).status, 400);
  });

  test("bentuk lama satu produk tetap diterima", async () => {
    const r = await fetch(`${BASE}/api/orders`, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Real-IP": `cart-legacy-${RUN}` },
      body: JSON.stringify({ variant_id: P[1].variant_id, brand_id: P[1].brand_id, quantity: 2, buyer_name: "Uji Lama",
        buyer_phone: "081311112222", delivery_method: "pickup", payment_method: "cod" }),
    });
    const j = await r.json();
    assert.equal(r.status, 201, j.error);
    refs.push(j.order.order_number);
    assert.equal((await itemsOf(j.order.order_number)).length, 1);
  });

  test("salah satu produk kosong & dibatasi stok → seluruh pesanan ditolak, stok lain utuh, pesan tanpa angka", async () => {
    await setStock(P[0], 10); await setStock(P[1], 0, 0);
    const o = await order([line(P[0], 2), line(P[1], 1)]);
    assert.equal(o.status, 409);
    assert.ok(!/\d/.test(o.error), o.error);
    assert.equal(await stockOf(P[0]), 10, "tidak ada stok yang terpotong");
  });

  test("produk melebihi stok (tidak dibatasi) → baris itu belum memotong stok; Selesai ditolak sampai stok diisi", async () => {
    await setStock(P[0], 10); await setStock(P[1], 0, null);
    const o = await order([line(P[0], 2), line(P[1], 3)]);
    assert.equal(o.status, 201, o.error);
    assert.equal(o.order.backorder, true);
    const items = await itemsOf(o.order.order_number);
    assert.deepEqual(items.map((i) => i.stock_held), [true, false], "urutan baris = urutan keranjang; baris kedua belum memotong stok");
    assert.equal(await stockOf(P[0]), 8);
    assert.equal(await stockOf(P[1]), 0);
    const id = await idOf(o.order.order_number);
    let r = await admin.call(`/api/admin/orders/${id}`, { method: "PATCH", body: { status: "completed" } });
    assert.equal(r.status, 409);
    await db.query("UPDATE prices SET stock = 5 WHERE id = $1", [P[1].id]);
    r = await admin.call(`/api/admin/orders/${id}`, { method: "PATCH", body: { status: "completed" } });
    assert.equal(r.status, 200, await r.text());
    assert.equal(await stockOf(P[1]), 2);
    assert.ok((await itemsOf(o.order.order_number)).every((i) => i.stock_held));
  });

  test("batal → stok semua baris kembali", async () => {
    for (const p of P) await setStock(p, 20);
    const o = await order([line(P[0], 3), line(P[2], 4)]);
    assert.equal(o.status, 201, o.error);
    assert.deepEqual([await stockOf(P[0]), await stockOf(P[2])], [17, 16]);
    const r = await admin.call(`/api/admin/orders/${await idOf(o.order.order_number)}`, { method: "PATCH", body: { status: "cancelled" } });
    assert.equal(r.status, 200);
    assert.deepEqual([await stockOf(P[0]), await stockOf(P[2])], [20, 20]);
  });

  test("selesai → kas = total, nota memuat semua produk, cek pesanan mengembalikan items", async () => {
    for (const p of P) await setStock(p, 20);
    const phone = `0813${String(Date.now()).slice(-8)}`;
    const o = await order([line(P[0], 1), line(P[1], 2)], { buyer_phone: phone });
    assert.equal(o.status, 201, o.error);
    const id = await idOf(o.order.order_number);
    const r = await admin.call(`/api/admin/orders/${id}`, { method: "PATCH", body: { status: "completed" } });
    const done = await r.json();
    assert.equal(r.status, 200, JSON.stringify(done));
    const cash = (await db.query("SELECT amount FROM cash_entries WHERE ref = $1 AND direction = 'in'", [o.order.order_number])).rows;
    assert.equal(Number(cash[0].amount), Number(o.order.total_harga));
    const html = await (await fetch(`${BASE}/nota/${done.receipt_token}`)).text();
    const names = (await db.query(
      "SELECT v.type_name FROM product_variants v WHERE v.id = ANY($1)", [[P[0].variant_id, P[1].variant_id]])).rows.map((x) => x.type_name);
    for (const n of names) assert.ok(html.includes(n.replace(/&/g, "&amp;")), `nota memuat ${n}`);
    const lk = await (await fetch(`${BASE}/api/orders/lookup`, { method: "POST", headers: { "Content-Type": "application/json", "X-Real-IP": `cart-lk-${RUN}` },
      body: JSON.stringify({ order_number: o.order.order_number, phone }) })).json();
    assert.equal(lk.items.length, 2);
    assert.equal(lk.items.reduce((s, i) => s + i.quantity, 0), 3);
  });
});

describe("keranjang kasir", () => {
  test("penjualan 2 produk dalam satu nota TK, stok terpotong per baris", async () => {
    for (const p of P) await setStock(p, 20);
    const r = await admin.call("/api/admin/store", {
      method: "POST", headers: { "Idempotency-Key": `cart-sale-${RUN}` },
      body: { kind: "sale", items: [{ price_id: P[0].id, quantity: 2 }, { price_id: P[2].id, quantity: 1 }], name: "Uji Kasir", payment_method: "cash" },
    });
    const j = await r.json();
    assert.equal(r.status, 201, JSON.stringify(j));
    refs.push(j.number);
    assert.equal(j.total, 2 * P[0].harga_beli + P[2].harga_beli);
    assert.equal((await itemsOf(j.number)).length, 2);
    assert.deepEqual([await stockOf(P[0]), await stockOf(P[2])], [18, 19]);
  });

  test("buyback 2 produk dalam satu nota BB: stok bertambah per baris, modal dibagi sebanding; batal admin membalik", async () => {
    await setStock(P[0], 5); await setStock(P[1], 5);
    const r = await admin.call("/api/admin/store", {
      method: "POST", headers: { "Idempotency-Key": `cart-bb-${RUN}` },
      body: { kind: "buyback", items: [{ price_id: P[0].id, quantity: 1 }, { price_id: P[1].id, quantity: 2 }], name: "Uji Jual", payment_method: "cash" },
    });
    const j = await r.json();
    assert.equal(r.status, 201, JSON.stringify(j));
    refs.push(j.number);
    assert.equal(j.total, P[0].harga_buyback + 2 * P[1].harga_buyback);
    assert.deepEqual([await stockOf(P[0]), await stockOf(P[1])], [6, 7]);
    const lots = (await db.query("SELECT price_id, unit_cost, qty_in FROM stock_lots WHERE ref = $1", [j.number])).rows;
    const lot1 = lots.find((l) => l.price_id === P[1].id);
    assert.equal(Math.round(Number(lot1.unit_cost)), Math.round(P[1].harga_buyback));
    const bb = (await db.query("SELECT id FROM buyback_requests WHERE request_number = $1", [j.number])).rows[0];
    const c = await admin.call(`/api/admin/buyback/${bb.id}`, { method: "PATCH", body: { status: "cancelled" } });
    assert.equal(c.status, 200, await c.text());
    assert.deepEqual([await stockOf(P[0]), await stockOf(P[1])], [5, 5]);
  });

  test("laporan: rincian per produk memuat semua baris pesanan multi-produk", async () => {
    const rep = await (await admin.call("/api/admin/report")).json();
    const keping = rep.sales_by.reduce((s, x) => s + x.keping, 0);
    assert.equal(rep.sales.keping, keping, "total keping = jumlah rincian per produk");
  });
});
