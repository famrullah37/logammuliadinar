import Link from "next/link";
import { ArticleCta, isDinar, loadCatalog, PerGramTable } from "./LivePrices";

export default async function DinarVsBatangan() {
  const catalog = await loadCatalog();
  const dinar = catalog.filter(isDinar);
  const bars = catalog.filter((e) => !isDinar(e));

  return (
    <>
      <p>
        Dinar emas dan emas batangan sama-sama emas fisik yang bisa disimpan dan dijual kembali. Bedanya ada pada
        bentuk, pilihan berat, harga per gram, dan kegunaannya. Artikel ini membandingkan keduanya dengan data harga
        hari ini, supaya Anda bisa memilih sesuai tujuan.
      </p>

      <h2>Perbedaan singkat</h2>
      <div className="article-table">
        <table>
          <caption>Dinar emas vs emas batangan</caption>
          <thead>
            <tr>
              <th scope="col">Aspek</th>
              <th scope="col">Dinar emas</th>
              <th scope="col">Emas batangan</th>
            </tr>
          </thead>
          <tbody>
            <tr><td>Bentuk</td><td>Koin</td><td>Lempeng / batang</td></tr>
            <tr><td>Berat</td><td>Kelipatan 4,25 gram (1/8 sampai 2 dinar)</td><td>Gram bulat, misalnya 1, 5, 10, 25, 50 gram</td></tr>
            <tr><td>Kegunaan khas</td><td>Tabungan, mahar, hadiah, hitungan nisab (20 dinar)</td><td>Tabungan dan investasi jangka panjang</td></tr>
            <tr><td>Harga per gram</td><td>Lihat tabel di bawah</td><td>Lihat tabel di bawah</td></tr>
          </tbody>
        </table>
      </div>

      <h2>Harga per gram hari ini</h2>
      <p>
        Cara paling adil membandingkan adalah melihat harga per gram, serta selisih antara harga beli dan harga
        buyback. Selisih kecil berarti nilai yang &quot;hilang&quot; saat dijual kembali lebih sedikit.
      </p>
      <PerGramTable entries={dinar} caption="Dinar emas: harga per gram dan selisih beli–buyback hari ini" />
      <PerGramTable entries={bars} caption="Emas batangan: harga per gram dan selisih beli–buyback hari ini" />
      {dinar.length === 0 && bars.length === 0 && (
        <p className="article-note">
          Harga belum tersedia saat ini. Lihat <Link href="/#produk">tabel harga hari ini</Link>.
        </p>
      )}

      <h2>Pilih dinar emas bila…</h2>
      <ul>
        <li>Anda ingin menabung bertahap dengan pecahan kecil (1/8 atau 1/4 dinar).</li>
        <li>Untuk mahar, hadiah, atau keperluan yang lazim memakai satuan dinar.</li>
        <li>Anda ingin mudah menghitung nisab zakat: 20 dinar = 85 gram.</li>
      </ul>

      <h2>Pilih emas batangan bila…</h2>
      <ul>
        <li>Anda menabung dalam jumlah besar dan mencari harga per gram yang efisien.</li>
        <li>Anda lebih nyaman menghitung dalam gram bulat.</li>
      </ul>

      <h2>Tips menabung emas</h2>
      <ul>
        <li>Rencanakan untuk jangka menengah atau panjang agar kenaikan harga menutup selisih beli–buyback.</li>
        <li>Bandingkan harga beli <em>dan</em> buyback antar brand, bukan hanya harga beli.</li>
        <li>Simpan sertifikat dan kemasan untuk menjaga nilai jual kembali.</li>
      </ul>
      <p>
        Saat butuh dana, Anda bisa menjual kembali lewat <Link href="/artikel/cara-jual-buyback-dinar-emas">proses buyback</Link>.
      </p>

      <ArticleCta kind="both" />
    </>
  );
}
