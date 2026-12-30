// Temuan audit 30 Des 2026 (docs/SECURITY_AUDIT.md): A-02, A-03, A-05, A-06, A-08, A-09 — server & DB LOKAL.
//   BASE_URL=http://localhost:3100 DATABASE_URL=postgresql://... node --test "tests/security/*.test.mjs"
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { ADMIN, BASE, cleanupRefs, client, newDb } from "./helpers.mjs";

const RUN = Date.now().toString(36);
let db, admin, price;
const refs = [];
const emails = [];

before(async () => {
  db = await newDb();
  admin = client(`a-admin-${RUN}`);
  assert.equal(await admin.login(ADMIN.email, ADMIN.password), 200);
  price = (await db.query(
    "SELECT id, variant_id, brand_id, stock FROM prices WHERE harga_beli > 0 ORDER BY id LIMIT 1",
  )).rows[0];
});

after(async () => {
  await cleanupRefs(db, refs);
  await db.query("DELETE FROM admin_users WHERE email = ANY($1)", [emails]);
  await db.query("DELETE FROM bank_accounts WHERE holder = $1", [`Uji A03 ${RUN}`]);
  await db.query("UPDATE prices SET stock = $2 WHERE id = $1", [price.id, price.stock]);
  await db.end();
});

describe("A-09 · kategori kas manual hanya dari daftar", () => {
  for (const category of ["constructor", "toString", "__proto__"]) {
    test(`kategori "${category}" ditolak`, async () => {
      const r = await admin.call("/api/admin/cash", { method: "POST", body: { direction: "out", category, amount: 1000 } });
      const body = await r.json();
      if (r.status === 201) await db.query("DELETE FROM cash_entries WHERE id = $1", [body.id]);
      assert.equal(r.status, 400);
    });
  }
  test("regresi: kategori sah tetap diterima", async () => {
    const r = await admin.call("/api/admin/cash", { method: "POST", body: { direction: "out", category: "operasional", amount: 1000, description: `uji ${RUN}` } });
    assert.equal(r.status, 201);
    await db.query("DELETE FROM cash_entries WHERE id = $1", [(await r.json()).id]);
  });
});

describe("A-08 · umur sesi & password", () => {
  test("sesi lebih dari 12 jam berakhir walau terus aktif", async () => {
    const c = client(`a08-${RUN}`);
    assert.equal(await c.login(ADMIN.email, ADMIN.password), 200);
    assert.equal((await c.call("/api/auth/me")).status, 200);
    await db.query(
      "UPDATE admin_sessions SET created_at = now() - interval '13 hours' WHERE id = (SELECT id FROM admin_sessions ORDER BY created_at DESC LIMIT 1)",
    );
    assert.equal((await c.call("/api/auth/me")).status, 401);
  });

  for (const password of ["12345678", "password", "admin123", "logammulia"]) {
    test(`password umum "${password}" ditolak saat membuat pengguna`, async () => {
      const email = `a08-${password}-${RUN}@lokal.test`;
      emails.push(email);
      const r = await admin.call("/api/admin/users", { method: "POST", body: { email, role: "kasir", password } });
      assert.equal(r.status, 400);
    });
  }
  test("regresi: password yang kuat diterima", async () => {
    const email = `a08-ok-${RUN}@lokal.test`;
    emails.push(email);
    const r = await admin.call("/api/admin/users", { method: "POST", body: { email, role: "kasir", password: "Kuat-Sekali-2026" } });
    assert.equal(r.status, 201);
  });
});

describe("A-03 · ubah rekening toko butuh konfirmasi password", () => {
  const account = { bank: "BSI", account_number: "9988776655", holder: `Uji A03 ${RUN}` };
  test("tanpa password → ditolak", async () => {
    const r = await admin.call("/api/admin/bank_accounts", { method: "POST", body: account });
    if (r.status === 201) await db.query("DELETE FROM bank_accounts WHERE id = $1", [(await r.json()).id]);
    assert.equal(r.status, 403);
  });
  test("password salah → ditolak", async () => {
    const r = await admin.call("/api/admin/bank_accounts", { method: "POST", body: { ...account, confirm_password: "salah-salah" } });
    if (r.status === 201) await db.query("DELETE FROM bank_accounts WHERE id = $1", [(await r.json()).id]);
    assert.equal(r.status, 403);
  });
  test("password benar → tambah & hapus berhasil; hapus tanpa password ditolak", async () => {
    const r = await admin.call("/api/admin/bank_accounts", { method: "POST", body: { ...account, confirm_password: ADMIN.password } });
    assert.equal(r.status, 201);
    const { id } = await r.json();
    assert.equal((await admin.call(`/api/admin/bank_accounts/${id}`, { method: "DELETE" })).status, 403);
    assert.equal((await admin.call(`/api/admin/bank_accounts/${id}`, { method: "DELETE", body: { confirm_password: ADMIN.password } })).status, 200);
  });
  test("regresi: brand/produk tidak butuh password", async () => {
    const r = await admin.call("/api/admin/brands", { method: "POST", body: { name: `Brand A03 ${RUN}` } });
    assert.equal(r.status, 201);
    await db.query("DELETE FROM brands WHERE id = $1", [(await r.json()).id]);
  });
});

