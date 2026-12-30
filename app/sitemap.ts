import type { MetadataRoute } from "next";
import { brandHref, categoryHref, getListedCatalog } from "@/lib/catalog";
import { BASE_URL } from "@/lib/seo";
import { ARTICLES } from "@/lib/articles";

// Dibuat saat request (bukan saat build) agar selalu mengikuti isi database
// dan build tidak membutuhkan koneksi DB.
export const dynamic = "force-dynamic";

// Artikel: daftar + tiap artikel (tanggal diperbarui dari metadata artikel).
const articleUrls = (): MetadataRoute.Sitemap => [
  { url: `${BASE_URL}/artikel`, changeFrequency: "weekly", priority: 0.6 },
  ...ARTICLES.map((a) => ({
    url: `${BASE_URL}/artikel/${a.slug}`,
    lastModified: new Date(`${a.updated}T00:00:00+07:00`),
    changeFrequency: "weekly" as const,
    priority: 0.7,
  })),
];

const absolute = (src: string) => (src.startsWith("/") ? `${BASE_URL}${src}` : src);

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  try {
    const catalog = await getListedCatalog();
    // lastmod = waktu harga terakhir diubah/dikonfirmasi (bukan "sekarang"), agar dipercaya Google.
    const latest = catalog.reduce<string | null>((m, e) => (!m || e.updated_at > m ? e.updated_at : m), null);
    const siteUpdated = latest ? new Date(latest) : undefined;
    return [
      { url: BASE_URL, lastModified: siteUpdated, changeFrequency: "daily", priority: 1 },
      { url: `${BASE_URL}/buyback`, lastModified: siteUpdated, changeFrequency: "daily", priority: 0.9 },
      ...articleUrls(),
      // Halaman kategori (mis. /harga/dinar) & brand (mis. /brand/antam)
      ...[...new Set(catalog.map((e) => e.product_name))].map((p) => ({
        url: `${BASE_URL}${categoryHref(p)}`,
        lastModified: siteUpdated,
        changeFrequency: "daily" as const,
        priority: 0.9,
      })),
      ...[...new Map(catalog.map((e) => [e.brandSlug, e])).keys()].map((slug) => ({
        url: `${BASE_URL}${brandHref(slug)}`,
        lastModified: siteUpdated,
        changeFrequency: "daily" as const,
        priority: 0.8,
      })),
      // Halaman detail per brand × pecahan
      ...catalog.map((e) => ({
        url: `${BASE_URL}${e.href}`,
        lastModified: new Date(e.updated_at),
        changeFrequency: "daily" as const,
        priority: 0.8,
        ...(e.image_url ? { images: [absolute(e.image_url)] } : {}),
      })),
    ];
  } catch (err) {
    console.error("sitemap: gagal memuat katalog", err);
    return [
      { url: BASE_URL, changeFrequency: "daily", priority: 1 },
      { url: `${BASE_URL}/buyback`, changeFrequency: "daily", priority: 0.9 },
      ...articleUrls(),
    ];
  }
}
