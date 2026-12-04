import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Logam Mulia Dinar",
    short_name: "LMD",
    description: "Harga dinar emas & emas batangan hari ini — beli dan buyback.",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f4ed",
    theme_color: "#1c424f",
    lang: "id-ID",
    icons: [
      { src: "/icon.png", sizes: "any", type: "image/png" },
      { src: "/apple-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
}
