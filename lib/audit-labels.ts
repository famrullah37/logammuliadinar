// Label & kelompok aksi log audit (dipakai halaman Log Aktivitas dan API-nya).

const TABLE_LABEL: Record<string, string> = {
  brands: "brand",
  products: "produk",
  product_variants: "varian",
  prices: "harga",
  bank_accounts: "rekening toko",
};
const VERB: Record<string, string> = { create: "Tambah", update: "Ubah", delete: "Hapus" };

const LABELS: Record<string, string> = {
  "login.success": "Login berhasil",
  "login.failed": "Login gagal",
  "login.disabled": "Login akun nonaktif",
  logout: "Keluar",
  "auth.password_changed": "Ganti password",
  "auth.password_change_failed": "Ganti password gagal",
  "auth.reauth_failed": "Konfirmasi password gagal",
  "user.create": "Tambah pengguna",
  "user.update": "Ubah pengguna",
  "user.cli_admin": "Admin dibuat/dipulihkan lewat skrip",
  "prices.confirm": "Harga tetap hari ini",
  "prices.daily_update": "Ubah harga harian",
  "cash.create": "Catat kas manual",
  "cash.delete": "Hapus kas manual",
  "stock.purchase": "Stok masuk dari pusat",
  "stock.purchase_batch": "Stok masuk dari pusat (faktur)",
  "stock.set": "Set stok (opname)",
  "stock.adjust": "Koreksi stok",
  "stock.untrack": "Berhenti melacak stok",
  "stock.visibility": "Atur tampil saat stok kosong",
  "stock.backorder_limit": "Atur batas inden",
  "zakat.payout": "Bayar zakat (ta'jil)",
  "zakat.haul": "Bayar zakat haul",
  "order.status": "Ubah status pesanan",
  "order.ongkir": "Isi ongkir",
  "order.auto_cancel": "Pesanan batal otomatis",
  "order.proof_uploaded": "Pembeli unggah bukti transfer",
  "buyback.status": "Ubah status buyback",
  "store.sale": "Penjualan toko",
  "store.buyback": "Buyback toko",
};

export function actionLabel(action: string): string {
  if (LABELS[action]) return LABELS[action];
  const [table, verb] = action.split(".");
  if (TABLE_LABEL[table] && VERB[verb]) return `${VERB[verb]} ${TABLE_LABEL[table]}`;
  return action;
}

/** Aksi yang perlu diperhatikan pemilik (uang, rekening, akun, data dihapus, percobaan gagal). */
export function isRiskyAction(action: string): boolean {
  return (
    action.startsWith("bank_accounts.") ||
    action.startsWith("user.") ||
    action.endsWith(".delete") ||
    ["login.failed", "login.disabled", "auth.password_change_failed", "auth.reauth_failed", "store.buyback",
      "stock.set", "stock.adjust", "stock.untrack"].includes(action)
  );
}

/** Filter kelompok di halaman log → daftar awalan aksi. */
export const ACTION_GROUPS: Record<string, { label: string; prefixes: string[] }> = {
  login: { label: "Login & akun", prefixes: ["login.", "logout", "auth.", "user."] },
  transaksi: { label: "Pesanan & transaksi", prefixes: ["order.", "buyback.", "store."] },
  harga: { label: "Produk & harga", prefixes: ["brands.", "products.", "product_variants.", "prices."] },
  rekening: { label: "Rekening toko", prefixes: ["bank_accounts."] },
  keuangan: { label: "Kas, stok & zakat", prefixes: ["cash.", "stock.", "zakat."] },
};
