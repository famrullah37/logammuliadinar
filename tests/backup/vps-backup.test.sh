#!/usr/bin/env bash
# S-01 · Test skrip backup VPS (scripts/vps-backup.sh) dengan Docker tiruan.
#   bash tests/backup/vps-backup.test.sh
# Meniru isi VPS: Postgres bersama + Umami (didump), Odoo (dikecualikan), Redis (dilewati),
# Traefik (volume sertifikat), aplikasi dengan folder unggahan & folder kode (repo Git).
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
SCRIPT="$ROOT/scripts/vps-backup.sh"
pass=0; fail=0
ok()  { echo "PASS  $1"; pass=$((pass+1)); }
bad() { echo "FAIL  $1${2:+  — $2}"; fail=$((fail+1)); }
check() { if eval "$2"; then ok "$1"; else bad "$1" "${3:-}"; fi; }

T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
export FAKE_DOCKER="$T/docker" DOCKER_ROOT="$T/srv" BACKUP_ROOT="$T/backups" VPS_BACKUP_CONF="$T/none.conf" MIN_FREE_GB=0
export PATH="$HERE/bin:$PATH"
chmod +x "$HERE/bin/"* 2>/dev/null || true

mk() { # mk NAMA IMAGE "mounts..." [env]
  local d="$FAKE_DOCKER/containers/$1"; mkdir -p "$d"; echo "$2" > "$d/image"; printf '%b' "${3:-}" > "$d/mounts"; printf '%b' "${4:-}" > "$d/env"
}
mkdir -p "$FAKE_DOCKER/volumes" "$DOCKER_ROOT"
# Postgres bersama (Logam Mulia Dinar + aplikasi lain)
mk postgresql-wsnb-postgresql-1 "postgres:17" "volume|pgdata|/var/lib/docker/volumes/pgdata|/var/lib/postgresql/data\n" "POSTGRES_USER=postgresuser\n"
echo "-- dump wsnb: CREATE DATABASE logammuliadinar;" > "$FAKE_DOCKER/containers/postgresql-wsnb-postgresql-1/dump.sql"
mkdir -p "$FAKE_DOCKER/volumes/pgdata"; echo "JANGAN-DI-TAR" > "$FAKE_DOCKER/volumes/pgdata/PG_VERSION"
mk umami-umami_db-1 "postgres:15-alpine" "" "POSTGRES_USER=umami\n"
echo "-- dump umami" > "$FAKE_DOCKER/containers/umami-umami_db-1/dump.sql"
# Odoo: belum dipakai → dikecualikan (DB & filestore)
mk odoo-hyo1-db-1 "postgres:16" "" "POSTGRES_USER=odoo\n"; echo "-- dump odoo" > "$FAKE_DOCKER/containers/odoo-hyo1-db-1/dump.sql"
mk odoo-hyo1-odoo-1 "odoo:17" "volume|odoo_filestore|x|/var/lib/odoo\n"
mkdir -p "$FAKE_DOCKER/volumes/odoo_filestore"; echo f > "$FAKE_DOCKER/volumes/odoo_filestore/a"
# Redis: data sementara → dilewati
mk redis_shared "redis:7-alpine" "volume|redisdata|x|/data\n"
mkdir -p "$FAKE_DOCKER/volumes/redisdata"; echo r > "$FAKE_DOCKER/volumes/redisdata/dump.rdb"
# Traefik: volume sertifikat + docker.sock
mk traefik "traefik:v3.8" "volume|traefik_letsencrypt|x|/letsencrypt\nbind||/var/run/docker.sock|/var/run/docker.sock\n"
mkdir -p "$FAKE_DOCKER/volumes/traefik_letsencrypt"; echo '{"le":{}}' > "$FAKE_DOCKER/volumes/traefik_letsencrypt/acme.json"
# Aplikasi: folder unggahan (bind, ikut) & folder kode repo Git (bind, dilewati)
mkdir -p "$DOCKER_ROOT/rukunhub/uploads" "$DOCKER_ROOT/rukunhub/src"
echo foto > "$DOCKER_ROOT/rukunhub/uploads/foto.jpg"
git -C "$DOCKER_ROOT/rukunhub/src" init -q && echo code > "$DOCKER_ROOT/rukunhub/src/app.js"
mk rukunhub "node:24" "bind||$DOCKER_ROOT/rukunhub/uploads|/app/uploads\nbind||$DOCKER_ROOT/rukunhub/src|/app\n"
# Konfigurasi di /docker
mkdir -p "$DOCKER_ROOT/logammuliadinar/node_modules/x" "$DOCKER_ROOT/traefik"
echo "SESSION_SECRET=rahasia" > "$DOCKER_ROOT/logammuliadinar/.env"
echo "services: {}" > "$DOCKER_ROOT/logammuliadinar/docker-compose.yml"
echo "services: {}" > "$DOCKER_ROOT/traefik/docker-compose.yml"
echo "x" > "$DOCKER_ROOT/logammuliadinar/node_modules/x/docker-compose.yml"
# Cadangan lama (20 hari) untuk uji retensi
mkdir -p "$BACKUP_ROOT/2000-01-01_0230"; touch -d "20 days ago" "$BACKUP_ROOT/2000-01-01_0230"

