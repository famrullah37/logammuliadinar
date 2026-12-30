-- Barang yang stoknya kosong: admin memilih per baris harga (brand × pecahan) apakah tetap
-- tampil di halaman publik (tabel harga, kategori, brand, sitemap). Bawaan: tampil (30 Des 2026).
-- Halaman detail produk tetap bisa dibuka; pembeli diberi tahu stok kosong saat mencoba memesan.
--   psql "$DATABASE_URL" -f db/migrations/017_show_when_empty.sql

ALTER TABLE prices ADD COLUMN IF NOT EXISTS show_when_empty boolean NOT NULL DEFAULT true;
