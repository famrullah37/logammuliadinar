-- S-05: jejak audit login & aksi admin (25 Des 2026).
--   psql "$DATABASE_URL" -f db/migrations/014_audit_log.sql
-- Tidak pernah menyimpan password; detail hanya nama kolom / nilai non-rahasia.

CREATE TABLE IF NOT EXISTS audit_log (
  id       bigserial PRIMARY KEY,
  at       timestamptz NOT NULL DEFAULT now(),
  user_id  uuid REFERENCES admin_users(id) ON DELETE SET NULL,
  email    text,                 -- email pengguna / email yang dicoba saat login gagal
  action   text NOT NULL,        -- mis. login.failed, cash.delete, user.update
  target   text,                 -- id / nomor data yang diubah
  ip       text,
  detail   jsonb
);
CREATE INDEX IF NOT EXISTS audit_log_at_idx ON audit_log (at DESC);
CREATE INDEX IF NOT EXISTS audit_log_action_at_idx ON audit_log (action, at DESC);