describe("A-05 · satu nomor HP tidak bisa menahan banyak kode unik", () => {
  test("pesanan transfer menunggu ke-4 dengan HP sama ditolak", async () => {
    await db.query("UPDATE prices SET stock = NULL WHERE id = $1", [price.id]);
    const phone = `0812${String(Date.now()).slice(-8)}`;
    const codes = [];
    for (let i = 0; i < 4; i++) {
      const r = await fetch(`${BASE}/api/orders`, {
        method: "POST", headers: { "Content-Type": "application/json", "X-Real-IP": `a05-${RUN}-${i}` },
        body: JSON.stringify({ variant_id: price.variant_id, brand_id: price.brand_id, quantity: 1, buyer_name: "Uji A05",
          buyer_phone: phone, delivery_method: "pickup", payment_method: "transfer" }),
      });
      const j = await r.json();
      if (j.order?.order_number) refs.push(j.order.order_number);
      codes.push(r.status);
    }
    assert.deepEqual(codes.slice(0, 3), [201, 201, 201]);
    assert.equal(codes[3], 429, `pesanan ke-4: ${codes[3]}`);
  });
});

describe("A-06 · nomor HP tidak masuk URL", () => {
  test("checkout & halaman sukses tidak menaruh nomor HP di query string", () => {
    const checkout = readFileSync("app/checkout/page.tsx", "utf8");
    const sukses = readFileSync("app/checkout/sukses/page.tsx", "utf8");
    assert.ok(!/sukses\?[^`]*phone=/.test(checkout), "checkout masih mengirim phone di URL");
    assert.ok(!/pesanan\?[^`]*phone=/.test(sukses), "halaman sukses masih mengirim phone di URL");
  });
});

describe("A-02 · create-admin.mjs tercatat di log audit", () => {
  test("membuat akun lewat skrip menulis baris audit_log", () => {
    const email = `a02-cli-${RUN}@lokal.test`;
    emails.push(email);
    execFileSync(process.execPath, ["scripts/create-admin.mjs", email], {
      env: { ...process.env, ADMIN_PASSWORD: "Skrip-Admin-2026" }, stdio: "pipe",
    });
    return db.query("SELECT action FROM audit_log WHERE email = $1", [email]).then(({ rows }) => {
      assert.ok(rows.some((r) => r.action === "user.cli_admin"), `audit: ${JSON.stringify(rows)}`);
    });
  });
});

describe("Kode unik transfer: 3 digit HP, 100–999, unik per total harga", () => {
  const order = async (phone, ip, qty = 1) => {
    const r = await fetch(`${BASE}/api/orders`, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Real-IP": ip },
      body: JSON.stringify({ variant_id: price.variant_id, brand_id: price.brand_id, quantity: qty, buyer_name: "Uji Kode",
        buyer_phone: phone, delivery_method: "pickup", payment_method: "transfer" }),
    });
    const j = await r.json();
    if (j.order?.order_number) refs.push(j.order.order_number);
    assert.equal(r.status, 201, JSON.stringify(j));
    return j.order;
  };
  const tail = () => String(100 + Math.floor(Math.random() * 900));

  test("kode = 3 digit terakhir HP bila belum dipakai", async () => {
    await db.query("UPDATE prices SET stock = NULL WHERE id = $1", [price.id]);
    const t = tail();
    const o = await order(`08129999${t}`, `kode1-${RUN}`);
    assert.equal(o.kode_unik, Number(t));
  });

  test("HP sama + total sama → kode lain (tidak dobel)", async () => {
    const t = tail();
    const a = await order(`08128888${t}`, `kode2a-${RUN}`);
    const b = await order(`08127777${t}`, `kode2b-${RUN}`);
    assert.equal(a.kode_unik, Number(t));
    assert.notEqual(b.kode_unik, a.kode_unik);
    assert.ok(b.kode_unik >= 100 && b.kode_unik <= 999);
  });

  test("total berbeda boleh memakai kode yang sama", async () => {
    const t = tail();
    const a = await order(`08126666${t}`, `kode3a-${RUN}`, 1);
    const b = await order(`08125555${t}`, `kode3b-${RUN}`, 2);
    assert.equal(a.kode_unik, Number(t));
    assert.equal(b.kode_unik, Number(t));
  });

  test("ujung HP di bawah 100 (mis. …045) → kode acak 100–999", async () => {
    const o = await order(`081244440045`, `kode4-${RUN}`);
    assert.ok(o.kode_unik >= 100 && o.kode_unik <= 999, `kode ${o.kode_unik}`);
  });
});

