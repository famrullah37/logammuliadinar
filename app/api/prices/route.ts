import { NextResponse } from "next/server";
import { getLandingPrices } from "@/lib/landing";

export const dynamic = "force-dynamic";

// Publik: data tabel harga di landing page, termasuk link detail per brand × pecahan.
export async function GET() {
  try {
    return NextResponse.json(await getLandingPrices());
  } catch (err) {
    console.error("GET /api/prices", err);
    return NextResponse.json({ error: "Gagal memuat data harga" }, { status: 500 });
  }
}
