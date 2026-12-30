import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import PriceMatrix from "@/components/seo/PriceMatrix";
import Faq, { faqJsonLd, type FaqItem } from "@/components/seo/Faq";
import { brandHref, categoryHref, getListedCatalog, slugify, type CatalogEntry } from "@/lib/catalog";
import { effectiveSince, formatWib, PRICE_UPDATE_HOUR_WIB } from "@/lib/price-schedule";
import { itemLabel } from "@/lib/product-names";
import { ARTICLES } from "@/lib/articles";
import { BASE_URL, jsonLd, todayWib } from "@/lib/seo";

// /harga/[kategori] — harga satu kategori (mis. Dinar, Emas Batangan) semua brand, hari ini.
type Props = { params: Promise<{ kategori: string }> };

export const dynamic = "force-dynamic";

const rupiah = (v: number) => `Rp ${Math.round(v).toLocaleString("id-ID")}`;
const isDinar = (name: string) => /dinar/i.test(name);

async function load(params: Props["params"]) {
  const { kategori } = await params;
  let catalog: CatalogEntry[] = [];
  try {
    catalog = await getListedCatalog();
  } catch (err) {
    console.error("harga kategori: gagal memuat katalog", err);
  }
  const entries = catalog.filter((e) => slugify(e.product_name) === kategori);
  if (entries.length === 0) return null;
  const product = entries[0].product_name;
  const lastUpdate = entries.reduce<string | null>((m, e) => (!m || e.updated_at > m ? e.updated_at : m), null);
  const cheapest = [...entries].sort((a, b) => a.harga_beli - b.harga_beli)[0];
  const others = [...new Set(catalog.map((e) => e.product_name))].filter((p) => p !== product);
  return { product, entries, catalog, since: effectiveSince(lastUpdate), cheapest, others };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const d = await load(params);
  if (!d) return { title: "Kategori tidak ditemukan", robots: { index: false } };
  const brands = [...new Set(d.entries.map((e) => e.brand_name))];
  const title = `Harga ${d.product} Hari Ini, ${todayWib()} — Harga Beli & Buyback`;
  const description =
    `Harga ${d.product.toLowerCase()} hari ini ${todayWib()}: mulai ${rupiah(d.cheapest.harga_beli)} ` +
    `(${itemLabel(d.cheapest.product_name, d.cheapest.type_name)}). Harga beli & buyback ${brands.join(", ")} per pecahan, update setiap hari 10.00 WIB.`;
  const p = d.product.toLowerCase();
  return {
    title,
    description,
    keywords: [
      `harga ${p} hari ini`, `harga ${p}`, `harga buyback ${p}`, `jual ${p}`, `beli ${p}`,
      ...brands.map((b) => `harga ${p} ${b}`),
      ...d.entries.slice(0, 8).map((e) => `harga ${itemLabel(e.product_name, e.type_name)}`.toLowerCase()),
    ],
    alternates: { canonical: categoryHref(d.product) },
    openGraph: { title, description, url: categoryHref(d.product) },
    twitter: { title, description },
  };
}

