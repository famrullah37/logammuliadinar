// S-03 · Gambar pratinjau link tidak boleh menampilkan teks bebas dari URL di bawah merek situs.
// Sebelumnya /harga/<teks-apa-saja>/opengraph-image menghasilkan kartu bermerek berisi teks dari URL.
// Hanya untuk server LOKAL:
//   BASE_URL=http://localhost:3100 node --test "tests/security/*.test.mjs"
import { before, test } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
if (/logammuliadinar\.com/.test(BASE)) throw new Error("Test ini tidak boleh dijalankan ke produksi");
let realCategories = [];

before(async () => {
  // Kategori sah diambil dari sitemap (dibentuk dari database).
  const xml = await (await fetch(`${BASE}/sitemap.xml`)).text();
  realCategories = [...xml.matchAll(/<loc>[^<]*?(\/harga\/[^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.ok(realCategories.length > 0, "butuh minimal satu kategori di database uji");
});

test("URL kategori palsu tidak menghasilkan gambar bermerek (404)", async () => {
  for (const fake of ["situs-ini-penipuan-transfer-ke-rek-123", "promo-palsu", "x"]) {
    const r = await fetch(`${BASE}/harga/${fake}/opengraph-image`);
    assert.equal(r.status, 404, `/harga/${fake}/opengraph-image seharusnya 404, dapat ${r.status}`);
  }
});

test("halaman kategori palsu juga 404 (konsisten)", async () => {
  assert.equal((await fetch(`${BASE}/harga/situs-ini-penipuan`)).status, 404);
});

test("regresi: gambar pratinjau kategori yang sah tetap tersedia", async () => {
  for (const path of realCategories) {
    const r = await fetch(`${BASE}${path}/opengraph-image`);
    assert.equal(r.status, 200, path);
    assert.match(r.headers.get("content-type") ?? "", /image\/png/);
  }
});
