-- S-15: kunci idempotensi transaksi toko — kiriman ulang (klik ganda / jaringan putus) tidak membuat
-- transaksi kedua (25 Des 2026).
--   psql "$DATABASE_URL" -f db/migrations/016_store_idempotency.sql

CREATE TABLE IF NOT EXISTS store_idempotency (
  key        text PRIMARY KEY,
  user_id    uuid REFERENCES admin_users(id) ON DELETE CASCADE,
  result     jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS store_idempotency_created_idx ON store_idempotency (created_at);
