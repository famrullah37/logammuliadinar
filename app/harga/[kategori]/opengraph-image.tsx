import { getCatalog, slugify } from "@/lib/catalog";
import { OG_SIZE, ogCard } from "@/lib/og";
import { todayWib } from "@/lib/seo";

export const alt = "Harga hari ini — Logam Mulia Dinar";
export const size = OG_SIZE;
export const contentType = "image/png";
export const dynamic = "force-dynamic";

// S-03: judul diambil dari nama kategori di database, BUKAN dari URL — cegah kartu bermerek berisi teks palsu.
export default async function Image({ params }: { params: Promise<{ kategori: string }> }) {
  const { kategori } = await params;
  const product = (await getCatalog().catch(() => [])).find((e) => slugify(e.product_name) === kategori)?.product_name;
  if (!product) return new Response("Tidak ditemukan", { status: 404 });
  return ogCard({ eyebrow: `Harga · ${todayWib()}`, title: `Harga ${product} Hari Ini`, lines: ["Harga beli & buyback per pecahan dan brand"] });
}
