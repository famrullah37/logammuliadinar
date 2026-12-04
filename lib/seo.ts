// Kata kunci & teks SEO bersama. Kata kunci utama diambil dari Google Search Console
// ("buyback dinar hari ini") dan produk yang dijual (dinar emas & emas batangan).

export const BASE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://logammuliadinar.com";

export const CORE_KEYWORDS = [
  "harga dinar hari ini",
  "harga dinar emas hari ini",
  "buyback dinar hari ini",
  "harga buyback dinar hari ini",
  "harga buyback dinar emas",
  "jual dinar emas",
  "beli dinar emas",
  "harga 1 dinar hari ini",
  "harga 1/2 dinar",
  "harga 1/4 dinar",
  "harga 1/8 dinar",
  "dinar emas 4,25 gram",
  "harga emas batangan hari ini",
  "buyback emas batangan",
  "jual emas batangan",
  "investasi emas syariah",
  "toko dinar emas online",
  "logam mulia",
];

export const BUYBACK_KEYWORDS = [
  "buyback dinar hari ini",
  "harga buyback dinar hari ini",
  "harga buyback dinar",
  "harga buyback dinar emas",
  "jual kembali dinar emas",
  "jual dinar emas",
  "buyback emas batangan hari ini",
  "harga buyback emas batangan",
  "jual emas batangan",
  "tempat jual dinar emas",
];

/** Kata kunci per brand, mis. "harga dinar Antam", "buyback DinarKR". */
export const brandKeywords = (brands: string[], prefixes = ["harga dinar", "buyback dinar", "jual dinar"]) =>
  brands.flatMap((b) => prefixes.map((p) => `${p} ${b}`));

/** Tanggal hari ini (WIB) untuk judul, mis. "4 Desember 2026". */
export const todayWib = (d = new Date()) =>
  d.toLocaleDateString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "long", year: "numeric" });

/** JSON-LD aman disisipkan di <script>. */
export const jsonLd = (data: unknown) => ({ __html: JSON.stringify(data).replace(/</g, "\\u003c") });
