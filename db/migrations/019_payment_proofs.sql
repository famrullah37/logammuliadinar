-- Bukti transfer yang diunggah pembeli (30 Des 2026). File disimpan di database (ikut backup pg_dump,
-- tidak ada folder publik). Hanya admin/kasir yang bisa melihat; pembeli mengunggah dengan nomor pesanan + HP.
--   psql "$DATABASE_URL" -f db/migrations/019_payment_proofs.sql

CREATE TABLE IF NOT EXISTS payment_proofs (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id     uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  content_type text NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size         integer NOT NULL CHECK (size > 0 AND size <= 2097152),
  sha256       text NOT NULL,
  data         bytea NOT NULL,
  ip           text,
  uploaded_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payment_proofs_order_idx ON payment_proofs (order_id, uploaded_at);
