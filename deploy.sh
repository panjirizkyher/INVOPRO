#!/bin/bash
# INVOPRO deploy script — VPS Ubuntu 22.04 (38.103.171.45)
# Usage: bash deploy.sh [fe|be|all]
# Requires: C:/Users/USER/.vps_creds.txt (format: IP / user= / password=), dihapus setelah pakai.
set -e
VPS_USER=$(grep -P '^user=' C:/Users/USER/.vps_creds.txt | cut -f2)
VPS_PASS=$(grep -P '^password=' C:/Users/USER/.vps_creds.txt | cut -f2)
VPS_IP=$(head -1 C:/Users/USER/.vps_creds.txt)
export SSHPASS="$VPS_PASS"
SSH="sshpass -e ssh -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o PreferredAuthentications=password -o PubkeyAuthentication=no ${VPS_USER}@${VPS_IP}"
SCP="sshpass -e scp -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o PreferredAuthentications=password -o PubkeyAuthentication=no"

deploy_be() {
  echo "== BACKEND =="
  cd C:/Users/USER/wipms/backend
  tar czf /tmp/invopro-be.tar.gz --exclude=node_modules --exclude=wipms.db --exclude=.env -C C:/Users/USER/wipms backend
  $SCP /tmp/invopro-be.tar.gz ${VPS_USER}@${VPS_IP}:/tmp/
  $SSH 'bash -s' <<'EOF'
cd /opt/wipms
cp backend/.env /tmp/wipms.env.bak 2>/dev/null || true
rm -rf backend
tar xzf /tmp/invopro-be.tar.gz -C /opt/wipms
cp /tmp/wipms.env.bak backend/.env
cd backend
npm install --production --no-audit --no-fund 2>&1 | tail -1
export PGHOST=127.0.0.1 PGPORT=5432 PGUSER=wipms PGPASSWORD=$(grep PGPASSWORD .env | cut -d= -f2) PGDATABASE=wipms
node src/db/migrate-pg.js 2>&1 | tail -1
systemctl restart invopro-api
sleep 2
systemctl is-active invopro-api
curl -s http://127.0.0.1:4000/api/v1/health | head -c 60
EOF
}

deploy_fe() {
  echo "== FRONTEND =="
  cd C:/Users/USER/wipms/frontend
  VITE_API_BASE=/api/v1 npm run build 2>&1 | tail -1
  tar czf /tmp/invopro-fe.tar.gz -C dist .
  $SCP /tmp/invopro-fe.tar.gz ${VPS_USER}@${VPS_IP}:/tmp/
  $SSH 'bash -s' <<'EOF'
rm -rf /var/www/invopro/*
tar xzf /tmp/invopro-fe.tar.gz -C /var/www/invopro
nginx -t 2>&1 | tail -1
systemctl reload nginx
curl -s -o /dev/null -w "FE: %{http_code}\n" http://127.0.0.1/
curl -s http://127.0.0.1/api/v1/health | head -c 40
EOF
}

case "${1:-all}" in
  be) deploy_be ;;
  fe) deploy_fe ;;
  all) deploy_be; deploy_fe ;;
esac
echo "== DONE =="
