import Link from "next/link";
import type { CatalogEntry } from "@/lib/catalog";
import { formatGramId, itemLabel } from "@/lib/product-names";

const rupiah = (v: number) => `Rp ${Math.round(v).toLocaleString("id-ID")}`;

/**
 * Tabel harga hari ini per pecahan × brand untuk satu kategori produk (dirender di server).
 * Tiap sel: harga beli (link ke halaman produk) + harga buyback.
 */
export default function PriceMatrix({ entries, caption }: { entries: CatalogEntry[]; caption: string }) {
  const brands = [...new Map(entries.map((e) => [e.brand_id, e])).values()].sort((a, b) =>
    a.brand_name.localeCompare(b.brand_name, "id-ID"),
  );
  const variants = [...new Map(entries.map((e) => [e.variant_id, e])).values()].sort((a, b) => a.weight - b.weight);
  const cell = new Map(entries.map((e) => [`${e.variant_id}:${e.brand_id}`, e]));

  return (
    <div className="overflow-hidden rounded-3xl border border-brand-olive/20 bg-white shadow-xl shadow-brand-deep/5">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="bg-brand-deep text-white">
              <th scope="col" className="sticky left-0 z-10 bg-brand-deep px-5 py-4 text-left font-semibold">Pecahan</th>
              {brands.map((b) => (
                <th key={b.brand_id} scope="col" className="border-l border-white/10 px-4 py-4 text-center font-semibold whitespace-nowrap">
                  {b.brand_name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-brand-olive/10">
            {variants.map((v) => (
              <tr key={v.variant_id} className="hover:bg-brand-cream/60">
                <th scope="row" className="sticky left-0 z-10 bg-white px-5 py-4 text-left font-normal">
                  <p className="whitespace-nowrap font-semibold text-gray-900">{itemLabel(v.product_name, v.type_name)}</p>
                  <p className="text-xs text-gray-500">{formatGramId(v.weight)}</p>
                </th>
                {brands.map((b) => {
                  const e = cell.get(`${v.variant_id}:${b.brand_id}`);
                  return (
                    <td key={b.brand_id} className="border-l border-brand-olive/10 px-4 py-4 text-center tabular-nums whitespace-nowrap">
                      {e ? (
                        <>
                          <Link
                            href={e.href}
                            className="font-semibold text-brand-deep underline decoration-brand-deep/20 decoration-2 underline-offset-4 hover:decoration-brand-deep"
                            title={`Harga ${itemLabel(e.product_name, e.type_name)} ${e.brand_name} hari ini`}
                          >
                            {rupiah(e.harga_beli)}
                          </Link>
                          <span className="block text-xs text-gray-500">buyback {rupiah(e.harga_buyback)}</span>
                          {e.stock === 0 && <span className="block text-[11px] font-semibold text-red-600">Habis</span>}
                        </>
                      ) : (
                        <span className="text-gray-300">—</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
