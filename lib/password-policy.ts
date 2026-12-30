// A-08: aturan password akun panel (dipakai tambah pengguna, reset, dan ganti password sendiri).
// scripts/create-admin.mjs memakai daftar yang sama (salinan) karena tidak bisa mengimpor TypeScript.

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 200;

/** Password yang paling sering dicoba penebak (umum + terkait nama toko). Dibandingkan tanpa huruf besar/kecil. */
export const COMMON_PASSWORDS = new Set([
  "12345678", "123456789", "1234567890", "87654321", "11111111", "00000000", "12341234", "11223344",
  "password", "password1", "password12", "password123", "passw0rd", "p@ssw0rd", "qwerty123", "qwertyuiop",
  "abcd1234", "abc12345", "iloveyou", "admin123", "admin1234", "admin12345", "administrator", "rahasia123",
  "bismillah", "bismillah123", "indonesia", "jakarta123", "logammulia", "logammuliadinar", "dinar123",
  "dinaremas", "emas1234", "kasir123", "kasir1234", "toko1234",
]);

/** Pesan error bila password tidak memenuhi aturan, atau null bila boleh dipakai. */
export function passwordProblem(pw: string, email?: string | null): string | null {
  if (pw.length < PASSWORD_MIN) return `Password minimal ${PASSWORD_MIN} karakter`;
  if (pw.length > PASSWORD_MAX) return "Password terlalu panjang";
  const lower = pw.toLowerCase();
  if (COMMON_PASSWORDS.has(lower) || /^(.)\1+$/.test(pw)) return "Password terlalu umum / mudah ditebak. Gunakan kombinasi kata, angka, dan simbol.";
  const local = email?.split("@")[0]?.toLowerCase();
  if (local && local.length >= 4 && lower.includes(local)) return "Password tidak boleh memuat nama email";
  return null;
}