export default async function CategoryPage({ params }: Props) {
  const d = await load(params);
  if (!d) notFound();
  const { product, entries, since, cheapest } = d;
  const brands = [...new Map(entries.map((e) => [e.brand_id, e])).values()];
  const byWeight = [...entries].sort((a, b) => a.weight - b.weight);
  const smallest = byWeight[0];
  const perGram = [...entries].sort((a, b) => a.harga_beli / a.weight - b.harga_beli / b.weight)[0];
  const url = `${BASE_URL}${categoryHref(product)}`;

  const faqs: FaqItem[] = [
    [
      `Berapa harga ${product.toLowerCase()} hari ini?`,
      `Per ${todayWib()}, harga ${product.toLowerCase()} mulai ${rupiah(cheapest.harga_beli)} untuk ${itemLabel(cheapest.product_name, cheapest.type_name)} ${cheapest.brand_name}. ` +
        `Daftar lengkap per pecahan dan brand ada di tabel di atas.`,
    ],
    [
      `Pecahan ${product.toLowerCase()} terkecil berapa?`,
      `Pecahan terkecil yang tersedia: ${itemLabel(smallest.product_name, smallest.type_name)} (${smallest.weight.toLocaleString("id-ID", { maximumFractionDigits: 5 })} gram) seharga ${rupiah(smallest.harga_beli)}.`,
    ],
    [
      `Berapa harga ${product.toLowerCase()} per gram?`,
      `Harga per gram termurah hari ini ${rupiah(perGram.harga_beli / perGram.weight)} (${itemLabel(perGram.product_name, perGram.type_name)} ${perGram.brand_name}). Pecahan besar umumnya lebih efisien per gram.`,
    ],
    [
      `Berapa harga buyback ${product.toLowerCase()} hari ini?`,
      `Harga buyback tercantum di bawah harga beli pada setiap sel tabel. Untuk menjual kembali, ajukan di halaman Buyback; harga dikunci saat pengajuan.`,
    ],
    [
      "Kapan harga diperbarui?",
      `Setiap hari pukul ${PRICE_UPDATE_HOUR_WIB}.00 WIB. Harga saat ini berlaku sejak ${formatWib(since)}.`,
    ],
  ];
  if (isDinar(product)) {
    faqs.splice(2, 0, ["1 dinar berapa gram?", "1 dinar = 4,25 gram emas. 1/2 dinar = 2,125 gram, 1/4 dinar = 1,0625 gram, 1/8 dinar = 0,53125 gram."]);
  }

  const structured = [
    faqJsonLd(faqs),
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Beranda", item: BASE_URL },
        { "@type": "ListItem", position: 2, name: `Harga ${product}`, item: url },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      name: `Harga ${product} hari ini`,
      itemListElement: byWeight.map((e, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: `${BASE_URL}${e.href}`,
        name: `${itemLabel(e.product_name, e.type_name)} ${e.brand_name}`,
      })),
    },
  ];

  const relatedSlugs = isDinar(product)
    ? ["harga-1-dinar-emas-hari-ini", "pecahan-dinar-emas-berat-dan-kegunaan", "cara-jual-buyback-dinar-emas", "zakat-emas-dan-dinar-nisab-85-gram"]
    : ["dinar-emas-vs-emas-batangan", "cara-jual-buyback-dinar-emas", "zakat-emas-dan-dinar-nisab-85-gram"];
  const related = ARTICLES.filter((a) => relatedSlugs.includes(a.slug));

  return (
    <div className="min-h-screen flex flex-col bg-brand-cream">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(structured)} />
      <Navbar solid />
      <main className="grow pt-28 pb-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <nav aria-label="Breadcrumb" className="mb-6 flex flex-wrap items-center gap-1.5 text-sm text-gray-500">
            <Link href="/" className="hover:text-brand-deep">Beranda</Link>
            <ChevronRight size={14} aria-hidden="true" />
            <span className="text-gray-800" aria-current="page">Harga {product}</span>
          </nav>

          <div className="max-w-3xl">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-brand-gold">Harga · {todayWib()}</p>
            <h1 className="mt-3 font-display text-3xl sm:text-4xl font-bold tracking-tight text-brand-ink">
              Harga {product.toLowerCase()} hari ini
            </h1>
            <p className="mt-4 text-lg text-gray-600">
              Harga beli dan harga buyback {product.toLowerCase()} hari ini dari {brands.map((b) => b.brand_name).join(", ")}, per
              pecahan. Mulai <strong className="text-brand-ink">{rupiah(cheapest.harga_beli)}</strong>. Klik harga untuk melihat
              detail dan membeli.
            </p>
            <p className="mt-2 text-sm text-gray-500">
              Harga berlaku sejak {formatWib(since)} · diperbarui setiap hari pukul {PRICE_UPDATE_HOUR_WIB}.00 WIB.
            </p>
          </div>

          <section className="mt-10" aria-label={`Tabel harga ${product} hari ini`}>
            <PriceMatrix entries={entries} caption={`Harga ${product} hari ini per pecahan dan brand`} />
            <p className="mt-3 text-xs text-gray-500">Angka atas: harga beli (jual ke pembeli). Angka bawah: harga buyback.</p>
          </section>

          <section className="mt-12 grid gap-4 sm:grid-cols-2" aria-label="Halaman terkait">
            <div className="rounded-3xl border border-brand-olive/20 bg-white p-6">
              <h2 className="font-display text-xl font-bold text-brand-ink">Harga per brand</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {brands.map((b) => (
                  <li key={b.brand_id}>
                    <Link href={brandHref(b.brandSlug)} className="font-semibold text-brand-deep underline underline-offset-4">
                      Harga {b.brand_name} hari ini
                    </Link>
                  </li>
                ))}
                {d.others.map((o) => (
                  <li key={o}>
                    <Link href={categoryHref(o)} className="font-semibold text-brand-deep underline underline-offset-4">
                      Harga {o.toLowerCase()} hari ini
                    </Link>
                  </li>
                ))}
                <li>
                  <Link href="/buyback" className="font-semibold text-brand-deep underline underline-offset-4">Harga buyback hari ini</Link>
                </li>
              </ul>
            </div>
            <div className="rounded-3xl border border-brand-olive/20 bg-white p-6">
              <h2 className="font-display text-xl font-bold text-brand-ink">Panduan</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {related.map((a) => (
                  <li key={a.slug}>
                    <Link href={`/artikel/${a.slug}`} className="font-semibold text-brand-deep underline underline-offset-4">{a.title}</Link>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <Faq id="faq-kategori" title={`Tanya jawab harga ${product.toLowerCase()}`} items={faqs} />
        </div>
      </main>
      <Footer />
    </div>
  );
}
