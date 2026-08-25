#!/usr/bin/env bash
# =============================================================================
# INVOPRO — backup otomatis database (Panji, prioritas keamanan data)
#
# Mendukung 2 driver:
#   - PostgreSQL (produksi VPS): pg_dump -> .sql.gz
#   - SQLite (dev lokal):        copy file .db -> .db.gz
#
# Rotasi: hapus backup lebih tua dari BACKUP_RETENTION_DAYS (default 14).
# Log:  BACKUP_DIR/backup.log (baris terakhir = status terbaru)
#
# Usage:
#   BACKUP_DIR=/opt/wipms/backups bash scripts/backup.sh
#   (di VPS dipasang di crontab: 0 2 * * * — tiap hari 02:00 server time)
# =============================================================================
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/opt/wipms/backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
DRIVER="${DB_DRIVER:-sqlite}"
TS="$(date +%Y%m%d-%H%M%S)"
LOG_FILE="$BACKUP_DIR/backup.log"

mkdir -p "$BACKUP_DIR"
log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" >> "$LOG_FILE"; }

log "=== mulai backup ($DRIVER) ==="

if [ "$DRIVER" = "pg" ]; then
  # ---- PostgreSQL (produksi) ----
  PGHOST="${PGHOST:-127.0.0.1}"
  PGUSER="${PGUSER:-wipms}"
  PGDATABASE="${PGDATABASE:-wipms}"
  # password dari env (PGPASSWORD di .env produksi / heredoc saat pasang cron)
  OUT="$BACKUP_DIR/wipms-${TS}.sql.gz"
  if ! pg_dump -h "$PGHOST" -U "$PGUSER" -d "$PGDATABASE" --no-owner --no-privileges | gzip > "$OUT"; then
    log "GAGAL: pg_dump $PGDATABASE -> $OUT"
    rm -f "$OUT"
    exit 1
  fi
else
  # ---- SQLite (dev) ----
  DB_FILE="${SQLITE_DB:-}"
  if [ -z "$DB_FILE" ] || [ ! -f "$DB_FILE" ]; then
    DB_FILE="$(find . -maxdepth 3 -name '*.db' 2>/dev/null | head -1 || true)"
  fi
  if [ -z "$DB_FILE" ] || [ ! -f "$DB_FILE" ]; then
    log "GAGAL: file SQLite tidak ditemukan (cari *.db di ./data atau ./)"
    exit 1
  fi
  OUT="$BACKUP_DIR/wipms-${TS}.db.gz"
  gzip -c "$DB_FILE" > "$OUT"
fi

# rotasi: hapus backup lebih tua dari RETENTION_DAYS
OLD_COUNT="$(find "$BACKUP_DIR" -maxdepth 1 \( -name 'wipms-*.gz' \) -mtime +"$RETENTION_DAYS" | wc -l)"
if [ "$OLD_COUNT" -gt 0 ]; then
  find "$BACKUP_DIR" -maxdepth 1 -name 'wipms-*.gz' -mtime +"$RETENTION_DAYS" -delete
fi

SIZE="$(du -h "$OUT" | cut -f1)"
log "OK: $OUT ($SIZE) — hapus $OLD_COUNT backup lama (retensi ${RETENTION_DAYS} hari)"
echo "$OUT"
