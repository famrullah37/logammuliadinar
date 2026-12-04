import { getArticle } from "@/lib/articles";
import { OG_SIZE, ogCard } from "@/lib/og";

export const alt = "Artikel dinar emas — Logam Mulia Dinar";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const a = getArticle((await params).slug);
  return ogCard({ eyebrow: "Artikel", title: a ? a.short.charAt(0).toUpperCase() + a.short.slice(1) : "Panduan dinar emas" });
}
