// S-21 · Halaman "Pesanan Berhasil!" tidak boleh menampilkan nomor pesanan palsu dari URL.
// Sebelumnya /checkout/sukses?no=<teks-apa-saja> menampilkan teks itu sebagai nomor pesanan di domain resmi.
// Butuh browser (Playwright). Hanya untuk server LOKAL:
//   PLAYWRIGHT_CORE=/path/ke/node_modules/playwright-core BASE_URL=http://localhost:3100 \
//   DATABASE_URL=postgresql://... node --test "tests/security/*.test.mjs"
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import pg from "pg";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
if (/logammuliadinar\.com/.test(BASE)) throw new Error("Test ini tidak boleh dijalankan ke produksi");
const PW = process.env.PLAYWRIGHT_CORE;
const RUN = Date.now().toString(36);
let browser, db, realOrder;

before(async () => {
  if (!PW) return;
  const { chromium } = createRequire(import.meta.url)(PW);
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL ?? "msedge", headless: true });
  db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  const price = (await db.query("SELECT variant_id, brand_id FROM prices WHERE harga_beli > 0 ORDER BY id LIMIT 1")).rows[0];
  const r = await fetch(`${BASE}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Real-IP": `s21-${RUN}` },
    body: JSON.stringify({ ...price, quantity: 1, buyer_name: "Uji S-21", buyer_phone: "081277776666", delivery_method: "pickup", payment_method: "transfer" }),
  });
  realOrder = (await r.json()).order?.order_number;
});

after(async () => {
  await browser?.close();
  if (db) {
    await db.query("DELETE FROM stock_movements WHERE ref = $1", [realOrder]);
    await db.query("DELETE FROM orders WHERE order_number = $1", [realOrder]);
    await db.end();
  }
});

const pageText = async (path) => {
  const page = await browser.newPage();
  await page.goto(BASE + path);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(500);
  const text = await page.locator("body").innerText();
  await page.close();
  return text;
};

test("nomor pesanan palsu dari URL tidak ditampilkan & bukan 'Pesanan Berhasil'", { skip: !PW && "PLAYWRIGHT_CORE belum di-set" }, async () => {
  const fake = "TRANSFER-KE-BCA-1234567-AN-PENIPU";
  const text = await pageText(`/checkout/sukses?no=${fake}&phone=081200000000`);
  assert.ok(!text.includes(fake), "teks dari URL tidak boleh tampil sebagai nomor pesanan");
  assert.ok(!/Pesanan Berhasil/i.test(text), "pesanan yang tidak ada tidak boleh disebut berhasil");
});

test("tanpa parameter juga tidak menampilkan 'Pesanan Berhasil'", { skip: !PW && "PLAYWRIGHT_CORE belum di-set" }, async () => {
  const text = await pageText("/checkout/sukses");
  assert.ok(!/Pesanan Berhasil/i.test(text));
});

test("regresi: pesanan asli tetap tampil 'Pesanan Berhasil!' dengan nomornya", { skip: !PW && "PLAYWRIGHT_CORE belum di-set" }, async () => {
  assert.ok(realOrder, "pesanan uji gagal dibuat");
  const text = await pageText(`/checkout/sukses?no=${realOrder}&phone=081277776666`);
  assert.match(text, /Pesanan Berhasil/);
  assert.ok(text.includes(realOrder));
});
