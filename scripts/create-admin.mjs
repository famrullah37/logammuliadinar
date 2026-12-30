// Membuat atau mengganti password akun admin (mengganti password otomatis mencabut sesi lama).
// Akun yang sudah ada sekaligus dijadikan admin & diaktifkan lagi (jalur pemulihan bila terkunci).
// Pemakaian (disarankan — password diketik, tidak tersimpan di riwayat shell / daftar proses):
//   DATABASE_URL=postgresql://... node scripts/create-admin.mjs admin@contoh.com
//   docker compose exec app node scripts/create-admin.mjs admin@contoh.com
// Non-interaktif: ADMIN_PASSWORD="..." node scripts/create-admin.mjs admin@contoh.com
// (Masih didukung, tidak disarankan: password sebagai argumen ke-2.)
import { randomBytes, scryptSync } from "node:crypto";
import { createInterface } from "node:readline";
import pg from "pg";

/** Baca password dari terminal tanpa menampilkannya. */
function promptHidden(question) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); };
    rl.question(question, (answer) => { rl.output.write("\n"); rl.close(); resolve(answer); });
  });
}

const [email, argPassword] = process.argv.slice(2);
if (!email) {
  console.error("Pemakaian: node scripts/create-admin.mjs <email>   (password akan ditanyakan)");
  process.exit(1);
}
if (argPassword) console.warn("Peringatan: password sebagai argumen tersimpan di riwayat shell. Lebih aman tanpa argumen ini.");
let password = argPassword || process.env.ADMIN_PASSWORD;
if (!password) {
  if (!process.stdin.isTTY) {
    console.error("Tidak ada terminal: isi ADMIN_PASSWORD atau jalankan dengan `docker compose exec` (tanpa -T).");
    process.exit(1);
  }
  password = await promptHidden("Password baru: ");
  const again = await promptHidden("Ulangi password: ");
  if (password !== again) {
    console.error("Password tidak sama");
    process.exit(1);
  }
}
// A-08: sama dengan lib/password-policy.ts (salinan; skrip ini tidak bisa mengimpor TypeScript).
const COMMON = new Set([
  "12345678", "123456789", "1234567890", "87654321", "11111111", "00000000", "12341234", "11223344",
  "password", "password1", "password12", "password123", "passw0rd", "p@ssw0rd", "qwerty123", "qwertyuiop",
  "abcd1234", "abc12345", "iloveyou", "admin123", "admin1234", "admin12345", "administrator", "rahasia123",
  "bismillah", "bismillah123", "indonesia", "jakarta123", "logammulia", "logammuliadinar", "dinar123",
  "dinaremas", "emas1234", "kasir123", "kasir1234", "toko1234",
]);
const local = email.split("@")[0].toLowerCase();
if (password.length < 8 || password.length > 200) {
  console.error("Password 8–200 karakter");
  process.exit(1);
}
if (COMMON.has(password.toLowerCase()) || /^(.)\1+$/.test(password) || (local.length >= 4 && password.toLowerCase().includes(local))) {
  console.error("Password terlalu umum / memuat nama email. Gunakan kombinasi kata, angka, dan simbol.");
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL belum di-set");
  process.exit(1);
}

// Format & parameter harus sama dengan hashPassword() di lib/auth.ts (S-10).
const N = 32768, r = 8, p = 3;
const salt = randomBytes(16);
const hash = scryptSync(password, salt, 64, { N, r, p, maxmem: 256 * N * r + 1024 * 1024 });
const passwordHash = `scrypt$${N}$${r}$${p}$${salt.toString("hex")}$${hash.toString("hex")}`;

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const normalized = email.trim().toLowerCase();
  const { rows } = await client.query(
    `INSERT INTO admin_users (email, password_hash, role, active) VALUES ($1, $2, 'admin', true)
     ON CONFLICT (email) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = 'admin', active = true
     RETURNING id, (xmax = 0) AS created`,
    [normalized, passwordHash],
  );
  // A-02: akun admin dari skrip ikut tercatat di Log Aktivitas (tanpa password).
  await client.query(
    `INSERT INTO audit_log (user_id, email, action, target, ip, detail) VALUES ($1, $2, 'user.cli_admin', $3, 'cli', $4)`,
    [rows[0].id, normalized, String(rows[0].id), JSON.stringify({ created: rows[0].created, role: "admin" })],
  ).catch((err) => console.warn("Peringatan: gagal mencatat log audit:", err.message));
  console.log(`Admin ${email} siap dipakai.`);
} finally {
  await client.end();
}
