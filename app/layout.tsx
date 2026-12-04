import type { Metadata } from "next";
import { Geist, Geist_Mono, Playfair_Display } from "next/font/google";
import "./globals.css";
import ToastProvider from "@/components/ToastProvider";
import { BASE_URL, CORE_KEYWORDS } from "@/lib/seo";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const displaySerif = Playfair_Display({
  variable: "--font-display-serif",
  subsets: ["latin"],
  weight: ["600", "700"],
});


export const metadata: Metadata = {
  metadataBase: new URL(BASE_URL),
  applicationName: "Logam Mulia Dinar",
  title: {
    template: "%s | Logam Mulia Dinar",
    default: "Harga Dinar & Emas Batangan Hari Ini — Logam Mulia Dinar",
  },
  description:
    "Harga dinar emas & emas batangan hari ini: harga beli dan harga buyback terbaru dari berbagai brand, diperbarui setiap hari pukul 10.00 WIB. Beli online atau jual kembali (buyback) dengan mudah.",
  keywords: CORE_KEYWORDS,
  category: "shopping",
  formatDetection: { telephone: false },
  openGraph: {
    type: "website",
    locale: "id_ID",
    siteName: "Logam Mulia Dinar",
  },
  twitter: {
    card: "summary_large_image",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 },
  },
  // Verifikasi Google Search Console lewat tag meta (opsional): isi GOOGLE_SITE_VERIFICATION saat build.
  ...(process.env.GOOGLE_SITE_VERIFICATION ? { verification: { google: process.env.GOOGLE_SITE_VERIFICATION } } : {}),
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      data-scroll-behavior="smooth"
      lang="id"
      className={`${geistSans.variable} ${geistMono.variable} ${displaySerif.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col font-sans">
        <ToastProvider />
        {children}
      </body>
    </html>
  );
}
