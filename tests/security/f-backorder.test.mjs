// Keputusan 31 Des 2026: stok tidak membatasi pesanan online (bawaan). Pesanan melebihi stok diterima tanpa
// memotong stok (stock_held = false, label admin "stok belum ada"); pembeli tidak melihat info stok.
// Admin bisa membatasi per barang (backorder_limit: 0 = sesuai stok, N = maks. N keping melebihi stok).
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN, BASE, cleanupRefs, client, newDb } from "./helpers.mjs";

const RUN = Date.now().toString(36);
let db, admin, price, orig;
const refs = [];

before(async () => {
  db = await newDb();
  admin = client(`bo-admin-${RUN}`);
  assert.equal(await admin.login(ADMIN.email, ADMIN.password), 200);
  price = (await db.query("SELECT id, variant_id, brand_id FROM prices WHERE harga_beli > 0 ORDER BY id DESC LIMIT 1")).rows[0];
  orig = (await db.query("SELECT stock, backorder_limit FROM prices WHERE id = $1", [price.id])).rows[0];
});
after(async () => {
  await cleanupRefs(db, refs);
  await db.query("DELETE FROM stock_lots WHERE price_id = $1 AND note = $2", [price.id, `bo ${RUN}`]);
  await db.query("UPDATE prices SET stock = $2, backorder_limit = $3 WHERE id = $1", [price.id, orig.stock, orig.backorder_limit]);
  await db.end();
});

const stock = async () => (await db.query("SELECT stock FROM prices WHERE id = $1", [price.id])).rows[0].stock;
const order = async (qty, i) => {
  const r = await fetch(`${BASE}/api/orders`, {
    method: "POST", headers: { "Content-Type": "application/json", "X-Real-IP": `bo-${RUN}-${i}` },
    body: JSON.stringify({ variant_id: price.variant_id, brand_id: price.brand_id, quantity: qty, buyer_name: "Uji Inden",
      buyer_phone: `08133${String(Date.now()).slice(-7)}`, delivery_method: "pickup", payment_method: "cod" }),
  });
  const j = await r.json();
  if (j.order?.order_number) refs.push(j.order.order_number);
  return { status: r.status, order: j.order, error: j.error };
};
const orderRow = (no) => db.query("SELECT id, status, stock_held FROM orders WHERE order_number = $1", [no]).then((r) => r.rows[0]);

describe("stok tidak membatasi pesanan online (bawaan)", () => {
  test("stok 0 → pesanan tetap masuk, stok tidak minus, tidak tampil 'habis' ke pembeli", async () => {
    await db.query("UPDATE prices SET stock = 0, backorder_limit = NULL WHERE id = $1", [price.id]);
    const o = await order(5, 1);
    assert.equal(o.status, 201, o.error);
    assert.equal(o.order.backorder, true);
    assert.equal(await stock(), 0);
    const pub = (await (await fetch(`${BASE}/api/prices`)).json()).find((x) => x.id === price.id);
    assert.ok(pub, "barang tetap tampil di tabel harga");
  });

  test("pesanan melebihi stok tidak dibatalkan otomatis", async () => {
    const o = await order(1, 2);
    const row = await orderRow(o.order.order_number);
    await db.query("UPDATE orders SET created_at = now() - interval '3 days' WHERE id = $1", [row.id]);
    await fetch(`${BASE}/api/prices`); // memicu pembatalan otomatis (throttle 0 di test)
    await admin.call("/api/admin/orders");
    assert.equal((await orderRow(o.order.order_number)).status, "pending");
  });

  test("Selesai ditolak sampai stok cukup; setelah stok diisi, stok dipotong", async () => {
    await db.query("UPDATE prices SET stock = 0 WHERE id = $1", [price.id]);
    const o = await order(2, 3);
    const row = await orderRow(o.order.order_number);
    let r = await admin.call(`/api/admin/orders/${row.id}`, { method: "PATCH", body: { status: "completed" } });
    assert.equal(r.status, 409);
    assert.match((await r.json()).error, /Stok belum cukup/);
    r = await admin.call(`/api/admin/stock/${price.id}`, { method: "PATCH", body: { mode: "set", value: 10, unit_cost: 1000000, note: `bo ${RUN}` } });
    assert.equal(r.status, 200);
    r = await admin.call(`/api/admin/orders/${row.id}`, { method: "PATCH", body: { status: "completed" } });
    assert.equal(r.status, 200, await r.text());
    assert.equal(await stock(), 8);
    assert.equal((await orderRow(o.order.order_number)).stock_held, true);
  });

  test("pesanan dalam stok memotong stok seperti biasa", async () => {
    await db.query("UPDATE prices SET stock = 10 WHERE id = $1", [price.id]);
    const o = await order(3, 4);
    assert.equal(o.order.backorder, false);
    assert.equal(await stock(), 7);
  });
});

describe("admin membatasi pesanan sesuai stok", () => {
  test("batas 0 → stok kosong tidak bisa dipesan (pesan tanpa angka)", async () => {
    await db.query("UPDATE prices SET stock = 0 WHERE id = $1", [price.id]);
    const r = await admin.call(`/api/admin/stock/${price.id}`, { method: "PATCH", body: { mode: "backorder", backorder_limit: 0 } });
    assert.equal(r.status, 200);
    const o = await order(1, 5);
    assert.equal(o.status, 409);
    assert.ok(!/\d/.test(o.error));
  });

  test("batas 3 → total pesanan melebihi stok maks. 3 keping", async () => {
    await db.query("UPDATE orders SET status = 'cancelled' WHERE order_number = ANY($1) AND NOT stock_held", [refs]);
    await admin.call(`/api/admin/stock/${price.id}`, { method: "PATCH", body: { mode: "backorder", backorder_limit: 3 } });
    assert.equal((await order(2, 6)).status, 201);
    assert.equal((await order(1, 7)).status, 201);
    assert.equal((await order(1, 8)).status, 409);
  });

  test("nilai batas tidak valid ditolak; kasir tidak boleh mengatur", async () => {
    assert.equal((await admin.call(`/api/admin/stock/${price.id}`, { method: "PATCH", body: { mode: "backorder", backorder_limit: -1 } })).status, 400);
    const email = `bo-kasir-${RUN}@lokal.test`;
    await admin.call("/api/admin/users", { method: "POST", body: { email, role: "kasir", password: "Kasir-Uji-2026" } });
    const kasir = client(`bo-kasir-${RUN}`);
    assert.equal(await kasir.login(email, "Kasir-Uji-2026"), 200);
    assert.equal((await kasir.call(`/api/admin/stock/${price.id}`, { method: "PATCH", body: { mode: "backorder", backorder_limit: null } })).status, 403);
    await db.query("DELETE FROM admin_users WHERE email = $1", [email]);
  });
});
