import Link from "next/link";
import { ArticleCta, GRAM_PER_DINAR, isDinar, loadCatalog, PriceTable, rupiah } from "./LivePrices";

export default async function Harga1Dinar() {
  const catalog = await loadCatalog();
  const oneDinar = catalog.filter((e) => isDinar(e) && Math.abs(e.weight - GRAM_PER_DINAR) < 0.001);
  const cheapest = [...oneDinar].sort((a, b) => a.harga_beli - b.harga_beli)[0];

  return (
    <>
      <p>
        Satu dinar emas memiliki berat standar <strong>4,25 gram</strong>. Harganya mengikuti harga emas dan berbeda
        sedikit antar brand. Di bawah ini harga 1 dinar emas hari ini, ditambah cara menghitungnya sendiri.
      </p>

      <h2>Harga 1 dinar emas hari ini</h2>
      <PriceTable entries={oneDinar} caption="Harga 1 dinar emas hari ini per brand" />
      {cheapest && (
        <p>
          Saat halaman ini dibuka, harga beli 1 dinar mulai dari <strong>{rupiah(cheapest.harga_beli)}</strong> (
          {cheapest.brand_name}), setara {rupiah(cheapest.harga_beli / GRAM_PER_DINAR)} per gram.
        </p>
      )}
      <p>
        Harga diperbarui setiap hari pukul 10.00 WIB. Pecahan lain (1/8, 1/4, 1/2, dan 2 dinar) ada di{" "}
        <Link href="/#produk">tabel harga hari ini</Link>.
      </p>

      <h2>1 dinar berapa gram?</h2>
      <p>
        1 dinar = 4,25 gram emas. Ukuran ini mengikuti standar dinar yang dikenal dalam fikih muamalah. Pecahannya:
      </p>
      <ul>
        <li>1/8 dinar = 0,53125 gram</li>
        <li>1/4 dinar = 1,0625 gram</li>
        <li>1/2 dinar = 2,125 gram</li>
        <li>2 dinar = 8,5 gram</li>
      </ul>
      <p>
        Penjelasan lengkap tiap pecahan ada di artikel{" "}
        <Link href="/artikel/pecahan-dinar-emas-berat-dan-kegunaan">pecahan dinar emas</Link>.
      </p>

      <h2>Cara menghitung harga dinar per gram</h2>
      <p>
        Harga per gram = harga 1 dinar ÷ 4,25. Angka ini berguna untuk membandingkan dinar dengan emas batangan atau
        antar brand.
      </p>
      {cheapest && (
        <p>
          Contoh: {rupiah(cheapest.harga_beli)} ÷ 4,25 = <strong>{rupiah(cheapest.harga_beli / GRAM_PER_DINAR)}</strong>{" "}
          per gram.
        </p>
      )}

      <h2>Kenapa harga 1 dinar tiap brand berbeda?</h2>
      <ul>
        <li>
          <strong>Biaya produksi dan desain</strong>: cetakan, kemasan, dan sertifikat tiap brand berbeda.
        </li>
        <li>
          <strong>Permintaan pasar</strong>: brand yang lebih dikenal biasanya lebih mudah dijual kembali.
        </li>
        <li>
          <strong>Harga buyback</strong> juga berbeda per brand. Bandingkan harga beli <em>dan</em> harga buyback
          sebelum membeli.
        </li>
      </ul>

      <h2>Harga beli vs harga buyback</h2>
      <p>
        <strong>Harga beli</strong> adalah harga saat Anda membeli dari toko. <strong>Harga buyback</strong> adalah
        harga saat Anda menjual kembali ke toko. Harga buyback 1 dinar hari ini bisa dilihat di tabel di atas atau di
        halaman <Link href="/buyback">harga buyback dinar hari ini</Link>.
      </p>

      <ArticleCta kind="both" />
    </>
  );
}