# ── 1. Skrip ada & bisa dijalankan
if [[ ! -f "$SCRIPT" ]]; then
  bad "skrip backup ada di repo" "$SCRIPT tidak ditemukan — belum ada mekanisme backup"
  echo; echo "$pass lulus, $fail gagal"; exit 1
fi
ok "skrip backup ada di repo"
bash "$SCRIPT" > "$T/out.log" 2>&1; rc=$?
check "skrip selesai tanpa error (exit 0)" "[[ $rc == 0 ]]" "$(tail -3 "$T/out.log")"
D=$(ls -d "$BACKUP_ROOT"/20*_* 2>/dev/null | grep -v 2000-01-01 | head -1)
check "folder cadangan bertanggal dibuat" "[[ -d '$D' ]]"

# ── 2. Database
check "dump Postgres bersama dibuat & utuh" "gzip -t '$D/pg-postgresql-wsnb-postgresql-1.sql.gz' && gunzip -c '$D/pg-postgresql-wsnb-postgresql-1.sql.gz' | grep -q logammuliadinar"
check "dump memakai superuser dari POSTGRES_USER" "grep -q -- '-U postgresuser' '$FAKE_DOCKER/calls.log'"
check "dump Umami dibuat" "[[ -s '$D/pg-umami-umami_db-1.sql.gz' ]]"
check "Odoo dikecualikan (DB tidak didump)" "[[ ! -e '$D/pg-odoo-hyo1-db-1.sql.gz' ]]"

# ── 3. Konfigurasi
check "konfigurasi /docker diarsipkan (.env & compose)" "tar tzf '$D/config-docker.tgz' | grep -q 'logammuliadinar/.env' && tar tzf '$D/config-docker.tgz' | grep -q 'traefik/docker-compose.yml'"
check "node_modules tidak ikut diarsipkan" "! tar tzf '$D/config-docker.tgz' | grep -q node_modules"

# ── 4. Volume & folder data
check "volume sertifikat Traefik diarsipkan" "tar tzf '$D/vol-traefik_letsencrypt.tgz' | grep -q acme.json"
check "folder unggahan aplikasi diarsipkan" "ls '$D'/bind-*uploads*.tgz >/dev/null 2>&1 && tar tzf \$(ls '$D'/bind-*uploads*.tgz) | grep -q foto.jpg"
check "folder kode (repo Git) dilewati" "! ls '$D'/bind-*src*.tgz >/dev/null 2>&1"
check "data mentah Postgres TIDAK di-tar (sudah lewat dump)" "! ls '$D'/vol-pgdata.tgz >/dev/null 2>&1"
check "Redis dilewati" "! ls '$D'/vol-redisdata.tgz >/dev/null 2>&1"
check "filestore Odoo dilewati" "! ls '$D'/vol-odoo_filestore.tgz >/dev/null 2>&1"
check "docker.sock tidak diarsipkan" "! ls '$D'/bind-*docker.sock* >/dev/null 2>&1"

# ── 5. Integritas, retensi, log
check "SHA256SUMS dibuat & cocok" "(cd '$D' && sha256sum -c SHA256SUMS >/dev/null 2>&1)"
check "cadangan > 14 hari dihapus" "[[ ! -d '$BACKUP_ROOT/2000-01-01_0230' ]]"
check "log mencatat selesai" "grep -q '=== Selesai' '$BACKUP_ROOT/backup.log'"
check "peringatan bila belum ada salinan di luar VPS" "grep -q 'RCLONE_REMOTE kosong' '$BACKUP_ROOT/backup.log'"

# ── 6. Kegagalan harus terdeteksi (bukan backup kosong yang dianggap berhasil)
: > "$FAKE_DOCKER/containers/umami-umami_db-1/dump.sql"
bash "$SCRIPT" > "$T/out2.log" 2>&1; rc=$?
check "dump kosong → skrip gagal (exit ≠ 0)" "[[ $rc != 0 ]]"
check "kegagalan tercatat di log" "grep -q 'GAGAL' '$BACKUP_ROOT/backup.log'"
echo "-- dump umami" > "$FAKE_DOCKER/containers/umami-umami_db-1/dump.sql"

MIN_FREE_GB=999999 bash "$SCRIPT" > "$T/out3.log" 2>&1; rc=$?
check "disk hampir penuh → dibatalkan" "[[ $rc != 0 ]] && grep -q 'sisa disk' '$BACKUP_ROOT/backup.log'"

echo 'BACKUP_ROOT=/tmp/x' > "$T/evil.conf"
VPS_BACKUP_CONF="$T/evil.conf" bash "$SCRIPT" > "$T/out4.log" 2>&1; rc=$?
check "file konfigurasi bukan milik root → ditolak" "[[ $rc != 0 ]] && grep -q 'harus milik root' '$T/out4.log'"

