import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Header from "@/components/Header";
import ProductTable from "@/components/ProductTable";
import WhySection from "@/components/WhySection";
import Footer from "@/components/Footer";
import HowToBuy from "@/components/HowToBuy";
import CtaSection from "@/components/CtaSection";
import { SITE } from "@/lib/site";
import { getLandingPrices } from "@/lib/landing";
import { brandHref, categoryHref, getListedCatalog, type CatalogEntry } from "@/lib/catalog";
import { itemLabel } from "@/lib/product-names";
import Faq, { faqJsonLd, type FaqItem } from "@/components/seo/Faq";
import { BASE_URL, brandKeywords, CORE_KEYWORDS, jsonLd, todayWib } from "@/lib/seo";
import type { LandingPriceItem } from "@/lib/types";

// Harga dirender di server setiap request: selalu terbaru dan langsung terbaca mesin pencari.
export const dynamic = "force-dynamic";

async function loadPrices(): Promise<LandingPriceItem[] | null> {
  try {
    return await getLandingPrices();
  } catch (err) {
    console.error("beranda: gagal memuat harga", err);
    return null; // tabel memuat ulang dari /api/prices di browser
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const items = (await loadPrices()) ?? [];
  const brands = [...new Set(items.map((i) => i.brands?.name).filter((b): b is string => !!b))];
  const title = `Harga Dinar & Emas Batangan Hari Ini, ${todayWib()} — Beli & Buyback`;
  const description =
    `Harga dinar emas & emas batangan hari ini${brands.length ? ` (${brands.join(", ")})` : ""}: harga beli dan harga buyback ` +
    "terbaru, diperbarui setiap hari pukul 10.00 WIB. Beli dinar emas online atau jual kembali (buyback) dengan mudah.";
  return {
    title,
    description,
    keywords: [...CORE_KEYWORDS, ...brandKeywords(brands)],
    alternates: { canonical: "/" },
    openGraph: { title, description, url: "/" },
    twitter: { title, description },
  };
}

async function loadCatalog(): Promise<CatalogEntry[]> {
  try {
    return await getListedCatalog();
  } catch {
    return [];
  }
}

const rupiah = (v: number) => `Rp ${Math.round(v).toLocaleString("id-ID")}`;

export default async function Home() {
  const [items, catalog] = await Promise.all([loadPrices(), loadCatalog()]);
  const categories = [...new Set(catalog.map((e) => e.product_name))].sort((a, b) => a.localeCompare(b, "id-ID"));
  const brands = [...new Map(catalog.map((e) => [e.brandSlug, e])).values()];
  const cheapestOf = (p: string) => catalog.filter((e) => e.product_name === p).sort((a, b) => a.harga_beli - b.harga_beli)[0];

  const faqs: FaqItem[] = [
    ...categories.map((p): FaqItem => {
      const c = cheapestOf(p);
      return [
        `Berapa harga ${p.toLowerCase()} hari ini?`,
        `Per ${todayWib()}, harga ${p.toLowerCase()} mulai ${rupiah(c.harga_beli)} (${itemLabel(c.product_name, c.type_name)} ${c.brand_name}). Lihat tabel harga di atas atau halaman harga ${p.toLowerCase()} untuk daftar lengkap.`,
      ];
    }),
    ["Kapan harga diperbarui?", "Harga beli dan buyback diperbarui setiap hari pukul 10.00 WIB. Bila tidak ada perubahan, harga sebelumnya tetap berlaku."],
    ["Bagaimana cara membeli?", "Pilih produk dan brand di tabel harga, isi data pemesanan, lalu bayar dengan transfer bank atau COD. Anda juga bisa membeli langsung di toko."],
    ["Bisakah menjual kembali (buyback)?", "Bisa. Cek harga buyback hari ini di halaman Buyback, ajukan secara online, lalu barang dicek dan dana dibayarkan tunai atau transfer dengan nota resmi."],
    ["1 dinar berapa gram?", "1 dinar = 4,25 gram emas. Pecahannya: 1/2 dinar 2,125 gram, 1/4 dinar 1,0625 gram, 1/8 dinar 0,53125 gram."],
  ];

  // Data terstruktur: situs + toko (kontak, jam update harga).
  const structured = [
    faqJsonLd(faqs),
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE.name,
      url: BASE_URL,
      inLanguage: "id-ID",
    },
    {
      "@context": "https://schema.org",
      "@type": "Store",
      name: SITE.name,
      url: BASE_URL,
      logo: `${BASE_URL}/logolmd.png`,
      image: `${BASE_URL}/logolmd.png`,
      email: SITE.email,
      telephone: SITE.whatsappDisplay.replace(/[\s-]/g, ""),
      description: "Toko dinar emas dan emas batangan: harga beli & buyback hari ini, beli online, jual kembali (buyback).",
      currenciesAccepted: "IDR",
      areaServed: "ID",
      contactPoint: {
        "@type": "ContactPoint",
        contactType: "customer service",
        telephone: SITE.whatsappDisplay.replace(/[\s-]/g, ""),
        availableLanguage: ["Indonesian"],
      },
    },
  ];

  return (
    <div className="min-h-screen flex flex-col">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(structured)} />
      <Navbar />
      <Header />

      <main className="grow">
        <section id="produk" className="scroll-mt-20 bg-white py-20 sm:py-28">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="mb-12 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
              <div className="max-w-2xl">
                <p className="text-sm font-semibold uppercase tracking-[0.2em] text-brand-gold">Harga Hari Ini</p>
                <h2 className="mt-3 font-display text-3xl sm:text-4xl font-bold text-brand-ink tracking-tight">
                  Harga dinar &amp; emas batangan hari ini
                </h2>
                <p className="mt-4 text-lg text-gray-600">
                  Harga beli dan harga buyback dinar emas serta emas batangan per {todayWib()}. Pilih kategori dan brand,
                  lalu klik harga untuk melihat detail dan membeli. Ingin menjual?{" "}
                  <Link href="/buyback" className="font-semibold text-brand-deep underline underline-offset-4">
                    Cek harga buyback dinar hari ini
                  </Link>
                  .
                </p>
              </div>
            </div>
            <ProductTable initialItems={items} />
            {(categories.length > 0 || brands.length > 0) && (
              <nav aria-label="Harga per kategori dan brand" className="mt-8 flex flex-wrap gap-2">
                {categories.map((p) => (
                  <Link key={p} href={categoryHref(p)}
                    className="rounded-full border border-brand-olive/30 bg-white px-4 py-2 text-sm font-semibold text-brand-deep hover:border-brand-gold/50">
                    Harga {p.toLowerCase()} hari ini
                  </Link>
                ))}
                {brands.map((b) => (
                  <Link key={b.brandSlug} href={brandHref(b.brandSlug)}
                    className="rounded-full border border-brand-olive/30 bg-white px-4 py-2 text-sm font-semibold text-brand-deep hover:border-brand-gold/50">
                    Harga {b.brand_name}
                  </Link>
                ))}
                <Link href="/buyback"
                  className="rounded-full border border-brand-olive/30 bg-white px-4 py-2 text-sm font-semibold text-brand-deep hover:border-brand-gold/50">
                  Harga buyback hari ini
                </Link>
              </nav>
            )}
          </div>
        </section>

        <HowToBuy />
        <WhySection />
        <div className="bg-brand-cream pb-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 [&>section]:mt-0 [&>section]:pt-16">
            <Faq id="faq-beranda" title="Tanya jawab harga dinar & emas batangan" items={faqs} />
          </div>
        </div>
        <CtaSection />
      </main>

      <Footer />
    </div>
  );
}
