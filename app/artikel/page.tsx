import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { ARTICLES, formatArticleDate } from "@/lib/articles";
import { BASE_URL, jsonLd } from "@/lib/seo";

export const metadata: Metadata = {
  title: "Artikel Dinar Emas: Harga, Buyback, Pecahan, dan Zakat",
  description:
    "Panduan seputar dinar emas dan emas batangan: cara jual (buyback), harga 1 dinar hari ini, pecahan dinar, perbandingan dengan emas batangan, dan zakat emas.",
  alternates: { canonical: "/artikel" },
  openGraph: { url: "/artikel" },
};

export default function ArticlesPage() {
  const structured = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: ARTICLES.map((a, i) => ({
      "@type": "ListItem",
      position: i + 1,
      url: `${BASE_URL}/artikel/${a.slug}`,
      name: a.title,
    })),
  };

  return (
    <div className="min-h-screen flex flex-col bg-brand-cream">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(structured)} />
      <Navbar solid />
      <main className="grow pt-28 pb-20">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-brand-gold">Artikel</p>
          <h1 className="mt-3 font-display text-3xl sm:text-4xl font-bold tracking-tight text-brand-ink">
            Panduan dinar emas &amp; emas batangan
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-gray-600">
            Jawaban untuk pertanyaan yang sering muncul saat membeli, menabung, menjual kembali, dan menzakati emas.
            Contoh harga di setiap artikel selalu mengikuti harga hari ini.
          </p>

          <ul className="mt-10 grid gap-5 sm:grid-cols-2">
            {ARTICLES.map((a) => (
              <li key={a.slug}>
                <Link
                  href={`/artikel/${a.slug}`}
                  className="group flex h-full flex-col rounded-3xl border border-brand-olive/20 bg-white p-6 shadow-sm transition hover:border-brand-gold/50 hover:shadow-lg"
                >
                  <h2 className="font-display text-xl font-bold leading-snug text-brand-ink group-hover:text-brand-deep">{a.title}</h2>
                  <p className="mt-3 grow text-sm leading-relaxed text-gray-600">{a.description}</p>
                  <p className="mt-4 flex items-center justify-between text-xs text-gray-500">
                    <span>{formatArticleDate(a.updated)} · {a.minutes} menit baca</span>
                    <span className="flex items-center gap-1 font-semibold text-brand-deep">
                      Baca <ArrowRight size={14} aria-hidden="true" />
                    </span>
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </main>
      <Footer />
    </div>
  );
}
