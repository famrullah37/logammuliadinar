-- Jejak audit: siapa yang membuat transaksi toko dan siapa yang terakhir mengubah status (4 Des 2026).
--   psql "$DATABASE_URL" -f db/migrations/013_audit_actor.sql

ALTER TABLE orders ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES admin_users(id) ON DELETE SET NULL;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS status_by uuid REFERENCES admin_users(id) ON DELETE SET NULL;
ALTER TABLE buyback_requests ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES admin_users(id) ON DELETE SET NULL;
ALTER TABLE buyback_requests ADD COLUMN IF NOT EXISTS status_by uuid REFERENCES admin_users(id) ON DELETE SET NULL;
