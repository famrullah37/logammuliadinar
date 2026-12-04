import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { ARTICLE_CONTENT } from "@/components/articles";
import { ARTICLES, formatArticleDate, getArticle } from "@/lib/articles";
import { SITE } from "@/lib/site";
import { BASE_URL, jsonLd } from "@/lib/seo";

type Props = { params: Promise<{ slug: string }> };

// Contoh harga di artikel diambil dari database saat dibuka (tanpa akses DB saat build).
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const a = getArticle((await params).slug);
  if (!a) return { title: "Artikel tidak ditemukan", robots: { index: false } };
  return {
    title: a.title,
    description: a.description,
    keywords: a.keywords,
    alternates: { canonical: `/artikel/${a.slug}` },
    openGraph: {
      type: "article",
      title: a.title,
      description: a.description,
      url: `/artikel/${a.slug}`,
      publishedTime: a.published,
      modifiedTime: a.updated,
    },
    twitter: { title: a.title, description: a.description },
  };
}

export default async function ArticlePage({ params }: Props) {
  const { slug } = await params;
  const a = getArticle(slug);
  const Content = a ? ARTICLE_CONTENT[a.slug] : undefined;
  if (!a || !Content) notFound();

  const url = `${BASE_URL}/artikel/${a.slug}`;
  const structured = [
    {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: a.title,
      description: a.description,
      datePublished: a.published,
      dateModified: a.updated,
      inLanguage: "id-ID",
      mainEntityOfPage: url,
      image: `${url}/opengraph-image`,
      author: { "@type": "Organization", name: SITE.name, url: BASE_URL },
      publisher: { "@type": "Organization", name: SITE.name, logo: { "@type": "ImageObject", url: `${BASE_URL}/logolmd.png` } },
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Beranda", item: BASE_URL },
        { "@type": "ListItem", position: 2, name: "Artikel", item: `${BASE_URL}/artikel` },
        { "@type": "ListItem", position: 3, name: a.short, item: url },
      ],
    },
  ];
  const others = ARTICLES.filter((x) => x.slug !== a.slug);

  return (
    <div className="min-h-screen flex flex-col bg-brand-cream">
      <script type="application/ld+json" dangerouslySetInnerHTML={jsonLd(structured)} />
      <Navbar solid />
      <main className="grow pt-28 pb-20">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <nav aria-label="Breadcrumb" className="mb-6 flex flex-wrap items-center gap-1.5 text-sm text-gray-500">
            <Link href="/" className="hover:text-brand-deep">Beranda</Link>
            <ChevronRight size={14} aria-hidden="true" />
            <Link href="/artikel" className="hover:text-brand-deep">Artikel</Link>
            <ChevronRight size={14} aria-hidden="true" />
            <span className="text-gray-800" aria-current="page">{a.short}</span>
          </nav>

          <article className="rounded-3xl border border-brand-olive/20 bg-white p-6 shadow-sm sm:p-10">
            <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-brand-ink sm:text-4xl">{a.title}</h1>
            <p className="mt-3 text-sm text-gray-500">
              Diperbarui {formatArticleDate(a.updated)} · {a.minutes} menit baca · harga contoh mengikuti harga hari ini
            </p>
            <div className="article-body mt-8">
              <Content />
            </div>
          </article>

          <section className="mt-12" aria-labelledby="artikel-lain">
            <h2 id="artikel-lain" className="font-display text-2xl font-bold text-brand-ink">Artikel lainnya</h2>
            <ul className="mt-5 space-y-3">
              {others.map((o) => (
                <li key={o.slug}>
                  <Link href={`/artikel/${o.slug}`} className="block rounded-2xl border border-brand-olive/20 bg-white px-5 py-4 font-semibold text-brand-deep transition hover:border-brand-gold/50">
                    {o.title}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </main>
      <Footer />
    </div>
  );
}