describe("A-07 · kasir melihat nomor rekening penjual tersamar", () => {
  test("kasir: ******1234; admin: nomor utuh", async () => {
    const acct = `55667${String(Date.now()).slice(-5)}1234`;
    const r = await fetch(`${BASE}/api/buyback`, {
      method: "POST", headers: { "Content-Type": "application/json", "X-Real-IP": `a07-${RUN}` },
      body: JSON.stringify({ variant_id: price.variant_id, brand_id: price.brand_id, quantity: 1, seller_name: "Uji A07",
        seller_phone: "081234567890", handover_method: "store", seller_bank: "BSI", seller_account_number: acct, seller_account_holder: "Uji A07" }),
    });
    const { request } = await r.json();
    refs.push(request.request_number);

    const email = `a07-kasir-${RUN}@lokal.test`;
    emails.push(email);
    assert.equal((await admin.call("/api/admin/users", { method: "POST", body: { email, role: "kasir", password: "Kasir-Uji-2026" } })).status, 201);
    const kasir = client(`a07-kasir-${RUN}`);
    assert.equal(await kasir.login(email, "Kasir-Uji-2026"), 200);

    const kRow = (await (await kasir.call("/api/admin/buyback")).json()).find((x) => x.request_number === request.request_number);
    const aRow = (await (await admin.call("/api/admin/buyback")).json()).find((x) => x.request_number === request.request_number);
    assert.equal(aRow.seller_account_number, acct, "admin melihat nomor utuh");
    assert.notEqual(kRow.seller_account_number, acct, "kasir tidak boleh menerima nomor utuh");
    assert.match(kRow.seller_account_number, /^\*+1234$/);
  });
});

describe("A-02 · retensi log 2 tahun & laporan per pengguna", () => {
  test("log lebih dari 2 tahun terhapus otomatis (saat ada login), log baru tetap", async () => {
    const { rows: [old] } = await db.query(
      "INSERT INTO audit_log (at, action, email) VALUES (now() - interval '2 years 1 day', 'uji.lama', $1) RETURNING id", [`lama-${RUN}`]);
    const { rows: [fresh] } = await db.query(
      "INSERT INTO audit_log (at, action, email) VALUES (now() - interval '700 days', 'uji.baru', $1) RETURNING id", [`baru-${RUN}`]);
    assert.equal(await client(`a02-ret-${RUN}`).login(ADMIN.email, ADMIN.password), 200);
    const left = (await db.query("SELECT id FROM audit_log WHERE id = ANY($1)", [[old.id, fresh.id]])).rows.map((r) => r.id);
    assert.deepEqual(left, [fresh.id]);
    await db.query("DELETE FROM audit_log WHERE id = $1", [fresh.id]);
  });

  test("laporan memuat ringkasan transaksi toko per pengguna", async () => {
    await db.query("UPDATE prices SET stock = NULL WHERE id = $1", [price.id]);
    const r = await admin.call("/api/admin/store", {
      method: "POST", headers: { "Idempotency-Key": `a02-${RUN}-sale` },
      body: { kind: "sale", price_id: price.id, quantity: 1, name: "Uji A02", payment_method: "cash" },
    });
    const sale = await r.json();
    assert.equal(r.status, 201, JSON.stringify(sale));
    refs.push(sale.number);
    const rep = await (await admin.call("/api/admin/report")).json();
    assert.ok(Array.isArray(rep.by_user), "by_user harus ada");
    const me = rep.by_user.find((u) => u.email === ADMIN.email);
    assert.ok(me && me.penjualan >= 1 && me.tunai > 0, JSON.stringify(rep.by_user));
  });
});
