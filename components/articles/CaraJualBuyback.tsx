import Link from "next/link";
import { ArticleCta, isDinar, loadCatalog, PriceTable, rupiah } from "./LivePrices";

export default async function CaraJualBuyback() {
  const catalog = await loadCatalog();
  const dinar = catalog.filter(isDinar);
  const example = dinar.find((e) => Math.abs(e.weight - 4.25) < 0.001) ?? dinar[0];

  return (
    <>
      <p>
        Buyback adalah menjual kembali dinar emas atau emas batangan yang Anda miliki kepada toko. Di Logam Mulia Dinar,
        buyback bisa diajukan secara online dan diselesaikan di toko atau lewat pengiriman. Artikel ini menjelaskan
        syarat, langkah, dan cara harga buyback dihitung, supaya Anda tahu berapa yang akan diterima sebelum menjual.
      </p>

      <h2>Harga buyback dinar hari ini</h2>
      <p>
        Harga buyback diperbarui setiap hari pukul 10.00 WIB. Bila tidak ada perubahan, harga hari sebelumnya tetap
        berlaku. Berikut harga buyback dinar emas yang berlaku saat halaman ini dibuka:
      </p>
      <PriceTable entries={dinar} caption="Harga beli dan buyback dinar emas hari ini" />
      <p>
        Harga buyback untuk emas batangan dan daftar lengkap per brand ada di halaman{" "}
        <Link href="/buyback">harga buyback dinar hari ini</Link>.
      </p>

      <h2>Syarat barang yang bisa di-buyback</h2>
      <ul>
        <li>
          <strong>Brand dan pecahan tercantum</strong> di tabel harga buyback, misalnya dinar 1/4, 1/2, 1, atau 2 dinar
          dari brand yang kami layani.
        </li>
        <li>
          <strong>Asli dan dalam kondisi baik.</strong> Keaslian dan kondisi fisik dicek saat barang diterima.
        </li>
        <li>
          <strong>Sertifikat dan kemasan asli</strong> sebaiknya disertakan. Barang tanpa sertifikat atau kemasan tetap
          bisa diajukan, tetapi nilai final bisa menyesuaikan hasil pengecekan.
        </li>
      </ul>

      <h2>Langkah menjual dinar emas</h2>
      <ol>
        <li>
          <strong>Isi formulir buyback</strong> di halaman <Link href="/buyback#ajukan">ajukan buyback</Link>: pilih
          brand, pecahan, jumlah keping, kelengkapan, dan cara serah (datang ke toko atau dikirim). Anda juga bisa
          mengisi nomor rekening bila ingin dibayar lewat transfer.
        </li>
        <li>
          <strong>Dihubungi admin via WhatsApp</strong> untuk konfirmasi dan jadwal pengecekan.
        </li>
        <li>
          <strong>Barang dicek</strong> di toko atau setelah paket diterima. Nilai final ditetapkan dari hasil
          pengecekan.
        </li>
        <li>
          <strong>Dibayar dan menerima nota.</strong> Dana dibayarkan tunai atau transfer ke rekening Anda, lalu nota
          buyback resmi diterbitkan. Nota bisa dicetak atau disimpan sebagai PDF.
        </li>
      </ol>
      <p>
        Bila Anda datang langsung ke toko, kasir bisa memproses buyback saat itu juga dengan harga hari ini, dan nota
        langsung terbit.
      </p>

      <h2>Cara harga buyback dihitung</h2>
      <p>
        Nilai buyback = <strong>harga buyback per keping × jumlah keping</strong>, sesuai brand dan pecahan. Harga
        dikunci saat pengajuan, lalu nilai final ditetapkan setelah barang dicek.
      </p>
      {example && (
        <p>
          Contoh dengan harga hari ini: menjual 3 keping {example.product_name} {example.type_name}{" "}
          {example.brand_name} = 3 × {rupiah(example.harga_buyback)} ={" "}
          <strong>{rupiah(example.harga_buyback * 3)}</strong>.
        </p>
      )}

      <h2>Kenapa harga buyback lebih rendah dari harga beli?</h2>
      <p>
        Selisih antara harga beli dan harga buyback (spread) menutup biaya pengecekan, penyimpanan, dan penjualan
        kembali. Karena itu emas sebaiknya disimpan untuk jangka menengah atau panjang, supaya kenaikan harga emas bisa
        menutup selisih tersebut. Perbandingan selisih per produk ada di artikel{" "}
        <Link href="/artikel/dinar-emas-vs-emas-batangan">dinar emas vs emas batangan</Link>.
      </p>

      <h2>Tips agar nilai buyback maksimal</h2>
      <ul>
        <li>Simpan sertifikat dan kemasan asli dengan baik.</li>
        <li>Jaga kondisi fisik: hindari tergores, tertekuk, atau terkena bahan kimia.</li>
        <li>Cek harga buyback hari ini sebelum mengajukan, terutama setelah pukul 10.00 WIB.</li>
      </ul>

      <ArticleCta kind="buyback" />
    </>
  );
}
