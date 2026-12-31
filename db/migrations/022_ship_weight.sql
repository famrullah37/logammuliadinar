-- Berat kirim per pecahan (31 Des 2026): berat paket dalam gram (emas + kemasan, kartu sertifikat, box),
-- untuk menghitung berat kiriman pesanan & ongkir. NULL = perkiraan (berat emas + 15 g kemasan).
--   psql "$DATABASE_URL" -f db/migrations/022_ship_weight.sql

ALTER TABLE product_variants ADD COLUMN IF NOT EXISTS ship_weight numeric CHECK (ship_weight > 0);
