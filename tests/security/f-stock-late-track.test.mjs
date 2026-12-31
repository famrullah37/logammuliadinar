// Bug 31 Des 2026 (laporan pemilik): pesanan dibuat saat stok produk belum dilacak → stok mulai dilacak
// (Masuk dari pusat) → pesanan Selesai, tetapi stok tidak berkurang. Pembatalan pesanan seperti itu juga
// tidak boleh MENAMBAH stok yang tidak pernah dipotong.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN, BASE, cleanupRefs, client, newDb } from "./helpers.mjs";

const RUN = Date.now().toString(36);
let db, admin, price, orig;
const refs = [];
let ipN = 0;

before(async () => {
  db = await newDb();
  admin = client(`late-admin-${RUN}`);
  assert.equal(await admin.login(ADMIN.email, ADMIN.password), 200);
  price = (await db.query("SELECT id, variant_id, brand_id FROM prices WHERE harga_beli > 0 ORDER BY id DESC LIMIT 1 OFFSET 1")).rows[0];
  orig = (await db.query("SELECT stock, backorder_limit FROM prices WHERE id = $1", [price.id])).rows[0];
});
after(async () => {
  await cleanupRefs(db, refs);
  await db.query("DELETE FROM stock_lots WHERE price_id = $1 AND note = $2", [price.id, `late ${RUN}`]);
  await db.query("UPDATE prices SET stock = $2, backorder_limit = $3 WHERE id = $1", [price.id, orig.stock, orig.backorder_limit]);
  await db.end();
});

const stock = async () => (await db.query("SELECT stock FROM prices WHERE id = $1", [price.id])).rows[0].stock;
const newOrder = async (qty) => {
  const r = await fetch(`${BASE}/api/orders`, {
    method: "POST", headers: { "Content-Type": "application/json", "X-Real-IP": `late-${RUN}-${ipN++}` },
    body: JSON.stringify({ items: [{ variant_id: price.variant_id, brand_id: price.brand_id, quantity: qty }], buyer_name: "Uji Lacak Belakangan",
      buyer_phone: `0813${String(Date.now()).slice(-8)}`, delivery_method: "pickup", payment_method: "cod" }),
  });
  const j = await r.json();
  assert.equal(r.status, 201, j.error);
  refs.push(j.order.order_number);
  return (await db.query("SELECT id FROM orders WHERE order_number = $1", [j.order.order_number])).rows[0].id;
};
const setStatus = (id, status) => admin.call(`/api/admin/orders/${id}`, { method: "PATCH", body: { status } });
const startTracking = (n) => admin.call(`/api/admin/stock/${price.id}`, { method: "PATCH", body: { mode: "set", value: n, unit_cost: 1000000, note: `late ${RUN}` } });

describe("stok mulai dilacak setelah pesanan dibuat", () => {
  test("Selesai memotong stok yang belum pernah dipotong", async () => {
    await db.query("UPDATE prices SET stock = NULL, backorder_limit = NULL WHERE id = $1", [price.id]);
    const id = await newOrder(1);
    assert.equal((await startTracking(1)).status, 200);
    assert.equal(await stock(), 1);
    const r = await setStatus(id, "completed");
    assert.equal(r.status, 200, await r.text());
    assert.equal(await stock(), 0, "barang sudah diberikan ke pembeli → stok harus berkurang");
  });

  test("Batal tidak menambah stok yang tidak pernah dipotong", async () => {
    await db.query("UPDATE prices SET stock = NULL WHERE id = $1", [price.id]);
    const id = await newOrder(2);
    assert.equal((await startTracking(5)).status, 200);
    const r = await setStatus(id, "cancelled");
    assert.equal(r.status, 200, await r.text());
    assert.equal(await stock(), 5, "stok tidak boleh bertambah dari pembatalan");
  });

  test("regresi: pesanan biasa (stok dilacak sejak awal) tidak terpotong dua kali saat Selesai", async () => {
    await db.query("UPDATE prices SET stock = 10 WHERE id = $1", [price.id]);
    const id = await newOrder(3);
    assert.equal(await stock(), 7);
    assert.equal((await setStatus(id, "confirmed")).status, 200);
    assert.equal((await setStatus(id, "completed")).status, 200);
    assert.equal(await stock(), 7);
  });
});
