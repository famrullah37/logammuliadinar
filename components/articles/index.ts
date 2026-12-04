import type { ComponentType } from "react";
import CaraJualBuyback from "./CaraJualBuyback";
import DinarVsBatangan from "./DinarVsBatangan";
import Harga1Dinar from "./Harga1Dinar";
import PecahanDinar from "./PecahanDinar";
import ZakatEmas from "./ZakatEmas";

/** Isi artikel per slug (lihat lib/articles.ts untuk metadata). */
export const ARTICLE_CONTENT: Record<string, ComponentType> = {
  "cara-jual-buyback-dinar-emas": CaraJualBuyback,
  "harga-1-dinar-emas-hari-ini": Harga1Dinar,
  "pecahan-dinar-emas-berat-dan-kegunaan": PecahanDinar,
  "dinar-emas-vs-emas-batangan": DinarVsBatangan,
  "zakat-emas-dan-dinar-nisab-85-gram": ZakatEmas,
};
