-- Kode unik transfer (30 Des 2026): rentang 100–999 (sebelumnya 500–999), diutamakan 3 digit
-- terakhir nomor HP pembeli. Kode cukup unik per total harga barang di antara pesanan "Menunggu":
-- transfer hanya tertukar bila nominalnya sama persis. Kapasitas antrean jauh lebih besar (A-05).
--   psql "$DATABASE_URL" -f db/migrations/018_kode_unik_hp.sql

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_kode_unik_check;
ALTER TABLE orders ADD CONSTRAINT orders_kode_unik_check CHECK (kode_unik BETWEEN 100 AND 999);
DROP INDEX IF EXISTS orders_pending_kode_unik_uq;
CREATE UNIQUE INDEX IF NOT EXISTS orders_pending_total_kode_uq
  ON orders (total_harga, kode_unik) WHERE status = 'pending' AND kode_unik IS NOT NULL;
