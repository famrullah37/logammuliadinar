// Fitur 30 Des 2026: barang kosong tampil / disembunyikan per baris harga (diatur admin di menu Stok).
// Halaman detail tetap bisa dibuka; kasir tidak boleh mengubah pengaturan.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { ADMIN, BASE, client, newDb } from "./helpers.mjs";

const RUN = Date.now().toString(36);
let db, admin, price, orig;

before(async () => {
  db = await newDb();
  admin = client(`f-admin-${RUN}`);
  assert.equal(await admin.login(ADMIN.email, ADMIN.password), 200);
  const items = await (await fetch(`${BASE}/api/prices`)).json();
  price = items.find((x) => x.href);
  orig = (await db.query("SELECT stock, show_when_empty FROM prices WHERE id = $1", [price.id])).rows[0];
});

after(async () => {
  await db.query("UPDATE prices SET stock = $2, show_when_empty = $3 WHERE id = $1", [price.id, orig.stock, orig.show_when_empty]);
  await db.end();
});

const listed = async () => (await (await fetch(`${BASE}/api/prices`)).json()).some((x) => x.id === price.id);
const inSitemap = async () => (await (await fetch(`${BASE}/sitemap.xml`)).text()).includes(price.href);

describe("barang kosong: tampil / disembunyikan", () => {
  test("bawaan: barang kosong tetap tampil", async () => {
    await db.query("UPDATE prices SET stock = 0, show_when_empty = true WHERE id = $1", [price.id]);
    assert.equal(await listed(), true);
  });

  test("admin menyembunyikan → hilang dari tabel harga & sitemap, detail tetap 200", async () => {
    const r = await admin.call(`/api/admin/stock/${price.id}`, { method: "PATCH", body: { mode: "visibility", show_when_empty: false } });
    assert.equal(r.status, 200);
    assert.equal(await listed(), false);
    assert.equal(await inSitemap(), false);
    assert.equal((await fetch(BASE + price.href)).status, 200);
  });

  test("stok diisi lagi → otomatis tampil walau pengaturan 'sembunyikan'", async () => {
    await db.query("UPDATE prices SET stock = 5 WHERE id = $1", [price.id]);
    assert.equal(await listed(), true);
  });

  test("kasir tidak boleh mengubah pengaturan (403)", async () => {
    const email = `f-kasir-${RUN}@lokal.test`;
    assert.equal((await admin.call("/api/admin/users", { method: "POST", body: { email, role: "kasir", password: "Kasir-Uji-2026" } })).status, 201);
    const kasir = client(`f-kasir-${RUN}`);
    assert.equal(await kasir.login(email, "Kasir-Uji-2026"), 200);
    const r = await kasir.call(`/api/admin/stock/${price.id}`, { method: "PATCH", body: { mode: "visibility", show_when_empty: true } });
    assert.equal(r.status, 403);
    await db.query("DELETE FROM admin_users WHERE email = $1", [email]);
  });

  test("nilai tidak valid ditolak (400)", async () => {
    const r = await admin.call(`/api/admin/stock/${price.id}`, { method: "PATCH", body: { mode: "visibility", show_when_empty: "ya" } });
    assert.equal(r.status, 400);
  });
});
