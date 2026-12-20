import { OG_SIZE, ogCard } from "@/lib/og";
import { todayWib } from "@/lib/seo";

export const alt = "Harga hari ini — Logam Mulia Dinar";
export const size = OG_SIZE;
export const contentType = "image/png";
export const dynamic = "force-dynamic";

const title = (slug: string) => slug.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

export default async function Image({ params }: { params: Promise<{ kategori: string }> }) {
  const { kategori } = await params;
  return ogCard({ eyebrow: `Harga · ${todayWib()}`, title: `Harga ${title(kategori)} Hari Ini`, lines: ["Harga beli & buyback per pecahan dan brand"] });
}
