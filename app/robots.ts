import type { MetadataRoute } from "next";
import { BASE_URL } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Halaman pribadi / admin. Harga di beranda dirender di server, jadi /api/ tidak perlu dirayapi.
      disallow: ["/admin", "/dashboard", "/login", "/checkout", "/pesanan", "/nota", "/api/"],
    },
    sitemap: `${BASE_URL}/sitemap.xml`,
    host: BASE_URL,
  };
}
