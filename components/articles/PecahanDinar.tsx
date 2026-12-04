import Link from "next/link";
import { ArticleCta, isDinar, loadCatalog, PriceTable } from "./LivePrices";

const FRACTIONS: [string, string, string][] = [
  ["1/8 dinar", "0,53125 gram", "Hadiah kecil, tabungan anak, mulai menabung dengan dana terbatas."],
  ["1/4 dinar", "1,0625 gram", "Menabung rutin bulanan, hadiah, souvenir acara."],
  ["1/2 dinar", "2,125 gram", "Tabungan berkala dengan nominal menengah, hadiah khusus."],
  ["1 dinar", "4,25 gram", "Satuan utama; tabungan, mahar, atau dikumpulkan menuju nisab zakat."],
  ["2 dinar", "8,5 gram", "Tabungan dengan nominal lebih besar dalam satu keping."],
];

export default async function PecahanDinar() {
  const catalog = await loadCatalog();
  const dinar = catalog.filter(isDinar);

  return (
    <>
      <p>
        Dinar emas tersedia dalam beberapa pecahan supaya bisa dibeli sesuai kemampuan. Semua pecahan dihitung dari
        berat standar <strong>1 dinar = 4,25 gram</strong>. Berikut berat tiap pecahan dan kegunaannya.
      </p>

      <h2>Daftar pecahan dinar dan beratnya</h2>
      <div className="article-table">
        <table>
          <caption>Pecahan dinar emas dan beratnya</caption>
          <thead>
            <tr>
              <th scope="col">Pecahan</th>
              <th scope="col">Berat</th>
              <th scope="col">Cocok untuk</th>
            </tr>
          </thead>
          <tbody>
            {FRACTIONS.map(([name, weight, use]) => (
              <tr key={name}>
                <td><strong>{name}</strong></td>
                <td>{weight}</td>
                <td>{use}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        Cara menghitungnya mudah: berat pecahan = pecahan × 4,25 gram. Misalnya 1/4 dinar = 4,25 ÷ 4 = 1,0625 gram.
      </p>

      <h2>Harga tiap pecahan hari ini</h2>
      <PriceTable entries={dinar} caption="Harga pecahan dinar emas hari ini per brand" />
      <p>
        Pecahan yang tersedia bisa berbeda per brand. Klik nama produk untuk melihat detail dan membeli.
      </p>

      <h2>Pecahan kecil atau besar, mana yang lebih baik?</h2>
      <ul>
        <li>
          <strong>Pecahan kecil (1/8 dan 1/4 dinar)</strong> cocok untuk menabung rutin dengan dana terbatas dan mudah
          dijual sebagian saat butuh. Harga per gramnya umumnya sedikit lebih tinggi karena biaya cetak per keping.
        </li>
        <li>
          <strong>Pecahan besar (1 dan 2 dinar)</strong> umumnya lebih efisien per gram, cocok bila dana sudah cukup.
        </li>
      </ul>
      <p>
        Bandingkan harga per gram tiap pecahan di artikel{" "}
        <Link href="/artikel/dinar-emas-vs-emas-batangan">dinar emas vs emas batangan</Link>, atau cek{" "}
        <Link href="/artikel/harga-1-dinar-emas-hari-ini">harga 1 dinar hari ini</Link>.
      </p>

      <h2>Pecahan dinar dan nisab zakat</h2>
      <p>
        Nisab zakat emas adalah 85 gram, setara <strong>20 dinar</strong>. Bila tabungan dinar Anda (gabungan semua
        pecahan) mencapai 20 dinar dan tersimpan satu tahun hijriah, zakatnya 2,5%. Selengkapnya di artikel{" "}
        <Link href="/artikel/zakat-emas-dan-dinar-nisab-85-gram">zakat emas dan dinar</Link>.
      </p>

      <ArticleCta kind="both" />
    </>
  );
}
