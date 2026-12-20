import { getCatalog } from "@/lib/catalog";
import { OG_SIZE, ogCard } from "@/lib/og";
import { todayWib } from "@/lib/seo";

export const alt = "Harga brand hari ini — Logam Mulia Dinar";
export const size = OG_SIZE;
export const contentType = "image/png";
export const dynamic = "force-dynamic";

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const brand = (await getCatalog().catch(() => [])).find((e) => e.brandSlug === slug)?.brand_name ?? "Dinar & Emas";
  return ogCard({ eyebrow: `Brand · ${todayWib()}`, title: `Harga ${brand} Hari Ini`, lines: ["Dinar emas & emas batangan, harga beli & buyback"] });
}
