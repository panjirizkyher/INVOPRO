#!/usr/bin/env bash
# =============================================================================
# INVOPRO — backup OFF-SITE harian (VPS -> PC Panji)
#
# Menarik dari VPS:
#   - dump DB terbaru (wipms-*.sql.gz)
#   - uploads (gambar lampiran) dalam zip
# ke C:/Users/USER/wipms-backups/<tanggal>/  — rotasi 14 hari.
#
# Dipasang sbg cron Hermes harian (no_agent) di PC Panji.
# =============================================================================
set -euo pipefail

VPS="root@38.103.171.45"
VPS_PASS="${VPS_PASS:-}"   # dari env (jangan hardcode di file ini)
VPS_BACKUP_DIR="/opt/wipms/backups"
LOCAL_ROOT="C:/Users/USER/wipms-backups"
TS="$(date +%Y%m%d)"
DEST="$LOCAL_ROOT/$TS"

[ -z "$VPS_PASS" ] && { echo "ERROR: VPS_PASS belum di-set"; exit 1; }
export SSHPASS="$VPS_PASS"

mkdir -p "$DEST"

# 1) dump DB terbaru dari VPS
LATEST_DUMP=$(sshpass -e ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o PreferredAuthentications=password -o PubkeyAuthentication=no "$VPS" \
  "ls -t $VPS_BACKUP_DIR/wipms-*.sql.gz | head -1" 2>/dev/null | tr -d '\r')
if [ -z "$LATEST_DUMP" ]; then
  echo "ERROR: tidak ada dump di VPS ($VPS_BACKUP_DIR/wipms-*.sql.gz)"
  exit 1
fi
sshpass -e scp -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o PreferredAuthentications=password -o PubkeyAuthentication=no \
  "$VPS:$LATEST_DUMP" "$DEST/" 2>/dev/null
DUMP_FILE="$(basename "$LATEST_DUMP")"

# 2) uploads (tar.gz di VPS, tarik, hapus sementara) — zip tak selalu ada
ZIP_NAME="uploads-$TS.tar.gz"
sshpass -e ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o PreferredAuthentications=password -o PubkeyAuthentication=no "$VPS" \
  "cd /opt/wipms/backend && tar czf /tmp/$ZIP_NAME uploads && ls -la /tmp/$ZIP_NAME" 2>/dev/null | tail -1
sshpass -e scp -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o PreferredAuthentications=password -o PubkeyAuthentication=no \
  "$VPS:/tmp/$ZIP_NAME" "$DEST/" 2>/dev/null
sshpass -e ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o PreferredAuthentications=password -o PubkeyAuthentication=no "$VPS" \
  "rm -f /tmp/$ZIP_NAME" 2>/dev/null || true

# 3) rotasi lokal: hapus folder > 14 hari
find "$LOCAL_ROOT" -maxdepth 1 -type d -name '20*' -mtime +14 -exec rm -rf {} + 2>/dev/null || true

# 4) laporan
DUMP_SIZE=$(du -h "$DEST/$DUMP_FILE" | cut -f1)
ZIP_SIZE=$(du -h "$DEST/$ZIP_NAME" | cut -f1)
COUNT=$(ls "$DEST" | wc -l)
echo "OK offsite $TS: $DUMP_FILE ($DUMP_SIZE) + $ZIP_NAME ($ZIP_SIZE) -> $DEST ($COUNT file)"
