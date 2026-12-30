#!/usr/bin/env bash
# Backup harian seluruh VPS Docker: semua database PostgreSQL, konfigurasi /docker, dan volume data.
#
# Yang dicadangkan:
#   1. pg_dumpall dari setiap container PostgreSQL yang berjalan (semua database + user/role)
#   2. File konfigurasi di /docker (docker-compose*.yml, .env*, *.conf, Dockerfile) — berisi rahasia!
#   3. Volume Docker & folder bind-mount data milik container lain (sertifikat Traefik, file unggahan),
#      kecuali data PostgreSQL (sudah lewat dump), Redis (sementara), dan container yang dikecualikan.
# Yang TIDAK dicadangkan (bisa dibangun ulang dari GitHub): kode, image Docker, node_modules, hasil build.
# Folder bind-mount yang berisi repo Git (kode) dilewati; file unggahan di dalamnya tetap ikut bila
# dipasang sebagai volume/folder tersendiri.
#
# Pemasangan (sekali, sebagai root di VPS):
#   cp /docker/logammuliadinar/scripts/vps-backup.sh /usr/local/bin/vps-backup && chmod 700 /usr/local/bin/vps-backup
#   nano /etc/vps-backup.conf        # opsional, lihat "Konfigurasi" di bawah. Contoh VPS ini (DB oleh backup-db):
#       DB_DUMP=0  EXTRA_DIRS="/root/backup-db"  KEEP_DAYS=7  REMOTE_KEEP_DAYS=14  RCLONE_REMOTE="r2crypt:vps-backup"
#   vps-backup                       # coba sekali, cek hasilnya
#   crontab -e  →  30 2 * * * /usr/local/bin/vps-backup >/dev/null 2>&1    (setiap hari 02.30)
#
# Pemulihan database (contoh Logam Mulia Dinar):
#   gunzip -c pg-postgresql-wsnb-postgresql-1.sql.gz | docker exec -i postgresql-wsnb-postgresql-1 psql -U postgresuser -d postgres
#   (dump berisi DROP/CREATE: pulihkan ke server kosong, atau ambil satu database saja dengan pg_restore/sed.)
# Pemulihan volume:
#   docker run --rm -v NAMA_VOLUME:/v -v /root/backups/TANGGAL:/b alpine sh -c 'cd /v && tar xzf /b/vol-NAMA_VOLUME.tgz'

set -Eeuo pipefail
umask 077   # dump & .env berisi rahasia: hanya root yang bisa membaca

