import Link from "next/link";
import { ArticleCta, GRAM_PER_DINAR, isDinar, loadCatalog, rupiah } from "./LivePrices";

const NISAB_GRAM = 85;
const RATE = 0.025;

export default async function ZakatEmas() {
  const catalog = await loadCatalog();
  const oneDinar = catalog
    .filter((e) => isDinar(e) && Math.abs(e.weight - GRAM_PER_DINAR) < 0.001)
    .sort((a, b) => a.harga_beli - b.harga_beli)[0];
  const perGram = oneDinar ? oneDinar.harga_beli / GRAM_PER_DINAR : null;
  const exampleDinar = 25;

  return (
    <>
      <p>
        Emas, termasuk dinar emas dan emas batangan, termasuk harta yang wajib dizakati bila memenuhi syarat. Artikel ini
        menjelaskan nisab, haul, kadar zakat, dan contoh perhitungannya dengan harga hari ini.
      </p>
      <p className="article-note">
        Artikel ini bersifat informasi umum. Untuk kasus khusus (misalnya perhiasan yang dipakai, emas milik bersama,
        atau emas dagangan), konsultasikan dengan ustadz atau lembaga amil zakat resmi.
      </p>

      <h2>Syarat emas wajib dizakati</h2>
      <ul>
        <li>
          <strong>Mencapai nisab: 85 gram emas</strong>, setara <strong>20 dinar</strong> (20 × 4,25 gram).
        </li>
        <li>
          <strong>Haul</strong>: dimiliki selama satu tahun hijriah penuh.
        </li>
        <li>
          <strong>Milik penuh</strong> dan disimpan (bukan sedang dalam sengketa atau titipan orang lain).
        </li>
      </ul>

      <h2>Kadar zakat emas</h2>
      <p>
        Zakat emas sebesar <strong>2,5%</strong> dari seluruh emas yang dimiliki saat haul, bukan hanya kelebihan dari
        nisab. Zakat boleh dibayarkan dalam bentuk emas atau uang senilai emas tersebut.
      </p>

      <h2>Nisab zakat emas hari ini</h2>
      {perGram ? (
        <p>
          Dengan harga 1 dinar hari ini {rupiah(oneDinar!.harga_beli)} ({oneDinar!.brand_name}), harga emas sekitar{" "}
          {rupiah(perGram)} per gram. Nisab 85 gram ≈ <strong>{rupiah(perGram * NISAB_GRAM)}</strong>.
        </p>
      ) : (
        <p>
          Nisab dalam rupiah = 85 × harga emas per gram hari ini. Lihat <Link href="/#produk">harga hari ini</Link>.
        </p>
      )}
      <p>
        Nilai rupiah nisab berubah mengikuti harga emas, jadi hitunglah pada hari haul. Lembaga zakat bisa memakai acuan
        harga yang berbeda; ikuti pedoman lembaga tempat Anda membayar zakat.
      </p>

      <h2>Contoh perhitungan</h2>
      <p>
        Misalkan Anda menyimpan {exampleDinar} dinar ({(exampleDinar * GRAM_PER_DINAR).toLocaleString("id-ID")} gram)
        selama satu tahun hijriah. Karena melebihi 20 dinar (85 gram), emas tersebut wajib dizakati:
      </p>
      <ul>
        <li>
          Zakat dalam bentuk emas: 2,5% × {exampleDinar} dinar ={" "}
          <strong>{(exampleDinar * RATE).toLocaleString("id-ID")} dinar</strong> (
          {(exampleDinar * GRAM_PER_DINAR * RATE).toLocaleString("id-ID", { maximumFractionDigits: 4 })} gram).
        </li>
        {perGram && (
          <li>
            Zakat dalam bentuk uang (harga hari ini): 2,5% × {(exampleDinar * GRAM_PER_DINAR).toLocaleString("id-ID")} gram ×{" "}
            {rupiah(perGram)} ≈ <strong>{rupiah(exampleDinar * GRAM_PER_DINAR * perGram * RATE)}</strong>.
          </li>
        )}
      </ul>
      <p>
        Bila tabungan Anda baru 15 dinar (63,75 gram), belum mencapai nisab sehingga belum wajib zakat emas, meskipun
        tetap dianjurkan bersedekah.
      </p>

      <h2>Menabung dinar menuju nisab</h2>
      <p>
        Karena nisab setara 20 dinar, menabung dalam satuan dinar memudahkan Anda memantau kapan zakat mulai wajib.
        Pecahan kecil seperti 1/4 dinar bisa dikumpulkan bertahap. Lihat{" "}
        <Link href="/artikel/pecahan-dinar-emas-berat-dan-kegunaan">pecahan dinar emas</Link> dan{" "}
        <Link href="/artikel/harga-1-dinar-emas-hari-ini">harga 1 dinar hari ini</Link>.
      </p>

      <ArticleCta kind="beli" />
    </>
  );
}
