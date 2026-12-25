// S-02 · Tamu tidak boleh bisa menahan stok tanpa batas lewat pesanan online.
// Aturan: batas 20 keping per pesanan online; pesanan "Menunggu" yang tidak dikonfirmasi dibatalkan
// setelah 24 jam, atau setelah 60 menit bila stok produknya sudah habis.
// Uji integrasi terhadap server & database LOKAL (jangan arahkan ke produksi):
//   BASE_URL=http://localhost:3100 DATABASE_URL=postgresql://... node --test "tests/security/*.test.mjs"
// Server dijalankan dengan ORDER_EXPIRY_THROTTLE_MS=0 agar pembatalan otomatis langsung terlihat.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
if (/logammuliadinar\.com/.test(BASE)) throw new Error("Test ini tidak boleh dijalankan ke produksi");
const RUN = Date.now().toString(36);
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
const created = [];
let price; // baris harga uji (stok dilacak)

const order = async (quantity, tag) => {
  const r = await fetch(`${BASE}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Real-IP": `s02-${RUN}-${tag}` },
    body: JSON.stringify({
      variant_id: price.variant_id, brand_id: price.brand_id, quantity,
      buyer_name: "Uji S-02", buyer_phone: "081234567890", delivery_method: "pickup", payment_method: "transfer",
    }),
  });
  const body = await r.json();
  if (body.order?.order_number) created.push(body.order.order_number);
  return { status: r.status, num: body.order?.order_number };
};
const stockNow = async () => (await db.query("SELECT stock FROM prices WHERE id = $1", [price.id])).rows[0].stock;
const setStock = (n) => db.query("UPDATE prices SET stock = $2 WHERE id = $1", [price.id, n]);
const age = (num, interval) => db.query(`UPDATE orders SET created_at = now() - interval '${interval}' WHERE order_number = $1`, [num]);
const statusOf = async (num) => (await db.query("SELECT status FROM orders WHERE order_number = $1", [num])).rows[0].status;
const trigger = () => fetch(`${BASE}/api/prices`); // katalog publik dibuka → pembersihan berjalan

before(async () => {
  await db.connect();
  price = (await db.query("SELECT id, variant_id, brand_id, stock FROM prices WHERE harga_beli > 0 ORDER BY id LIMIT 1")).rows[0];
  assert.ok(price, "butuh minimal satu harga di database uji");
  price.originalStock = price.stock;
  await setStock(30);
  await db.query(
    "INSERT INTO stock_lots (price_id, source, unit_cost, qty_in, qty_remaining, note) VALUES ($1, 'awal', 1000000, 100, 100, $2)",
    [price.id, `s02 ${RUN}`],
  );
});

after(async () => {
  await db.query("DELETE FROM stock_allocations WHERE ref = ANY($1)", [created]);
  await db.query("DELETE FROM stock_movements WHERE ref = ANY($1)", [created]);
  await db.query("DELETE FROM orders WHERE order_number = ANY($1)", [created]);
  await db.query("DELETE FROM stock_lots WHERE price_id = $1 AND note = $2", [price.id, `s02 ${RUN}`]);
  await setStock(price.originalStock);
  await db.end();
});

test("pesanan online di atas batas per pesanan ditolak (sebelumnya 1.000 keping lolos)", async () => {
  for (const qty of [21, 30]) {
    assert.equal((await order(qty, `q${qty}`)).status, 400, `jumlah ${qty} seharusnya ditolak`);
  }
  assert.equal(await stockNow(), 30, "stok tidak boleh berkurang oleh pesanan yang ditolak");
});

test("stok masih ada: pesanan 61 menit tetap, pesanan > 24 jam dibatalkan & stok kembali", async () => {
  await setStock(30);
  const o = await order(5, "normal");
  assert.equal(o.status, 201);
  assert.equal(await stockNow(), 25);

  await age(o.num, "61 minutes");
  await trigger();
  assert.equal(await statusOf(o.num), "pending", "stok masih 25 → belum boleh dibatalkan di menit ke-61");

  await age(o.num, "25 hours");
  await trigger();
  assert.equal(await statusOf(o.num), "cancelled", "lewat 24 jam → dibatalkan otomatis");
  assert.equal(await stockNow(), 30, "stok seharusnya kembali");
});

test("permintaan tinggi: stok habis karena pesanan → dilepas setelah 60 menit", async () => {
  await setStock(3);
  const o = await order(3, "soldout");
  assert.equal(o.status, 201);
  assert.equal(await stockNow(), 0, "stok habis tertahan pesanan");

  await age(o.num, "59 minutes");
  await trigger();
  assert.equal(await statusOf(o.num), "pending", "baru 59 menit → belum dilepas");

  await age(o.num, "61 minutes");
  await trigger();
  assert.equal(await statusOf(o.num), "cancelled", "stok habis + > 60 menit → dilepas");
  assert.equal(await stockNow(), 3, "stok kembali tersedia untuk pembeli lain");
});

test("pesanan yang sudah Dikonfirmasi admin tidak ikut dibatalkan (stok habis & > 24 jam)", async () => {
  await setStock(2);
  const o = await order(2, "confirmed");
  assert.equal(o.status, 201);
  await db.query("UPDATE orders SET status = 'confirmed', created_at = now() - interval '30 hours' WHERE order_number = $1", [o.num]);
  await trigger();
  assert.equal(await statusOf(o.num), "confirmed");
});

test("regresi: pesanan normal ≤ batas tetap berhasil & mengurangi stok", async () => {
  await setStock(10);
  const o = await order(1, "ok");
  assert.equal(o.status, 201);
  assert.equal(await stockNow(), 9);
});
