// Fitur 30 Des 2026: pembeli mengunggah bukti transfer. Upload publik → diuji ketat (jenis dari isi file,
// ukuran, pemilik pesanan, batas jumlah, akses lihat hanya staf, header aman).
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN, BASE, cleanupRefs, client, newDb } from "./helpers.mjs";

const RUN = Date.now().toString(36);
let db, admin, price, transfer, cod;
const refs = [];
const PHONE = `08134${String(Date.now()).slice(-7)}`;
// PNG 1×1 yang sah
const PNG = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000" +
  "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082", "hex");

const createOrder = async (payment_method, ip) => {
  const r = await fetch(`${BASE}/api/orders`, {
    method: "POST", headers: { "Content-Type": "application/json", "X-Real-IP": ip },
    body: JSON.stringify({ variant_id: price.variant_id, brand_id: price.brand_id, quantity: 1, buyer_name: "Uji Bukti",
      buyer_phone: PHONE, delivery_method: "pickup", payment_method }),
  });
  const j = await r.json();
  assert.equal(r.status, 201, JSON.stringify(j));
  refs.push(j.order.order_number);
  return j.order;
};

let ipN = 0;
const upload = (orderNumber, phone, bytes, name = "bukti.png", type = "image/png") => {
  const form = new FormData();
  form.set("order_number", orderNumber);
  form.set("phone", phone);
  form.set("file", new Blob([bytes], { type }), name);
  return fetch(`${BASE}/api/orders/proof`, { method: "POST", body: form, headers: { "X-Real-IP": `proof-${RUN}-${ipN++}` } });
};

before(async () => {
  db = await newDb();
  admin = client(`proof-admin-${RUN}`);
  assert.equal(await admin.login(ADMIN.email, ADMIN.password), 200);
  price = (await db.query("SELECT id, variant_id, brand_id FROM prices WHERE harga_beli > 0 ORDER BY id LIMIT 1")).rows[0];
  transfer = await createOrder("transfer", `proof-o1-${RUN}`);
  cod = await createOrder("cod", `proof-o2-${RUN}`);
});
after(async () => {
  await cleanupRefs(db, refs);
  await db.end();
});

describe("unggah bukti transfer", () => {
  test("nomor HP salah → 404 (tidak bisa mengunggah ke pesanan orang lain)", async () => {
    assert.equal((await upload(transfer.order_number, "081200000000", PNG)).status, 404);
  });

  test("file HTML/SVG yang diberi nama .png ditolak (jenis dicek dari isi)", async () => {
    const html = Buffer.from("<html><script>alert(1)</script></html>");
    assert.equal((await upload(transfer.order_number, PHONE, html)).status, 400);
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');
    assert.equal((await upload(transfer.order_number, PHONE, svg, "a.svg", "image/svg+xml")).status, 400);
  });

  test("file lebih dari 2 MB ditolak", async () => {
    const big = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024 + 10)]);
    const r = await upload(transfer.order_number, PHONE, big);
    assert.ok([400, 413].includes(r.status), `status ${r.status}`);
  });

  test("pesanan COD tidak menerima bukti transfer", async () => {
    assert.equal((await upload(cod.order_number, PHONE, PNG)).status, 400);
  });

  test("PNG sah diterima; admin bisa melihat dengan header aman; tanpa login 401", async () => {
    const r = await upload(transfer.order_number, PHONE, PNG);
    assert.equal(r.status, 201, await r.text());
    const list = await (await admin.call("/api/admin/orders?status=pending")).json();
    const o = list.find((x) => x.order_number === transfer.order_number);
    assert.equal(o.proofs.length, 1);
    assert.equal(o.proofs[0].data, undefined, "isi file tidak ikut di daftar");
    const f = await admin.call(`/api/admin/proofs/${o.proofs[0].id}`);
    assert.equal(f.status, 200);
    assert.equal(f.headers.get("content-type"), "image/png");
    assert.match(f.headers.get("content-security-policy") ?? "", /sandbox/);
    assert.equal(f.headers.get("x-content-type-options"), "nosniff");
    assert.deepEqual(Buffer.from(await f.arrayBuffer()), PNG);
    assert.equal((await fetch(`${BASE}/api/admin/proofs/${o.proofs[0].id}`)).status, 401);
  });

  test("maksimal 3 file per pesanan", async () => {
    assert.equal((await upload(transfer.order_number, PHONE, PNG)).status, 201);
    assert.equal((await upload(transfer.order_number, PHONE, PNG)).status, 201);
    assert.equal((await upload(transfer.order_number, PHONE, PNG)).status, 409);
  });

  test("pesanan selesai/batal tidak menerima unggahan baru", async () => {
    await db.query("UPDATE orders SET status = 'cancelled' WHERE order_number = $1", [transfer.order_number]);
    await db.query("DELETE FROM payment_proofs WHERE order_id = (SELECT id FROM orders WHERE order_number = $1)", [transfer.order_number]);
    assert.equal((await upload(transfer.order_number, PHONE, PNG)).status, 409);
  });
});
