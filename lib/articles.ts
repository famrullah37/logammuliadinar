// Daftar artikel (metadata). Isi tiap artikel ada di components/articles/.
// Contoh harga di dalam artikel diambil langsung dari database (selalu harga hari ini).

export interface ArticleMeta {
  slug: string;
  title: string;
  /** Judul pendek untuk kartu & breadcrumb */
  short: string;
  description: string;
  keywords: string[];
  /** Tanggal terbit & diperbarui (YYYY-MM-DD) */
  published: string;
  updated: string;
  minutes: number;
}

export const ARTICLES: ArticleMeta[] = [
  {
    slug: "cara-jual-buyback-dinar-emas",
    title: "Cara Jual (Buyback) Dinar Emas: Syarat, Proses, dan Cara Menghitung Harganya",
    short: "Cara jual (buyback) dinar emas",
    description:
      "Panduan lengkap jual kembali (buyback) dinar emas: syarat barang, langkah pengajuan, cara harga buyback dihitung, pembayaran, dan contoh harga buyback hari ini.",
    keywords: ["cara jual dinar emas", "buyback dinar", "cara buyback dinar emas", "jual kembali dinar", "harga buyback dinar hari ini", "tempat jual dinar emas"],
    published: "2026-12-04",
    updated: "2026-12-04",
    minutes: 5,
  },
  {
    slug: "harga-1-dinar-emas-hari-ini",
    title: "Harga 1 Dinar Emas Hari Ini dan Cara Menghitungnya (4,25 Gram)",
    short: "Harga 1 dinar emas hari ini",
    description:
      "Berapa harga 1 dinar emas hari ini? Lihat harga beli dan buyback 1 dinar per brand, cara menghitung harga per gram, dan kenapa harga tiap brand berbeda.",
    keywords: ["harga 1 dinar hari ini", "harga 1 dinar emas", "1 dinar berapa gram", "1 dinar berapa rupiah", "harga dinar emas hari ini", "harga dinar per gram"],
    published: "2026-12-04",
    updated: "2026-12-04",
    minutes: 4,
  },
  {
    slug: "pecahan-dinar-emas-berat-dan-kegunaan",
    title: "Pecahan Dinar Emas: 1/8, 1/4, 1/2, 1, dan 2 Dinar — Berat dan Kegunaannya",
    short: "Pecahan dinar emas & beratnya",
    description:
      "Kenali pecahan dinar emas dan beratnya: 1/8 dinar (0,53 g), 1/4 dinar (1,06 g), 1/2 dinar (2,125 g), 1 dinar (4,25 g), 2 dinar (8,5 g), lengkap dengan harga hari ini.",
    keywords: ["pecahan dinar emas", "1/4 dinar berapa gram", "1/2 dinar berapa gram", "1/8 dinar", "berat dinar emas", "harga 1/4 dinar"],
    published: "2026-12-04",
    updated: "2026-12-04",
    minutes: 4,
  },
  {
    slug: "dinar-emas-vs-emas-batangan",
    title: "Dinar Emas vs Emas Batangan: Mana yang Cocok untuk Menabung?",
    short: "Dinar emas vs emas batangan",
    description:
      "Perbandingan dinar emas dan emas batangan untuk menabung: harga per gram, selisih harga beli dan buyback, kemudahan dijual, dan kegunaannya — dengan data harga hari ini.",
    keywords: ["dinar emas atau emas batangan", "dinar vs emas batangan", "menabung emas", "investasi emas syariah", "harga emas batangan hari ini"],
    published: "2026-12-04",
    updated: "2026-12-04",
    minutes: 5,
  },
  {
    slug: "zakat-emas-dan-dinar-nisab-85-gram",
    title: "Zakat Emas dan Dinar: Nisab 85 Gram dan Cara Menghitungnya",
    short: "Zakat emas & dinar",
    description:
      "Kapan emas dan dinar wajib dizakati? Penjelasan nisab 85 gram (20 dinar), haul satu tahun hijriah, kadar 2,5%, dan contoh perhitungan zakat dengan harga hari ini.",
    keywords: ["zakat emas", "nisab emas 85 gram", "zakat dinar", "cara menghitung zakat emas", "nisab zakat emas hari ini", "20 dinar berapa gram"],
    published: "2026-12-04",
    updated: "2026-12-04",
    minutes: 5,
  },
];

export const getArticle = (slug: string) => ARTICLES.find((a) => a.slug === slug) ?? null;

export const formatArticleDate = (iso: string) =>
  new Date(`${iso}T00:00:00+07:00`).toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "long", year: "numeric" });
