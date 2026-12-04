import { getBrandProductPageData } from "@/lib/catalog";
import { OG_SIZE, ogCard } from "@/lib/og";

export const alt = "Detail produk dinar / emas batangan — Logam Mulia Dinar";
export const size = OG_SIZE;
export const contentType = "image/png";
export const dynamic = "force-dynamic";

const rupiah = (v: number) => `Rp ${v.toLocaleString("id-ID")}`;

export default async function Image({ params }: { params: Promise<{ slug: string; variant: string }> }) {
  const { slug, variant } = await params;
  const data = await getBrandProductPageData(slug, variant).catch(() => null);
  if (!data) return ogCard({ eyebrow: "Produk", title: "Dinar & Emas Batangan" });
  const e = data.entry;
  return ogCard({
    eyebrow: `${e.brand_name} · ${e.weight.toLocaleString("id-ID", { maximumFractionDigits: 4 })} gram`,
    title: `${e.product_name} ${e.type_name}`,
    lines: [`Harga beli ${rupiah(e.harga_beli)}`, `Buyback ${rupiah(e.harga_buyback)}`],
  });
}
