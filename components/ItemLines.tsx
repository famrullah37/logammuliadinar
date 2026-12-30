// Daftar produk satu pesanan / buyback (keranjang), dipakai panel admin & halaman pembeli.
const rp = (v: number) => `Rp ${Math.round(Number(v)).toLocaleString("id-ID")}`;
const gram = (w: number) => `${Number(w).toLocaleString("id-ID", { maximumFractionDigits: 4 })} g`;

export interface LineView {
  id?: string;
  product_name: string;
  type_name: string;
  weight: number;
  brand_name: string;
  quantity: number;
  /** harga per keping (harga_beli untuk penjualan, harga_buyback untuk buyback) */
  unit: number;
  subtotal: number;
  /** false = baris melebihi stok (khusus panel admin) */
  stock_held?: boolean;
}

/** Judul ringkas: satu produk → namanya; banyak produk → "3 produk · 7 keping". */
export function itemsTitle(lines: LineView[]): string {
  if (lines.length === 1) {
    const l = lines[0];
    return `${l.product_name} — ${l.type_name} (${gram(l.weight)})`;
  }
  return `${lines.length} produk · ${lines.reduce((s, l) => s + l.quantity, 0)} keping`;
}

export default function ItemLines({ lines, showStock = false }: { lines: LineView[]; showStock?: boolean }) {
  return (
    <ul className="divide-y divide-[#f2ece0] rounded-xl border border-[#908974]/20 bg-[#fbfaf6] text-sm">
      {lines.map((l, i) => (
        <li key={l.id ?? i} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 px-3 py-2">
          <span className="min-w-0">
            <span className="font-semibold text-gray-900">{l.product_name} {l.type_name}</span>
            <span className="text-gray-500"> · {l.brand_name} · {gram(l.weight)}</span>
            {showStock && l.stock_held === false && (
              <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">stok belum ada</span>
            )}
          </span>
          <span className="whitespace-nowrap tabular-nums text-gray-700">
            {l.quantity} × {rp(l.unit)} = <span className="font-semibold text-gray-900">{rp(l.subtotal)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
