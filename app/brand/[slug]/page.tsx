import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import PriceMatrix from "@/components/seo/PriceMatrix";
import Faq, { faqJsonLd, type FaqItem } from "@/components/seo/Faq";
import { brandHref, categoryHref, getListedCatalog, type CatalogEntry } from "@/lib/catalog";
import { effectiveSince, formatWib, PRICE_UPDATE_HOUR_WIB } from "@/lib/price-schedule";
import { itemLabel } from "@/lib/product-names";
import { BASE_URL, jsonLd, todayWib } from "@/lib/seo";

// /brand/[slug] — semua produk satu brand (mis. "harga dinar DinarKR hari ini").
type Props = { params: Promise<{ slug: string }> };

export const dynamic = "force-dynamic";

const rupiah = (v: number) => `Rp ${Math.round(v).toLocaleString("id-ID")}`;

async function load(params: Props["params"]) {
  const { slug } = await params;
  let catalog: CatalogEntry[] = [];
  try {
    catalog = await getListedCatalog();
  } catch (err) {
    console.error("brand: gagal memuat katalog", err);
  }
  const entries = catalog.filter((e) => e.brandSlug === slug);
  if (entries.length === 0) return null;
  const brand = entries[0].brand_name;
  const lastUpdate = entries.reduce<string | null>((m, e) => (!m || e.updated_at > m ? e.updated_at : m), null);
  const products = [...new Set(entries.map((e) => e.product_name))].sort((a, b) => a.localeCompare(b, "id-ID"));
  const otherBrands = [...new Map(catalog.filter((e) => e.brandSlug !== slug).map((e) => [e.brand_id, e])).values()];
  return { brand, slug, entries, products, otherBrands, since: effectiveSince(lastUpdate) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = await load(params);
  if (!d) return { title: "Brand tidak ditemukan", robots: { index: false } };
  const cheapest = [...d.entries].sort((a, b) => a.harga_beli - b.harga_beli)[0];
  const title = `Harga ${d.brand} Hari Ini, ${todayWib()} — ${d.products.join(" & ")}`;
  const description =
    `Harga ${d.brand} hari ini ${todayWib()}: ${d.products.join(" dan ").toLowerCase()} mulai ${rupiah(cheapest.harga_beli)}. ` +
    `Harga beli & buyback per pecahan, diperbarui setiap hari pukul 10.00 WIB.`;
  const b = d.brand.toLowerCase();
  return {
    title,
    description,
    keywords: [
      `harga ${b} hari ini`, `harga ${b}`, `buyback ${b}`, `jual ${b}`,
      ...d.products.flatMap((p) => [`harga ${p.toLowerCase()} ${b}`, `harga ${p.toLowerCase()} ${b} hari ini`]),
    ],
    alternates: { canonical: brandHref(d.slug) },
    openGraph: { title, description, url: brandHref(d.slug) },
    twitter: { title, description },
  };
}

export default async function BrandPage({ params }: Props) {
  const d = await load(params);
  if (!d) notFound();
  const { brand, entries, products, otherBrands, since } = d;
  const url = `${BASE_URL}${brandHref(d.slug)}`;
  const cheapest = [...entries].sort((a, b) => a.harga_beli - b.harga_beli)[0];

  const faqs: FaqItem[] = [
    [
      `Berapa harga ${brand} hari ini?`,
      `Per ${todayWib()}, produk ${brand} mulai ${rupiah(cheapest.harga_beli)} (${itemLabel(cheapest.product_name, cheapest.type_name)}). Daftar lengkap per pecahan ada di tabel di atas.`,
    ],
    [
      `Apakah ${brand} bisa dijual kembali (buyback)?`,
      `Bisa. Harga buyback ${brand} tercantum di bawah harga beli pada tabel. Ajukan buyback online di halaman Buyback atau datang langsung ke toko.`,
    ],
    ["Kapan harga diperbarui?", `Setiap hari pukul ${PRICE_UPDATE_HOUR_WIB}.00 WIB. Harga saat ini berlaku sejak ${formatWib(since)}.`],
  ];

  const structured = [
    faqJsonLd(faqs),
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Beranda", item: BASE_URL },
        { "@type": "ListItem", position: 2, name: `Harga ${brand}`, item: url },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: `Harga ${brand} hari ini`,
      itemListElement: [...entries]
        .sort((a, b) => a.weight - b.weight)
        .map((e, i) => ({ "@type": "ListItem", position: i + 1, url: `${BASE_URL}${e.href}`, name: `${itemLabel(e.product_name, e.type_name)} ${brand}` })),
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-brand-cream">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(structured)} />
      <Navbar solid />
      <main className="grow pt-28 pb-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <nav aria-label="Breadcrumb" className="mb-6 flex flex-wrap items-center gap-1.5 text-sm text-gray-500">
            <Link href="/" className="hover:text-brand-deep">Beranda</Link>
            <ChevronRight size={14} aria-hidden="true" />
            <span className="text-gray-800" aria-current="page">Harga {brand}</span>
          </nav>

          <div className="max-w-3xl">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-brand-gold">Brand · {todayWib()}</p>
            <h1 className="mt-3 font-display text-3xl sm:text-4xl font-bold tracking-tight text-brand-ink">Harga {brand} hari ini</h1>
            <p className="mt-4 text-lg text-gray-600">
              Harga beli dan buyback {products.join(" dan ").toLowerCase()} {brand} hari ini, mulai{" "}
              <strong className="text-brand-ink">{rupiah(cheapest.harga_beli)}</strong>.
            </p>
            <p className="mt-2 text-sm text-gray-500">
              Harga berlaku sejak {formatWib(since)} · diperbarui setiap hari pukul {PRICE_UPDATE_HOUR_WIB}.00 WIB.
            </p>
          </div>

          {products.map((p) => (
            <section key={p} className="mt-10" aria-labelledby={`brand-${p}`}>
              <h2 id={`brand-${p}`} className="mb-3 font-display text-xl font-bold text-brand-ink">
                Harga {p.toLowerCase()} {brand} hari ini
              </h2>
              <PriceMatrix entries={entries.filter((e) => e.product_name === p)} caption={`Harga ${p} ${brand} hari ini`} />
              <p className="mt-2 text-sm">
                <Link href={categoryHref(p)} className="font-semibold text-brand-deep underline underline-offset-4">
                  Bandingkan harga {p.toLowerCase()} semua brand
                </Link>
              </p>
            </section>
          ))}

          {otherBrands.length > 0 && (
            <section className="mt-12" aria-label="Brand lain">
              <h2 className="font-display text-xl font-bold text-brand-ink">Brand lain</h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {otherBrands.map((b) => (
                  <li key={b.brand_id}>
                    <Link href={brandHref(b.brandSlug)} className="inline-block rounded-full border border-brand-olive/30 bg-white px-4 py-2 text-sm font-semibold text-brand-deep hover:border-brand-gold/50">
                      Harga {b.brand_name}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <Faq id="faq-brand" title={`Tanya jawab ${brand}`} items={faqs} />
        </div>
      </main>
      <Footer />
    </div>
  );
}
