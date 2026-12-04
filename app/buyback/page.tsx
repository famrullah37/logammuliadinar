import type { Metadata } from "next";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import BuybackForm, { type BuybackOption } from "@/components/buyback/BuybackForm";
import { getCatalog, type CatalogEntry } from "@/lib/catalog";
import { effectiveSince, formatWib, PRICE_UPDATE_HOUR_WIB } from "@/lib/price-schedule";
import { BASE_URL, brandKeywords, BUYBACK_KEYWORDS, jsonLd, todayWib } from "@/lib/seo";

// Harga dirender di server setiap request (selalu terbaru, tanpa akses DB saat build).
export const dynamic = "force-dynamic";

async function loadCatalog(): Promise<CatalogEntry[]> {
  try {
    return await getCatalog();
  } catch (err) {
    console.error("buyback: gagal memuat katalog", err);
    return [];
  }
}

const isDinar = (e: CatalogEntry) => /dinar/i.test(e.product_name);

export async function generateMetadata(): Promise<Metadata> {
  const catalog = await loadCatalog();
  const brands = [...new Set(catalog.map((e) => e.brand_name))];
  const oneDinar = catalog.filter((e) => isDinar(e) && Math.abs(e.weight - 4.25) < 0.001).sort((a, b) => b.harga_buyback - a.harga_buyback)[0];
  const title = `Harga Buyback Dinar Hari Ini, ${todayWib()} — Jual Dinar & Emas Batangan`;
  const description =
    `Harga buyback dinar hari ini ${todayWib()}${oneDinar ? `: 1 Dinar ${oneDinar.brand_name} ${formatRupiah(oneDinar.harga_buyback)}` : ""}. ` +
    `Cek harga jual kembali dinar emas & emas batangan${brands.length ? ` (${brands.join(", ")})` : ""}, diperbarui setiap hari pukul 10.00 WIB, lalu ajukan buyback online.`;
  return {
    title,
    description,
    keywords: [...BUYBACK_KEYWORDS, ...brandKeywords(brands, ["buyback", "harga buyback dinar", "jual dinar"])],
    alternates: { canonical: "/buyback" },
    openGraph: { title, description, url: "/buyback" },
    twitter: { title, description },
  };
}

const formatRupiah = (v: number) => `Rp ${v.toLocaleString("id-ID")}`;

type Props = { searchParams: Promise<{ brand?: string; pecahan?: string }> };

