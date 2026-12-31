-- Nama vendor (pemasok) pada stok masuk dari pusat (31 Des 2026). Disimpan per lot FIFO agar asal barang
-- terlacak; ikut di keterangan kas keluar "Pembelian stok".
--   psql "$DATABASE_URL" -f db/migrations/023_stock_vendor.sql

ALTER TABLE stock_lots ADD COLUMN IF NOT EXISTS vendor text;
CREATE INDEX IF NOT EXISTS stock_lots_vendor_idx ON stock_lots (vendor) WHERE vendor IS NOT NULL;
