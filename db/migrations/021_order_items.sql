-- Keranjang multi-produk (31 Des 2026): satu pesanan / satu nota bisa berisi beberapa brand × pecahan.
-- Baris produk pindah ke order_items & buyback_items. Kolom produk lama di orders / buyback_requests
-- (variant_id, brand_id, quantity, harga_*) hanya terisi untuk data lama dan tidak dipakai lagi oleh aplikasi.
-- Data lama dipindah otomatis menjadi satu baris item (aman dijalankan berulang).
--   psql "$DATABASE_URL" -f db/migrations/021_order_items.sql

CREATE TABLE IF NOT EXISTS order_items (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  line        integer NOT NULL CHECK (line >= 1),
  variant_id  uuid NOT NULL REFERENCES product_variants(id),
  brand_id    uuid NOT NULL REFERENCES brands(id),
  quantity    integer NOT NULL CHECK (quantity >= 1),
  harga_beli  numeric NOT NULL,          -- harga per keping saat pesanan dibuat
  subtotal    numeric NOT NULL,          -- harga_beli × quantity
  stock_held  boolean NOT NULL DEFAULT true,   -- false = baris ini melebihi stok (stok belum dipotong)
  UNIQUE (order_id, line),
  UNIQUE (order_id, variant_id, brand_id)
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items (order_id);
CREATE INDEX IF NOT EXISTS order_items_price_idx ON order_items (variant_id, brand_id);

CREATE TABLE IF NOT EXISTS buyback_items (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyback_id     uuid NOT NULL REFERENCES buyback_requests(id) ON DELETE CASCADE,
  line           integer NOT NULL CHECK (line >= 1),
  variant_id     uuid NOT NULL REFERENCES product_variants(id),
  brand_id       uuid NOT NULL REFERENCES brands(id),
  quantity       integer NOT NULL CHECK (quantity >= 1),
  harga_buyback  numeric NOT NULL,       -- harga per keping saat pengajuan / transaksi
  subtotal       numeric NOT NULL,       -- harga_buyback × quantity (estimasi baris)
  UNIQUE (buyback_id, line),
  UNIQUE (buyback_id, variant_id, brand_id)
);
CREATE INDEX IF NOT EXISTS buyback_items_buyback_idx ON buyback_items (buyback_id);

-- Pindahkan data lama (satu produk per pesanan) menjadi baris item.
INSERT INTO order_items (order_id, line, variant_id, brand_id, quantity, harga_beli, subtotal, stock_held)
SELECT o.id, 1, o.variant_id, o.brand_id, o.quantity, o.harga_beli, o.total_harga, o.stock_held
  FROM orders o
 WHERE o.variant_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM order_items i WHERE i.order_id = o.id);
INSERT INTO buyback_items (buyback_id, line, variant_id, brand_id, quantity, harga_buyback, subtotal)
SELECT r.id, 1, r.variant_id, r.brand_id, r.quantity, r.harga_buyback, r.total_estimasi
  FROM buyback_requests r
 WHERE r.variant_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM buyback_items i WHERE i.buyback_id = r.id);

-- Kolom produk lama tidak wajib lagi (pesanan baru menyimpan produk di tabel item).
ALTER TABLE orders ALTER COLUMN variant_id DROP NOT NULL;
ALTER TABLE orders ALTER COLUMN brand_id DROP NOT NULL;
ALTER TABLE orders ALTER COLUMN quantity DROP NOT NULL;
ALTER TABLE orders ALTER COLUMN quantity DROP DEFAULT;
ALTER TABLE orders ALTER COLUMN harga_beli DROP NOT NULL;
ALTER TABLE buyback_requests ALTER COLUMN variant_id DROP NOT NULL;
ALTER TABLE buyback_requests ALTER COLUMN brand_id DROP NOT NULL;
ALTER TABLE buyback_requests ALTER COLUMN quantity DROP NOT NULL;
ALTER TABLE buyback_requests ALTER COLUMN harga_buyback DROP NOT NULL;