export default async function BuybackPage({ searchParams }: Props) {
  const { brand, pecahan } = await searchParams;

  const catalog = await loadCatalog();
  const lastUpdate = catalog.reduce<string | null>((m, e) => (e.updated_at && (!m || e.updated_at > m) ? e.updated_at : m), null);
  const since = effectiveSince(lastUpdate);

  // FAQ: jawaban memakai harga hari ini (juga untuk data terstruktur FAQPage).
  const dinarPrices = catalog.filter(isDinar).sort((a, b) => a.weight - b.weight || a.brand_name.localeCompare(b.brand_name, "id-ID"));
  const priceList = dinarPrices.slice(0, 12).map((e) => `${e.type_name} ${e.brand_name} ${formatRupiah(e.harga_buyback)}`).join("; ");
  const faqs: [string, string][] = [
    [
      "Berapa harga buyback dinar hari ini?",
      priceList
        ? `Harga buyback dinar hari ini (${todayWib()}): ${priceList}. Daftar lengkap per brand ada di tabel di atas.`
        : "Harga buyback dinar hari ini ditampilkan di tabel di atas per brand dan pecahan.",
    ],
    [
      "Kapan harga buyback diperbarui?",
      `Harga buyback diperbarui setiap hari pukul ${PRICE_UPDATE_HOUR_WIB}.00 WIB. Bila tidak ada perubahan, harga sebelumnya tetap berlaku. Harga saat ini berlaku sejak ${formatWib(since)}.`,
    ],
    [
      "Bagaimana cara menjual (buyback) dinar emas?",
      "Isi formulir buyback di halaman ini (brand, pecahan, jumlah, kelengkapan), admin menghubungi Anda via WhatsApp, barang dicek di toko atau dikirim, lalu dana dibayarkan dan nota buyback diterbitkan.",
    ],
    [
      "Apakah harga buyback dikunci saat pengajuan?",
      "Ya. Harga buyback hari itu dicatat saat pengajuan. Nilai final ditetapkan setelah barang dicek (keaslian, kondisi, sertifikat, dan kemasan).",
    ],
    [
      "Bagaimana pembayaran buyback?",
      "Pembayaran tunai di toko atau transfer ke rekening Anda. Nomor rekening bisa diisi di formulir buyback.",
    ],
    [
      "Apakah bisa buyback emas batangan juga?",
      "Bisa. Selain dinar emas, kami menerima buyback emas batangan sesuai brand dan pecahan yang tercantum di tabel harga buyback.",
    ],
  ];
  const structured = [
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Beranda", item: BASE_URL },
        { "@type": "ListItem", position: 2, name: "Harga Buyback Dinar Hari Ini", item: `${BASE_URL}/buyback` },
      ],
    },
  ];

  // Satu tabel per produk (mis. Dinar Emas, Emas Batangan), masing-masing dengan brand-nya sendiri.
  const price = new Map(catalog.map((e) => [`${e.variant_id}:${e.brand_id}`, e]));
  const groups = [...new Set(catalog.map((e) => e.product_name))]
    .sort((a, b) => a.localeCompare(b, "id-ID"))
    .map((productName) => {
      const items = catalog.filter((e) => e.product_name === productName);
      return {
        productName,
        brands: [...new Map(items.map((e) => [e.brand_id, e])).values()].sort((a, b) =>
          a.brand_name.localeCompare(b.brand_name, "id-ID"),
        ),
        variants: [...new Map(items.map((e) => [e.variant_id, e])).values()].sort((a, b) => a.weight - b.weight),
      };
    });

  const options: BuybackOption[] = catalog.map((e) => ({
    brand_id: e.brand_id,
    brand_name: e.brand_name,
    variant_id: e.variant_id,
    variant_label: `${e.product_name} ${e.type_name}`,
    weight: e.weight,
    harga_buyback: e.harga_buyback,
  }));
  // Prefill dari link halaman produk: /buyback?brand=antam&pecahan=dinar-emas-1-dinar
  const pre = catalog.find((e) => e.brandSlug === brand && (!pecahan || e.variantSlug === pecahan));

  return (
    <div className="min-h-screen flex flex-col bg-brand-cream">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(structured)} />
      <Navbar solid />
      <main className="grow pt-28 pb-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-brand-gold">Buyback · {todayWib()}</p>
            <h1 className="mt-3 font-display text-3xl sm:text-4xl font-bold tracking-tight text-brand-ink">
              Harga buyback dinar hari ini
            </h1>
            <p className="mt-4 text-lg text-gray-600">
              Jual kembali dinar emas &amp; emas batangan Anda. Cek harga buyback dinar hari ini per brand dan pecahan,
              lalu ajukan secara online. Admin kami menghubungi Anda untuk pengecekan barang, dan nota buyback
              diterbitkan saat transaksi selesai.
            </p>
            <p className="mt-2 text-sm text-gray-500">
              Harga berlaku sejak {formatWib(since)} · diperbarui setiap hari pukul {PRICE_UPDATE_HOUR_WIB}.00 WIB.
            </p>
          </div>

          {/* ── Tabel harga buyback, satu per produk ─────────────── */}
          <section className="mt-10 space-y-8" aria-label="Harga buyback dinar hari ini per brand">
            {groups.length === 0 && (
              <p className="rounded-3xl bg-white p-8 text-center text-gray-600">Harga buyback belum tersedia.</p>
            )}
            {groups.map((g) => (
              <div key={g.productName}>
                <h2 className="mb-3 font-display text-xl font-bold text-brand-ink">Harga buyback {g.productName} hari ini</h2>
                <div className="overflow-hidden rounded-3xl border border-brand-olive/20 bg-white shadow-xl shadow-brand-deep/5">
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-sm">
                      <thead>
                        <tr className="bg-brand-deep text-white">
                          <th scope="col" className="sticky left-0 z-10 bg-brand-deep px-5 py-4 text-left font-semibold">Pecahan</th>
                          {g.brands.map((b) => (
                            <th key={b.brand_id} scope="col" className="border-l border-white/10 px-4 py-4 text-center font-semibold whitespace-nowrap">
                              {b.brand_name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-brand-olive/10">
                        {g.variants.map((v) => (
                          <tr key={v.variant_id} className="hover:bg-brand-cream/60">
                            <th scope="row" className="sticky left-0 z-10 bg-white px-5 py-4 text-left font-normal">
                              <p className="whitespace-nowrap font-semibold text-gray-900">{v.type_name}</p>
                              <p className="text-xs text-gray-500">{v.weight.toLocaleString("id-ID", { maximumFractionDigits: 4 })} gram</p>
                            </th>
                            {g.brands.map((b) => {
                              const e = price.get(`${v.variant_id}:${b.brand_id}`);
                              return (
                                <td key={b.brand_id} className="border-l border-brand-olive/10 px-4 py-4 text-center tabular-nums whitespace-nowrap">
                                  {e ? (
                                    <Link
                                      href={`/buyback?brand=${e.brandSlug}&pecahan=${e.variantSlug}#ajukan`}
                                      scroll={false}
                                      className="font-semibold text-brand-deep underline decoration-brand-deep/20 decoration-2 underline-offset-4 hover:decoration-brand-deep"
                                      title={`Ajukan buyback ${b.brand_name} ${v.product_name} ${v.type_name}`}
                                    >
                                      {formatRupiah(e.harga_buyback)}
                                    </Link>
                                  ) : (
                                    <span className="text-gray-300">—</span>
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            ))}
            <p className="text-xs text-gray-500">Klik harga untuk mengisi formulir di bawah secara otomatis.</p>
          </section>

          {/* ── Formulir ───────────────────────────────────────── */}
          <section id="ajukan" className="scroll-mt-28 mt-14 grid gap-10 lg:grid-cols-[1fr_1.3fr]">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-brand-ink">Ajukan buyback</h2>
              <ol className="mt-6 space-y-5 text-sm text-gray-600">
                {[
                  ["Isi formulir", "Pilih brand, pecahan, jumlah, dan kelengkapan barang."],
                  ["Dihubungi admin", "Kami konfirmasi via WhatsApp dan atur jadwal pengecekan."],
                  ["Barang dicek", "Datang ke toko atau kirim barang. Nilai final ditetapkan setelah pengecekan."],
                  ["Dibayar + nota", "Dana dibayarkan dan nota buyback diterbitkan otomatis."],
                ].map(([t, d], i) => (
                  <li key={t} className="flex gap-4">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-deep text-sm font-bold text-brand-gold-light">
                      {i + 1}
                    </span>
                    <span>
                      <span className="block font-semibold text-gray-900">{t}</span>
                      {d}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
            {/* key: reset form saat prefill dari link berubah */}
            <BuybackForm
              key={`${pre?.brand_id ?? ""}:${pre?.variant_id ?? ""}`}
              options={options}
              initialBrandId={pre?.brand_id}
              initialVariantId={pecahan ? pre?.variant_id : undefined}
            />
          </section>

          {/* ── Tanya jawab ────────────────────────────────────── */}
          <section className="mt-16 max-w-3xl" aria-labelledby="faq-buyback">
            <h2 id="faq-buyback" className="font-display text-2xl sm:text-3xl font-bold text-brand-ink">
              Tanya jawab buyback dinar
            </h2>
            <p className="mt-2 text-sm text-gray-600">
              Panduan lengkap:{" "}
              <Link href="/artikel/cara-jual-buyback-dinar-emas" className="font-semibold text-brand-deep underline underline-offset-4">
                cara jual (buyback) dinar emas
              </Link>
              .
            </p>
            <div className="mt-6 divide-y divide-brand-olive/15 rounded-3xl border border-brand-olive/20 bg-white">
              {faqs.map(([q, a]) => (
                <details key={q} className="group p-5">
                  <summary className="cursor-pointer list-none font-semibold text-gray-900 marker:hidden">
                    <h3 className="inline">{q}</h3>
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-gray-600">{a}</p>
                </details>
              ))}
            </div>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
