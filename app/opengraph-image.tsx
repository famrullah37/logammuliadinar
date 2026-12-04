import { OG_SIZE, ogCard } from "@/lib/og";

export const alt = "Logam Mulia Dinar — harga dinar & emas batangan hari ini, beli dan buyback";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return ogCard({
    eyebrow: "Harga hari ini",
    title: "Harga Dinar & Emas Batangan",
    lines: ["Harga beli & buyback terbaru, update setiap hari 10.00 WIB"],
  });
}
