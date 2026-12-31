// Fitur 31 Des 2026: berat kirim per pecahan (gram, termasuk kemasan) untuk berat kiriman & ongkir.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN, BASE, cleanupRefs, client, newDb } from "./helpers.mjs";

const RUN = Date.now().toString(36);
let db, admin, v, price;
const refs = [];

before(async () => {
  db = await newDb();
  admin = client(`ship-admin-${RUN}`);
  assert.equal(await admin.login(ADMIN.email, ADMIN.password), 200);
  price = (await db.query("SELECT id, variant_id, brand_id FROM prices WHERE harga_beli > 0 ORDER BY id LIMIT 1")).rows[0];
  v = (await db.query("SELECT * FROM product_variants WHERE id = $1", [price.variant_id])).rows[0];
});
after(async () => {
  await db.query("UPDATE product_variants SET ship_weight = $2 WHERE id = $1", [v.id, v.ship_weight]);
  await cleanupRefs(db, refs);
  await db.end();
});

const putVariant = (ship_weight) => admin.call(`/api/admin/variants/${v.id}`, {
  method: "PUT",
  body: { product_id: v.product_id, type_name: v.type_name, weight: Number(v.weight), purity: v.purity,
    image_url: v.image_url ?? "", description: v.description ?? "", ship_weight },
});
const shipOf = async () => (await db.query("SELECT ship_weight FROM product_variants WHERE id = $1", [v.id])).rows[0].ship_weight;

describe("berat kirim per pecahan", () => {
  test("disimpan, dikosongkan (perkiraan), dan nilai tidak valid ditolak", async () => {
    assert.equal((await putVariant(42.5)).status, 200);
    assert.equal(Number(await shipOf()), 42.5);
    assert.equal((await putVariant("")).status, 200);
    assert.equal(await shipOf(), null);
    assert.equal((await putVariant(-3)).status, 400);
    assert.equal((await putVariant("abc")).status, 400);
  });

  test("ikut di data harga publik dan di item pesanan", async () => {
    await putVariant(50);
    const pub = (await (await fetch(`${BASE}/api/prices`)).json()).find((x) => x.id === price.id);
    assert.equal(Number(pub.product_variants.ship_weight), 50);
    const phone = `0813${String(Date.now()).slice(-8)}`;
    const r = await fetch(`${BASE}/api/orders`, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Real-IP": `ship-${RUN}` },
      body: JSON.stringify({ items: [{ variant_id: price.variant_id, brand_id: price.brand_id, quantity: 3 }], buyer_name: "Uji Berat",
        buyer_phone: phone, delivery_method: "delivery", delivery_address: "Jl. Uji 1", delivery_city: "Kota Uji",
        delivery_postal_code: "12345", payment_method: "cod" }),
    });
    const j = await r.json();
    assert.equal(r.status, 201, j.error);
    refs.push(j.order.order_number);
    const list = await (await admin.call("/api/admin/orders?status=pending")).json();
    const o = list.find((x) => x.order_number === j.order.order_number);
    assert.equal(Number(o.items[0].ship_weight), 50);
    assert.equal(o.items[0].quantity * Number(o.items[0].ship_weight), 150, "berat kiriman 3 × 50 g");
  });
});
