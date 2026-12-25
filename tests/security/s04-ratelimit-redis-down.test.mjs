// S-04 · Pembatasan percobaan login harus tetap bekerja walau Redis bermasalah.
// Sebelumnya: Redis error → semua percobaan diloloskan (fail-open) → tebak-password tanpa batas.
// Jalankan server LOKAL dengan REDIS_URL ke port yang mati (mis. redis://localhost:6399/5):
//   BASE_URL=http://localhost:3100 node --test "tests/security/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";

const BASE = process.env.BASE_URL ?? "http://localhost:3100";
if (/logammuliadinar\.com/.test(BASE)) throw new Error("Test ini tidak boleh dijalankan ke produksi");
const RUN = Date.now().toString(36);

test("login salah berulang dari satu IP diblokir (429) di percobaan ke-11, walau Redis mati", async () => {
  const codes = [];
  for (let i = 0; i < 12; i++) {
    const r = await fetch(`${BASE}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Real-IP": `s04-${RUN}` },
      // email berbeda tiap percobaan: yang diuji batas per IP (10 / 15 menit)
      body: JSON.stringify({ email: `s04-${RUN}-${i}@contoh.invalid`, password: "salah-salah" }),
    });
    codes.push(r.status);
  }
  assert.deepEqual(codes.slice(0, 10), Array(10).fill(401), `10 percobaan pertama ditolak biasa: ${codes.join(" ")}`);
  assert.equal(codes[10], 429, `percobaan ke-11 seharusnya 429: ${codes.join(" ")}`);
  assert.equal(codes[11], 429);
});

test("batas per email tetap bekerja walau Redis mati", async () => {
  const email = `s04-mail-${RUN}@contoh.invalid`;
  let last = 0;
  for (let i = 0; i < 21; i++) {
    const r = await fetch(`${BASE}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Real-IP": `s04m-${RUN}-${i}` }, // IP berbeda tiap percobaan
      body: JSON.stringify({ email, password: "salah-salah" }),
    });
    last = r.status;
  }
  assert.equal(last, 429, "percobaan ke-21 untuk email yang sama seharusnya 429");
});

test("regresi: permintaan sah tetap dilayani saat Redis mati (checkout tidak terhenti)", async () => {
  const r = await fetch(`${BASE}/api/prices`);
  assert.equal(r.status, 200);
  const r2 = await fetch(`${BASE}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Real-IP": `s04o-${RUN}` },
    body: "{}",
  });
  assert.equal(r2.status, 400, "validasi berjalan normal (bukan 429/500)");
});
