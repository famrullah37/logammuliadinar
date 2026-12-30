// S-09, S-10, S-12, S-13, S-14, S-15, S-20 — test integrasi terhadap server & database LOKAL.
//   BASE_URL=http://localhost:3100 DATABASE_URL=postgresql://... node --test "tests/security/*.test.mjs"
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { ADMIN, BASE, cleanupRefs, client, newDb } from "./helpers.mjs";

const RUN = Date.now().toString(36);
let db, admin, price;
const refs = [];
const users = [];

before(async () => {
  db = await newDb();
  admin = client(`s0920-admin-${RUN}`);
  assert.equal(await admin.login(ADMIN.email, ADMIN.password), 200);
  price = (await db.query(
    `SELECT pr.id, pr.variant_id, pr.brand_id, pr.stock FROM prices pr WHERE pr.harga_beli > 0 ORDER BY pr.id LIMIT 1`,
  )).rows[0];
});

after(async () => {
  await cleanupRefs(db, refs);
  await db.query("DELETE FROM admin_users WHERE email = ANY($1)", [users]);
  await db.query("UPDATE prices SET stock = $2 WHERE id = $1", [price.id, price.stock]);
  await db.end();
});

const createUser = async (role, password) => {
  const email = `s0920-${role}-${randomUUID().slice(0, 8)}@lokal.test`;
  users.push(email);
  const r = await admin.call("/api/admin/users", { method: "POST", body: { email, role, password } });
  assert.equal(r.status, 201);
  return email;
};
const onlineOrder = async (ip, extra = {}) => {
  const r = await fetch(`${BASE}/api/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Real-IP": ip },
    body: JSON.stringify({
      variant_id: price.variant_id, brand_id: price.brand_id, quantity: 1, buyer_name: "Uji S", buyer_phone: "081233334444",
      delivery_method: "pickup", payment_method: "transfer", ...extra,
    }),
  });
  assert.equal(r.status, 201, await r.clone().text());
  const num = (await r.json()).order.order_number;
  refs.push(num);
  return (await db.query("SELECT id, order_number FROM orders WHERE order_number = $1", [num])).rows[0];
};

describe("S-09 · logout harus mencabut sesi di server", () => {
  test("cookie yang sudah di-logout tidak bisa dipakai lagi", async () => {
    const c = client(`s09-${RUN}`);
    assert.equal(await c.login(ADMIN.email, ADMIN.password), 200);
    const stolen = c.cookie;
    assert.equal((await c.call("/api/auth/me")).status, 200);
    assert.equal((await c.call("/api/auth/logout", { method: "POST" })).status, 200);
    const reuse = client(`s09b-${RUN}`);
    reuse.cookie = stolen; // cookie yang tersalin sebelum logout
    assert.equal((await reuse.call("/api/auth/me")).status, 401, "sesi yang sudah logout harus ditolak");
    assert.equal((await reuse.call("/api/admin/orders")).status, 401);
  });

  test("regresi: sesi lain milik pengguna yang sama tetap jalan setelah satu perangkat logout", async () => {
    const a = client(`s09c-${RUN}`), b = client(`s09d-${RUN}`);
    assert.equal(await a.login(ADMIN.email, ADMIN.password), 200);
    assert.equal(await b.login(ADMIN.email, ADMIN.password), 200);
    await a.call("/api/auth/logout", { method: "POST" });
    assert.equal((await b.call("/api/auth/me")).status, 200);
  });
});

describe("S-10 · parameter hash password", () => {
  const params = (hash) => {
    const p = hash.split("$");
    return p.length === 6 ? { N: Number(p[1]), r: Number(p[2]), p: Number(p[3]) } : { N: 16384, r: 8, p: 1 };
  };

  test("password baru di-hash dengan parameter scrypt yang lebih kuat (N ≥ 32768)", async () => {
    const email = await createUser("kasir", `kuat-${RUN}-12345`);
    const h = (await db.query("SELECT password_hash FROM admin_users WHERE email = $1", [email])).rows[0].password_hash;
    const { N, r, p } = params(h);
    assert.ok(N * r * p >= 32768 * 8 * 3, `parameter terlalu lemah: N=${N} r=${r} p=${p}`);
    assert.equal(await client(`s10-${RUN}`).login(email, `kuat-${RUN}-12345`), 200);
  });

  test("hash format lama tetap bisa login & otomatis diperbarui", async () => {
    const pw = `lama-${RUN}-12345`;
    const email = await createUser("kasir", "sementara-12345");
    const salt = randomBytes(16);
    const legacy = `scrypt$${salt.toString("hex")}$${scryptSync(pw, salt, 64).toString("hex")}`;
    await db.query("UPDATE admin_users SET password_hash = $2 WHERE email = $1", [email, legacy]);
    assert.equal(await client(`s10b-${RUN}`).login(email, pw), 200);
    const after = (await db.query("SELECT password_hash FROM admin_users WHERE email = $1", [email])).rows[0].password_hash;
    assert.notEqual(after, legacy, "hash lama seharusnya diperbarui saat login berhasil");
    assert.equal(after.split("$").length, 6);
    assert.equal(await client(`s10c-${RUN}`).login(email, pw), 200, "login tetap berhasil setelah diperbarui");
  });
});

describe("S-12 · pesanan transfer online hanya bisa diselesaikan admin", () => {
  let kasir;
  before(async () => {
    const email = await createUser("kasir", `kasir-${RUN}-12345`);
    kasir = client(`s12k-${RUN}`);
    assert.equal(await kasir.login(email, `kasir-${RUN}-12345`), 200);
  });

  test("kasir menandai Selesai pesanan transfer online → 403", async () => {
    const o = await onlineOrder(`s12a-${RUN}`);
    const r = await kasir.call(`/api/admin/orders/${o.id}`, { method: "PATCH", body: { status: "completed" } });
    assert.equal(r.status, 403);
    const s = (await db.query("SELECT status FROM orders WHERE id = $1", [o.id])).rows[0].status;
    assert.equal(s, "pending");
  });

  test("regresi: kasir tetap boleh konfirmasi transfer, dan menyelesaikan COD", async () => {
    const o = await onlineOrder(`s12b-${RUN}`);
    assert.equal((await kasir.call(`/api/admin/orders/${o.id}`, { method: "PATCH", body: { status: "confirmed" } })).status, 200);
    const cod = await onlineOrder(`s12c-${RUN}`, { payment_method: "cod" });
    assert.equal((await kasir.call(`/api/admin/orders/${cod.id}`, { method: "PATCH", body: { status: "completed" } })).status, 200);
  });

  test("regresi: admin boleh menyelesaikan pesanan transfer online", async () => {
    const o = await onlineOrder(`s12d-${RUN}`);
    assert.equal((await admin.call(`/api/admin/orders/${o.id}`, { method: "PATCH", body: { status: "completed" } })).status, 200);
  });
});

describe("S-13 · jumlah stok tidak dibuka ke publik", () => {
  test("/api/prices & halaman produk tidak memuat stok 57", async () => {
    await db.query("UPDATE prices SET stock = 57 WHERE id = $1", [price.id]);
    const items = await (await fetch(`${BASE}/api/prices`)).json();
    const it = items.find((x) => x.id === price.id);
    assert.equal(it.stock, null, `jumlah stok tidak boleh dikirim ke publik, dapat ${it.stock}`);
    const html = await (await fetch(BASE + it.href)).text();
    assert.ok(!/stock\\?"\s*:\s*57\b/.test(html), "halaman produk tidak boleh memuat stok persis");
  });

  test("sisa sedikit tidak terlihat; hanya stok kosong (0) yang ditandai", async () => {
    for (const [n, expected] of [[3, null], [1, null], [0, 0]]) {
      await db.query("UPDATE prices SET stock = $2 WHERE id = $1", [price.id, n]);
      const it = (await (await fetch(`${BASE}/api/prices`)).json()).find((x) => x.id === price.id);
      assert.equal(it.stock, expected, `stok ${n}`);
    }
    await db.query("UPDATE prices SET stock = $2 WHERE id = $1", [price.id, price.stock]);
  });

  test("dibatasi sesuai stok (batas 0): pesan penolakan tanpa angka stok", async () => {
    for (const [n, qty, re] of [[2, 3, /melebihi stok/], [0, 1, /sedang kosong/]]) {
      await db.query("UPDATE prices SET stock = $2, backorder_limit = 0 WHERE id = $1", [price.id, n]);
      const r = await fetch(`${BASE}/api/orders`, {
        method: "POST", headers: { "Content-Type": "application/json", "X-Real-IP": `s13-${n}-${RUN}` },
        body: JSON.stringify({ variant_id: price.variant_id, brand_id: price.brand_id, quantity: qty, buyer_name: "Uji S13",
          buyer_phone: "081234567890", delivery_method: "pickup", payment_method: "cod" }),
      });
      const j = await r.json();
      assert.equal(r.status, 409);
      assert.match(j.error, re);
      assert.ok(!/\d/.test(j.error), `pesan tidak boleh memuat angka stok: ${j.error}`);
    }
    await db.query("UPDATE prices SET stock = $2, backorder_limit = NULL WHERE id = $1", [price.id, price.stock]);
  });
});

describe("S-14 · nota publik tidak menampilkan alamat lengkap", () => {
  test("alamat jalan disembunyikan, kota tetap tampil", async () => {
    const o = await onlineOrder(`s14-${RUN}`, {
      delivery_method: "delivery", delivery_address: "Jl. Rahasia Nomor 77 RT 01", delivery_city: "Kota Uji", delivery_postal_code: "65111",
      payment_method: "cod",
    });
    assert.equal((await admin.call(`/api/admin/orders/${o.id}/ongkir`, { method: "PATCH", body: { ongkir: 0 } })).status, 200);
    assert.equal((await admin.call(`/api/admin/orders/${o.id}`, { method: "PATCH", body: { status: "completed" } })).status, 200);
    const token = (await db.query("SELECT receipt_token FROM orders WHERE id = $1", [o.id])).rows[0].receipt_token;
    const html = await (await fetch(`${BASE}/nota/${token}`)).text();
    assert.ok(!html.includes("Jl. Rahasia Nomor 77"), "alamat jalan tidak boleh tampil di nota publik");
    assert.ok(html.includes("Kota Uji"), "kota tetap tampil");
  });
});

describe("S-15 · transaksi toko tidak tercatat ganda saat dikirim ulang", () => {
  test("Idempotency-Key yang sama → satu transaksi, hasil sama", async () => {
    const key = randomUUID();
    const name = `Idem ${RUN}`;
    const send = () => admin.call("/api/admin/store", {
      method: "POST", headers: { "Idempotency-Key": key },
      body: { kind: "sale", price_id: price.id, quantity: 1, name, payment_method: "cash" },
    });
    const [r1, r2] = await Promise.all([send(), send()]);
    const j1 = await r1.json(), j2 = await r2.json();
    refs.push(j1.number, j2.number);
    assert.ok([200, 201].includes(r1.status) && [200, 201].includes(r2.status), `${r1.status} ${r2.status}`);
    assert.equal(j1.number, j2.number, "kiriman ulang harus mengembalikan transaksi yang sama");
    const n = (await db.query("SELECT count(*)::int n FROM orders WHERE buyer_name = $1", [name])).rows[0].n;
    assert.equal(n, 1, "hanya boleh ada satu transaksi");
  });

  test("regresi: tanpa kunci / kunci berbeda → transaksi baru", async () => {
    const name = `Idem2 ${RUN}`;
    for (const k of [randomUUID(), randomUUID()]) {
      const r = await admin.call("/api/admin/store", { method: "POST", headers: { "Idempotency-Key": k }, body: { kind: "sale", price_id: price.id, quantity: 1, name, payment_method: "cash" } });
      assert.equal(r.status, 201);
      refs.push((await r.json()).number);
    }
    assert.equal((await db.query("SELECT count(*)::int n FROM orders WHERE buyer_name = $1", [name])).rows[0].n, 2);
  });
});

describe("S-20 · penguncian per email paling lama 15 menit", () => {
  test("setelah 20 percobaan salah, Retry-After ≤ 900 detik", async () => {
    const email = `s20-${RUN}@contoh.invalid`;
    let last;
    for (let i = 0; i < 21; i++) {
      last = await fetch(`${BASE}/api/auth/login`, {
        method: "POST", headers: { "Content-Type": "application/json", "X-Real-IP": `s20-${RUN}-${i}` },
        body: JSON.stringify({ email, password: "salah-salah" }),
      });
    }
    assert.equal(last.status, 429);
    const retry = Number(last.headers.get("retry-after"));
    assert.ok(retry > 0 && retry <= 900, `Retry-After ${retry} detik — seharusnya ≤ 900`);
  });
});
