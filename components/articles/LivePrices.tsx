import Link from "next/link";
import { getListedCatalog, type CatalogEntry } from "@/lib/catalog";

// Komponen server untuk artikel: harga diambil dari database saat halaman dibuka.

export const GRAM_PER_DINAR = 4.25;
export const isDinar = (e: CatalogEntry) => /dinar/i.test(e.product_name);
export const rupiah = (v: number) => `Rp ${Math.round(v).toLocaleString("id-ID")}`;
export const gram = (w: number) => `${w.toLocaleString("id-ID", { maximumFractionDigits: 5 })} gram`;

export async function loadCatalog(): Promise<CatalogEntry[]> {
  try {
    return await getListedCatalog();
  } catch (err) {
    console.error("artikel: gagal memuat harga", err);
    return [];
  }
}

const sortEntries = (a: CatalogEntry, b: CatalogEntry) =>
  a.weight - b.weight || a.brand_name.localeCompare(b.brand_name, "id-ID");

/** Tabel harga beli & buyback hari ini untuk entri terpilih. */
export function PriceTable({ entries, caption }: { entries: CatalogEntry[]; caption: string }) {
  if (entries.length === 0) {
    return (
      <p className="article-note">
        Harga belum tersedia saat ini. Lihat <Link href="/#produk">tabel harga hari ini</Link>.
      </p>
    );
  }
  return (
    <div className="article-table">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Produk</th>
            <th scope="col">Brand</th>
            <th scope="col" className="num">Berat</th>
            <th scope="col" className="num">Harga beli</th>
            <th scope="col" className="num">Harga buyback</th>
          </tr>
        </thead>
        <tbody>
          {[...entries].sort(sortEntries).map((e) => (
            <tr key={e.price_id}>
              <td>
                <Link href={e.href}>{e.product_name} {e.type_name}</Link>
              </td>
              <td>{e.brand_name}</td>
              <td className="num">{gram(e.weight)}</td>
              <td className="num">{rupiah(e.harga_beli)}</td>
              <td className="num">{rupiah(e.harga_buyback)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Harga per gram (beli & buyback) dan selisihnya untuk membandingkan produk.
 * Ringkas: satu baris per brand × produk, memakai pecahan dengan harga per gram termurah.
 */
export function PerGramTable({ entries, caption }: { entries: CatalogEntry[]; caption: string }) {
  if (entries.length === 0) return null;
  const best = new Map<string, CatalogEntry>();
  for (const e of entries) {
    const key = `${e.product_name}:${e.brand_id}`;
    const cur = best.get(key);
    if (!cur || e.harga_beli / e.weight < cur.harga_beli / cur.weight) best.set(key, e);
  }
  const rows = [...best.values()].sort((a, b) => a.harga_beli / a.weight - b.harga_beli / b.weight);
  return (
    <div className="article-table">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Brand</th>
            <th scope="col">Pecahan termurah / gram</th>
            <th scope="col" className="num">Harga beli / gram</th>
            <th scope="col" className="num">Buyback / gram</th>
            <th scope="col" className="num">Selisih</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => {
            const spread = e.harga_beli > 0 ? ((e.harga_beli - e.harga_buyback) / e.harga_beli) * 100 : 0;
            return (
              <tr key={e.price_id}>
                <td>{e.brand_name}</td>
                <td>
                  <Link href={e.href}>{e.product_name} {e.type_name}</Link>
                </td>
                <td className="num">{rupiah(e.harga_beli / e.weight)}</td>
                <td className="num">{rupiah(e.harga_buyback / e.weight)}</td>
                <td className="num">{spread.toLocaleString("id-ID", { maximumFractionDigits: 1 })}%</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Ajakan ke halaman harga / buyback di akhir artikel. */
export function ArticleCta({ kind }: { kind: "beli" | "buyback" | "both" }) {
  return (
    <div className="article-cta">
      {(kind === "beli" || kind === "both") && (
        <Link href="/#produk" className="article-cta-primary">Lihat harga dinar &amp; emas batangan hari ini</Link>
      )}
      {(kind === "buyback" || kind === "both") && (
        <Link href="/buyback" className={kind === "buyback" ? "article-cta-primary" : "article-cta-secondary"}>
          Cek harga buyback dinar hari ini
        </Link>
      )}
    </div>
  );
}
