// Fitur 31 Des 2026: stok masuk dari pusat multi-produk (satu faktur). Kas keluar dicatat sekali,
// lot FIFO per produk, aman dari klik ganda (Idempotency-Key), hanya admin.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN, client, newDb } from "./helpers.mjs";

const RUN = Date.now().toString(36);
let db, admin, P, orig;
const refs = [];

before(async () => {
  db = await newDb();
  admin = client(`purch-admin-${RUN}`);
  assert.equal(await admin.login(ADMIN.email, ADMIN.password), 200);
  P = (await db.query("SELECT id FROM prices ORDER BY id LIMIT 2")).rows;
  orig = (await db.query("SELECT id, stock FROM prices WHERE id = ANY($1)", [P.map((p) => p.id)])).rows;
});
after(async () => {
  for (const r of refs) {
    await db.query("DELETE FROM stock_movements WHERE ref = $1", [r]);
    await db.query("DELETE FROM stock_lots WHERE ref = $1", [r]);
    await db.query("DELETE FROM cash_entries WHERE ref = $1", [r]);
  }
  for (const o of orig) await db.query("UPDATE prices SET stock = $2 WHERE id = $1", [o.id, o.stock]);
  await db.end();
});

const stockOf = async (id) => (await db.query("SELECT stock FROM prices WHERE id = $1", [id])).rows[0].stock;
const VENDOR = `CV Uji Vendor ${RUN}`;
const purchase = (c, items, key, vendor = VENDOR) => c.call("/api/admin/stock/purchase", {
  method: "POST", headers: key ? { "Idempotency-Key": key } : {}, body: { items, note: `faktur uji ${RUN}`, vendor },
});

describe("stok masuk multi-produk", () => {
  test("2 produk satu faktur: stok bertambah, lot per produk, kas keluar SEKALI sebesar total", async () => {
    await db.query("UPDATE prices SET stock = 3 WHERE id = $1", [P[0].id]);
    await db.query("UPDATE prices SET stock = NULL WHERE id = $1", [P[1].id]); // belum dilacak → mulai dilacak
    const r = await purchase(admin, [{ price_id: P[0].id, quantity: 2, unit_cost: 1000000 }, { price_id: P[1].id, quantity: 5, unit_cost: 250000 }], `purch-${RUN}-1`);
    const j = await r.json();
    assert.equal(r.status, 201, JSON.stringify(j));
    refs.push(j.ref);
    assert.equal(j.total, 2 * 1000000 + 5 * 250000);
    assert.deepEqual([await stockOf(P[0].id), await stockOf(P[1].id)], [5, 5]);
    const lots = (await db.query("SELECT price_id, unit_cost, qty_in, source, vendor FROM stock_lots WHERE ref = $1", [j.ref])).rows;
    assert.equal(lots.length, 2);
    assert.ok(lots.every((l) => l.source === "pusat" && l.vendor === VENDOR), "vendor tersimpan di setiap lot");
    const cash = (await db.query("SELECT amount, category, direction FROM cash_entries WHERE ref = $1", [j.ref])).rows;
    assert.equal(cash.length, 1, "kas keluar satu entri per faktur");
    assert.equal(Number(cash[0].amount), j.total);
    assert.equal(cash[0].category, "pembelian_stok");
    const desc = (await db.query("SELECT description FROM cash_entries WHERE ref = $1", [j.ref])).rows[0].description;
    assert.ok(desc.includes(VENDOR), "nama vendor di keterangan kas");
    const sug = await (await admin.call("/api/admin/stock/purchase")).json();
    assert.ok(sug.vendors.includes(VENDOR), "vendor muncul di saran");
  });

  test("dikirim ulang dengan kunci sama → tidak tercatat dua kali", async () => {
    const items = [{ price_id: P[0].id, quantity: 1, unit_cost: 900000 }];
    const a = await purchase(admin, items, `purch-${RUN}-2`);
    const ja = await a.json();
    refs.push(ja.ref);
    const before = await stockOf(P[0].id);
    const b = await purchase(admin, items, `purch-${RUN}-2`);
    const jb = await b.json();
    assert.equal(b.status, 200);
    assert.equal(jb.ref, ja.ref);
    assert.equal(await stockOf(P[0].id), before, "stok tidak bertambah lagi");
  });

  test("input salah ditolak; kasir tidak boleh", async () => {
    assert.equal((await purchase(admin, [], `purch-${RUN}-3`)).status, 400);
    assert.equal((await purchase(admin, [{ price_id: P[0].id, quantity: 1, unit_cost: 1 }], `purch-${RUN}-7`, "  ")).status, 400, "vendor wajib");
    assert.equal((await purchase(admin, [{ price_id: P[0].id, quantity: 0, unit_cost: 1 }], `purch-${RUN}-4`)).status, 400);
    assert.equal((await purchase(admin, [{ price_id: P[0].id, quantity: 1, unit_cost: 0 }], `purch-${RUN}-5`)).status, 400);
    const email = `purch-kasir-${RUN}@lokal.test`;
    await admin.call("/api/admin/users", { method: "POST", body: { email, role: "kasir", password: "Laci-Toko-2026!x" } });
    const k = client(`purch-kasir-${RUN}`);
    assert.equal(await k.login(email, "Laci-Toko-2026!x"), 200);
    assert.equal((await purchase(k, [{ price_id: P[0].id, quantity: 1, unit_cost: 1 }], `purch-${RUN}-6`)).status, 403);
    await db.query("DELETE FROM admin_users WHERE email = $1", [email]);
  });
});
