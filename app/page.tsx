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

export default async function Home() {
  const items = await loadPrices();

  // Data terstruktur: situs + toko (kontak, jam update harga).
  const structured = [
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
          </div>
        </section>

        <HowToBuy />
        <WhySection />
        <CtaSection />
      </main>

      <Footer />
    </div>
  );
}