# ── Konfigurasi (bisa ditimpa di /etc/vps-backup.conf) ────────────────────────────────
BACKUP_ROOT="${BACKUP_ROOT:-/root/backups}"   # folder cadangan di VPS
KEEP_DAYS="${KEEP_DAYS:-14}"                  # simpan N hari di VPS
DOCKER_ROOT="${DOCKER_ROOT:-/docker}"         # folder semua stack Docker
EXCLUDE_CONTAINERS="${EXCLUDE_CONTAINERS-odoo}"   # regex nama container yang dilewati (Odoo belum dipakai). Kosongkan untuk ikut semua.
EXCLUDE_VOLUMES="${EXCLUDE_VOLUMES:-}"          # regex nama volume yang dilewati (mis. cache). Kosong = semua volume data ikut.
DB_DUMP="${DB_DUMP:-1}"                         # 0 = database sudah dicadangkan tool lain (mis. backup-db) → tidak didump di sini
EXTRA_DIRS="${EXTRA_DIRS:-}"                    # folder lain yang ikut dikirim ke tujuan luar, mis. "/root/backup-db" (dipisah spasi)
RCLONE_REMOTE="${RCLONE_REMOTE:-}"              # tujuan luar VPS, mis. "r2crypt:vps-backup" atau "b2crypt:vps-backup" (kosong = hanya di VPS)
REMOTE_KEEP_DAYS="${REMOTE_KEEP_DAYS:-30}"      # simpan N hari di tujuan luar
MIN_FREE_GB="${MIN_FREE_GB:-3}"               # batal bila sisa disk kurang dari ini
CONF="${VPS_BACKUP_CONF:-/etc/vps-backup.conf}"
if [[ -f "$CONF" ]]; then
  # File ini ikut dijalankan sebagai root: wajib milik root dan tidak bisa ditulis user lain.
  read -r owner mode < <(stat -c '%u %a' "$CONF")
  group_w=$(( (8#$mode >> 3) & 2 )); other_w=$(( 8#$mode & 2 ))
  if [[ "$owner" != 0 ]] || (( group_w || other_w )); then
    echo "$CONF harus milik root dan tidak bisa ditulis user lain (chmod 600)" >&2; exit 1
  fi
  # shellcheck source=/dev/null
  source "$CONF"
fi

STAMP="$(date +%F_%H%M)"
DEST="$BACKUP_ROOT/$STAMP"
LOG="$BACKUP_ROOT/backup.log"
mkdir -p "$BACKUP_ROOT"
chmod 700 "$BACKUP_ROOT"

log() { printf '%s %s\n' "$(date '+%F %T')" "$*" | tee -a "$LOG"; }
fail() { log "GAGAL: $*"; exit 1; }
trap 'fail "baris $LINENO: $BASH_COMMAND"' ERR

# Satu proses saja (cron + manual tidak bertabrakan).
exec 9>"$BACKUP_ROOT/.lock"
flock -n 9 || { log "Backup lain masih berjalan, dilewati."; exit 0; }

command -v docker >/dev/null || fail "docker tidak ditemukan"
free_gb=$(df -BG --output=avail "$BACKUP_ROOT" | tail -1 | tr -dc '0-9')
(( free_gb >= MIN_FREE_GB )) || fail "sisa disk ${free_gb} GB < ${MIN_FREE_GB} GB"

mkdir -p "$DEST"
chmod 700 "$DEST"
log "=== Mulai backup → $DEST"

excluded() { [[ -n "$EXCLUDE_CONTAINERS" && "$1" =~ $EXCLUDE_CONTAINERS ]]; }
is_postgres() { docker inspect -f '{{.Config.Image}}' "$1" | grep -qiE '(^|/)(postgres|postgis|timescale)'; }
is_redis()    { docker inspect -f '{{.Config.Image}}' "$1" | grep -qiE '(^|/)(redis|valkey|keydb)'; }

# ── 1. Database PostgreSQL ────────────────────────────────────────────────────────────
declare -A SKIP_SOURCES=()   # sumber mount (volume/folder) milik DB/Redis/dikecualikan → tidak di-tar
for c in $(docker ps --format '{{.Names}}'); do
  if excluded "$c" || is_postgres "$c" || is_redis "$c"; then
    while read -r src; do [[ -n "$src" ]] && SKIP_SOURCES["$src"]=1; done < <(
      docker inspect -f '{{range .Mounts}}{{if eq .Type "volume"}}{{.Name}}{{else}}{{.Source}}{{end}}{{"\n"}}{{end}}' "$c")
  fi
  excluded "$c" && { log "lewati (dikecualikan): $c"; continue; }
  is_postgres "$c" || continue
  [[ "$DB_DUMP" == 0 ]] && { log "db   $c: dilewati (DB_DUMP=0, dicadangkan tool lain)"; continue; }
  user=$(docker exec "$c" printenv POSTGRES_USER 2>/dev/null || true)
  user=${user:-postgres}
  out="$DEST/pg-$c.sql.gz"
  docker exec "$c" pg_dumpall -U "$user" --clean --if-exists | gzip -6 > "$out"
  gzip -t "$out"
  grep -q . < <(gunzip -c "$out" | head -c 100) || fail "dump kosong: $c"
  log "db   $c (user $user): $(du -h "$out" | cut -f1)"
done

# ── 2. Konfigurasi /docker ────────────────────────────────────────────────────────────
if [[ -d "$DOCKER_ROOT" ]]; then
  (cd "$DOCKER_ROOT" && find . -maxdepth 3 -type f \
      \( -name 'docker-compose*.y*ml' -o -name 'compose*.y*ml' -o -name '.env*' -o -name '*.conf' -o -name 'Dockerfile*' \) \
      -not -path '*/node_modules/*' -not -path '*/.git/*' -print0 \
    | tar --null -czf "$DEST/config-docker.tgz" -T -)
  log "conf $DOCKER_ROOT: $(tar tzf "$DEST/config-docker.tgz" | wc -l) file, $(du -h "$DEST/config-docker.tgz" | cut -f1)"
fi
crontab -l > "$DEST/crontab-root.txt" 2>/dev/null || true

# ── 3. Volume & folder data ───────────────────────────────────────────────────────────
declare -A DONE=()
for c in $(docker ps --format '{{.Names}}'); do
  excluded "$c" && continue
  while IFS='|' read -r type name src dst; do
    [[ -z "$type" ]] && continue
    key=${name:-$src}
    [[ -n "${SKIP_SOURCES[$key]:-}" || -n "${DONE[$key]:-}" ]] && continue
    case "$dst" in /var/run/docker.sock|/etc/localtime|/etc/timezone) continue ;; esac
    if [[ "$type" == "volume" ]]; then
      if [[ -n "$EXCLUDE_VOLUMES" && "$name" =~ $EXCLUDE_VOLUMES ]]; then
        log "lewati volume (EXCLUDE_VOLUMES): $name"; DONE["$key"]=1; continue
      fi
      safe=$(printf '%s' "$name" | tr -c 'A-Za-z0-9._-' '_')
      docker run --rm -v "$name":/v:ro -v "$DEST":/b alpine tar czf "/b/vol-$safe.tgz" -C /v .
      log "vol  $name ($c:$dst): $(du -h "$DEST/vol-$safe.tgz" | cut -f1)"
    elif [[ "$type" == "bind" && -d "$src" && "$src" != / && "$src" != /var/run* && "$src" != /etc* ]]; then
      # Hanya folder data di bawah /docker (kode sumber & node_modules dilewati).
      [[ "$src" == "$DOCKER_ROOT"/* ]] || continue
      # Akar repo kode (folder yang berisi .git) sudah ada di GitHub → lewati. Subfolder data di DALAM
      # repo (mis. web-app/uploads, web-app/content — biasanya di-.gitignore) tetap dicadangkan.
      top=$(git -C "$src" rev-parse --show-toplevel 2>/dev/null || true)
      if [[ -e "$src/.git" ]] || { [[ -n "$top" ]] && [[ "$(cd "$top" && pwd -P)" == "$(cd "$src" && pwd -P)" ]]; }; then
        log "lewati kode (ada di Git): $src ($c:$dst)"; DONE["$key"]=1; continue
      fi
      safe=$(printf '%s' "${src#"$DOCKER_ROOT"/}" | tr -c 'A-Za-z0-9._-' '_')
      tar czf "$DEST/bind-$safe.tgz" --exclude=node_modules --exclude=.git --exclude=.next \
        --exclude=dist --exclude=build --exclude=vendor --exclude=__pycache__ -C "$src" .
      log "dir  $src ($c:$dst): $(du -h "$DEST/bind-$safe.tgz" | cut -f1)"
    else
      continue
    fi
    DONE["$key"]=1
  done < <(docker inspect -f '{{range .Mounts}}{{.Type}}|{{.Name}}|{{.Source}}|{{.Destination}}{{"\n"}}{{end}}' "$c")
done

(cd "$DEST" && sha256sum ./* > SHA256SUMS)
log "total: $(du -sh "$DEST" | cut -f1)"

# ── 4. Bersihkan cadangan lama di VPS ─────────────────────────────────────────────────
find "$BACKUP_ROOT" -mindepth 1 -maxdepth 1 -type d -name '20*' -mtime +"$KEEP_DAYS" -print -exec rm -rf {} + | sed 's/^/hapus lama: /' | tee -a "$LOG" || true

# ── 5. Salin ke luar VPS ──────────────────────────────────────────────────────────────
if [[ -n "$RCLONE_REMOTE" ]]; then
  command -v rclone >/dev/null || fail "RCLONE_REMOTE diisi tetapi rclone belum terpasang"
  rclone copy "$DEST" "$RCLONE_REMOTE/$STAMP" --transfers 4 --retries 5 --log-level ERROR --log-file "$LOG"
  rclone check "$DEST" "$RCLONE_REMOTE/$STAMP" --one-way --log-level ERROR --log-file "$LOG" || fail "isi di tujuan luar tidak cocok"
  rclone delete "$RCLONE_REMOTE" --min-age "${REMOTE_KEEP_DAYS}d" --log-level ERROR --log-file "$LOG" || true
  rclone rmdirs "$RCLONE_REMOTE" --leave-root --log-level ERROR --log-file "$LOG" || true
  log "salin ke $RCLONE_REMOTE/$STAMP: OK"
  # Folder tambahan (mis. /root/backup-db hasil tool backup database lain): hanya file baru yang terkirim.
  for x in $EXTRA_DIRS; do
    [[ -d "$x" ]] || { log "PERINGATAN: EXTRA_DIRS $x tidak ada, dilewati"; continue; }
    name=$(basename "$x")
    rclone copy "$x" "$RCLONE_REMOTE/extra/$name" --transfers 4 --retries 5 --log-level ERROR --log-file "$LOG"
    rclone check "$x" "$RCLONE_REMOTE/extra/$name" --one-way --log-level ERROR --log-file "$LOG" || fail "isi extra/$name di tujuan luar tidak cocok"
    log "salin extra $x → $RCLONE_REMOTE/extra/$name: OK"
  done
else
  log "PERINGATAN: RCLONE_REMOTE kosong — cadangan hanya ada di VPS ini."
fi

log "=== Selesai"