FAKE_FLOCK_BUSY=1 bash "$SCRIPT" > "$T/out5.log" 2>&1; rc=$?
check "backup lain sedang jalan → dilewati dengan aman" "[[ $rc == 0 ]] && grep -q 'masih berjalan' '$BACKUP_ROOT/backup.log'"

# ── 7. Folder data di DALAM repo Git (mis. paskatema web-paskatema/uploads) tetap ikut
mkdir -p "$DOCKER_ROOT/paskatema/web-paskatema/uploads" "$DOCKER_ROOT/paskatema/web-paskatema/content"
git -C "$DOCKER_ROOT/paskatema/web-paskatema" init -q
echo audio > "$DOCKER_ROOT/paskatema/web-paskatema/uploads/rekaman.webm"
echo hal > "$DOCKER_ROOT/paskatema/web-paskatema/content/beranda.md"
mk paskatema_api "node:24" "bind||$DOCKER_ROOT/paskatema/web-paskatema/content|/app/content\nbind||$DOCKER_ROOT/paskatema/web-paskatema/uploads|/app/uploads\n"
rm -rf "$BACKUP_ROOT"/20*_*
bash "$SCRIPT" > "$T/out6.log" 2>&1; rc=$?
D=$(ls -d "$BACKUP_ROOT"/20*_* 2>/dev/null | head -1)
check "subfolder data di dalam repo Git diarsipkan (uploads)" "[[ $rc == 0 ]] && tar tzf \$(ls '$D'/bind-*web-paskatema_uploads*.tgz) | grep -q rekaman.webm" "$(tail -3 "$T/out6.log")"
check "subfolder data di dalam repo Git diarsipkan (content)" "ls '$D'/bind-*web-paskatema_content*.tgz >/dev/null 2>&1"
check "akar repo kode tetap dilewati" "! ls '$D'/bind-*src*.tgz >/dev/null 2>&1"

# ── 8. DB_DUMP=0: database sudah dicadangkan tool lain (backup-db) → tidak didump ganda
rm -rf "$BACKUP_ROOT"/20*_*
DB_DUMP=0 bash "$SCRIPT" > "$T/out7.log" 2>&1; rc=$?
D=$(ls -d "$BACKUP_ROOT"/20*_* 2>/dev/null | head -1)
check "DB_DUMP=0 → tidak ada dump pg-*.sql.gz" "[[ $rc == 0 ]] && ! ls '$D'/pg-*.sql.gz >/dev/null 2>&1" "$(tail -3 "$T/out7.log")"
check "DB_DUMP=0 → data mentah Postgres tetap tidak di-tar" "! ls '$D'/vol-pgdata.tgz >/dev/null 2>&1"
check "DB_DUMP=0 → konfigurasi & volume tetap dicadangkan" "[[ -s '$D/config-docker.tgz' && -s '$D/vol-traefik_letsencrypt.tgz' ]]"

# ── 9. EXCLUDE_VOLUMES: volume tertentu dilewati
rm -rf "$BACKUP_ROOT"/20*_*
EXCLUDE_VOLUMES='^traefik_' bash "$SCRIPT" > "$T/out8.log" 2>&1; rc=$?
D=$(ls -d "$BACKUP_ROOT"/20*_* 2>/dev/null | head -1)
check "EXCLUDE_VOLUMES → volume yang cocok dilewati" "[[ $rc == 0 ]] && ! ls '$D'/vol-traefik_letsencrypt.tgz >/dev/null 2>&1"

# ── 10. Salinan luar VPS: cadangan hari ini + EXTRA_DIRS (mis. /root/backup-db) ikut terkirim
export FAKE_RCLONE="$T/remote"
mkdir -p "$T/backup-db/postgresql-wsnb-postgresql-1"
echo dump > "$T/backup-db/postgresql-wsnb-postgresql-1/logammuliadinar_2026-12-31_0215.sql.gz"
rm -rf "$BACKUP_ROOT"/20*_*
RCLONE_REMOTE="r2crypt:vps-backup" EXTRA_DIRS="$T/backup-db" DB_DUMP=0 bash "$SCRIPT" > "$T/out9.log" 2>&1; rc=$?
STAMP=$(basename "$(ls -d "$BACKUP_ROOT"/20*_* | head -1)")
check "cadangan hari ini terkirim ke tujuan luar" "[[ $rc == 0 && -s '$T/remote/vps-backup/$STAMP/config-docker.tgz' ]]" "$(tail -3 "$T/out9.log")"
check "EXTRA_DIRS (backup-db) terkirim ke tujuan luar" "[[ -s '$T/remote/vps-backup/extra/backup-db/postgresql-wsnb-postgresql-1/logammuliadinar_2026-12-31_0215.sql.gz' ]]"
check "log mencatat pengiriman EXTRA_DIRS" "grep -q 'extra.*backup-db: OK' '$BACKUP_ROOT/backup.log'"

echo; echo "$pass lulus, $fail gagal"
[[ $fail == 0 ]]
