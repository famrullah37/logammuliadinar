-- S-09: sesi panel admin disimpan di server agar logout / nonaktif benar-benar mencabut sesi (25 Des 2026).
--   psql "$DATABASE_URL" -f db/migrations/015_admin_sessions.sql
-- Catatan: token format lama ditolak setelah update — pengguna perlu login ulang sekali.

CREATE TABLE IF NOT EXISTS admin_sessions (
  id         text PRIMARY KEY,                 -- id acak 128-bit di dalam token
  user_id    uuid NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS admin_sessions_user_idx ON admin_sessions (user_id);
CREATE INDEX IF NOT EXISTS admin_sessions_last_seen_idx ON admin_sessions (last_seen);
