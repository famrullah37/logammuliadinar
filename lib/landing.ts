import "server-only";
import { cache } from "react";
import { query } from "./db";
import { PRICE_SELECT } from "./queries";
import { getCatalog, publicStock } from "./catalog";
import type { LandingPriceItem } from "./types";

/** Data tabel harga beranda (dipakai render server & /api/prices), lengkap dengan link detail. cache() → sekali per request. */
export const getLandingPrices = cache(async (): Promise<LandingPriceItem[]> => {
  const [rows, catalog] = await Promise.all([query<LandingPriceItem & { id: string }>(PRICE_SELECT), getCatalog()]);
  // Hanya baris yang tampil di daftar publik (barang kosong bisa disembunyikan admin).
  const hrefByPrice = new Map(catalog.filter((e) => e.listed).map((e) => [e.price_id, e.href]));
  return rows.filter((r) => hrefByPrice.has(r.id)).map((r) => ({
    ...r,
    stock: publicStock(r.stock ?? null),
    // pg mengembalikan Date; samakan dengan bentuk JSON (string ISO) untuk klien.
    updated_at: r.updated_at ? new Date(r.updated_at).toISOString() : undefined,
    href: hrefByPrice.get(r.id) ?? null,
  }));
});
