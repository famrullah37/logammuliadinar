import { OG_SIZE, ogCard } from "@/lib/og";
import { todayWib } from "@/lib/seo";

export const alt = "Harga buyback dinar hari ini — Logam Mulia Dinar";
export const size = OG_SIZE;
export const contentType = "image/png";
// Tanggal di gambar mengikuti hari ini.
export const dynamic = "force-dynamic";

export default function Image() {
  return ogCard({
    eyebrow: `Buyback · ${todayWib()}`,
    title: "Harga Buyback Dinar Hari Ini",
    lines: ["Jual kembali dinar emas & emas batangan, ajukan online"],
  });
}
