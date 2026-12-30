-- Pesanan inden (30 Des 2026): pembeli online boleh memesan barang yang stoknya kosong.
-- stock_held = stok sudah dipotong untuk pesanan ini. Pesanan inden dibuat dengan stock_held = false;
-- stok dipotong saat barang tersedia (dikonfirmasi bila stok cukup, wajib saat diselesaikan).
-- Pesanan inden tidak dibatalkan otomatis.
--   psql "$DATABASE_URL" -f db/migrations/020_backorder.sql

ALTER TABLE orders ADD COLUMN IF NOT EXISTS stock_held boolean NOT NULL DEFAULT true;
-- Batas inden per barang (keping yang boleh dipesan melebihi stok): NULL = tanpa batas, 0 = inden tidak boleh.
ALTER TABLE prices ADD COLUMN IF NOT EXISTS backorder_limit integer CHECK (backorder_limit >= 0);
