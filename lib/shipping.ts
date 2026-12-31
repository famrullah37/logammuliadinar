// Berat kiriman pesanan (untuk ongkir). Berat kirim per pecahan diisi admin (menu Produk & Harga);
// bila kosong dipakai perkiraan berat emas + kemasan.

/** Perkiraan kemasan per keping (kartu sertifikat, plastik/box kecil) bila berat kirim belum diisi. */
export const DEFAULT_PACKAGING_GRAM = 15;

export interface WeighedLine {
  quantity: number;
  /** berat emas per keping (gram) */
  weight: number;
  /** berat kirim per keping (gram), termasuk kemasan; null = perkiraan */
  ship_weight?: number | null;
}

/** Berat kirim satu keping. */
export const shipWeightOf = (l: Pick<WeighedLine, "weight" | "ship_weight">) =>
  l.ship_weight && Number(l.ship_weight) > 0 ? Number(l.ship_weight) : Number(l.weight) + DEFAULT_PACKAGING_GRAM;

/** Total berat kiriman (gram) + apakah ada baris yang masih perkiraan. */
export function shipmentWeight(lines: WeighedLine[]): { gram: number; estimated: boolean } {
  return {
    gram: Math.round(lines.reduce((s, l) => s + shipWeightOf(l) * l.quantity, 0) * 100) / 100,
    estimated: lines.some((l) => !(l.ship_weight && Number(l.ship_weight) > 0)),
  };
}

/** "135 g · ekspedisi 1 kg" (kurir umumnya membulatkan ke atas per kg, minimal 1 kg). */
export function formatShipment(gram: number): string {
  const kg = Math.max(1, Math.ceil(gram / 1000));
  return `${gram.toLocaleString("id-ID", { maximumFractionDigits: 2 })} g · ekspedisi ${kg} kg`;
}
