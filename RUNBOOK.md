# INVOPRO — Recovery Runbook (VPS Hangus / Mulai Dari Nol)

> Dibuat: 2026-08-25 · Panji. Dokumen ini menjawab: **"Kalau VPS mati/hangus,
> INVOPRO bagaimana?"** Jawaban: kode aman di **GitHub** (`panjirizkyher/INVOPRO`,
> private) + backup data harian di PC (`C:/Users/USER/wipms-backups/`).
> Rebuild = beli server baru → clone repo → deploy → restore DB (±30 menit).

## Apa yang diamankan & di mana

| Aset | Lokasi utama | Lokasi cadangan |
|---|---|---|
| Kode aplikasi (BE+FE) | VPS `/opt/wipms` | **GitHub private** `panjirizkyher/INVOPRO` (branch `main`) + PC Panji `C:/Users/USER/wipms` |
| Database (PostgreSQL) | VPS `/opt/wipms/backups/wipms-*.sql.gz` (harian 02:00) | **PC Panji** `C:/Users/USER/wipms-backups/<tanggal>/` (harian 03:30) + **GitHub** `backups/db/wipms-latest.sql.gz` (harian 03:30) |
| Uploads (gambar/xlsx lampiran) | VPS `/opt/wipms/backend/uploads` | **PC Panji** `C:/Users/USER/wipms-backups/<tanggal>/uploads-*.tar.gz` |
| Konfigurasi rahasia (.env) | VPS `/opt/wipms/backend/.env` | PC Panji (tulis ulang dari `.env.example` — jangan commit!) |

## Jadwal backup otomatis

- **02:00** (VPS, crontab): `pg_dump` → `/opt/wipms/backups/wipms-<ts>.sql.gz`, rotasi 14 hari
- **03:30** (PC Panji, Hermes cron `invopro-backup-offsite`): tarik dump DB + uploads → `C:/Users/USER/wipms-backups/<tanggal>/`, rotasi 14 hari
- **Kode** → GitHub: push manual saat fitur selesai (deploy dari PC)

## Recovery — VPS baru (contoh Ubuntu 22.04, IP baru)

```bash
# 0) versi runtime (lihat juga .nvmrc di repo)
#    Node v20 (produksi pakai v20.20.2) — gunakan nodesource bila perlu

# 1) persiapan di VPS baru
apt update && apt install -y postgresql nginx nodejs npm git unzip certbot

# 2) kode dari GitHub (BUKAN build dari nol!)
git clone https://github.com/panjirizkyher/INVOPRO.git /opt/wipms
# (repo private — perlu token/PAT dengan scope repo utk clone)

# 3) buat .env dari template (backend/.env.example) + isi DB creds

# 4) restore database dari backup terbaru (di repo: backups/db/wipms-latest.sql.gz)
sudo -u postgres createdb wipms
gunzip -c backups/db/wipms-latest.sql.gz | sudo -u postgres psql -d wipms

# 5) restore uploads (opsional — dari PC Panji bila ada)
mkdir -p /opt/wipms/backend/uploads
tar xzf uploads-<tanggal>.tar.gz -C /opt/wipms/backend/

# 6) install dependensi (lockfile = versi persis) + build
cd /opt/wipms/backend && npm ci && cd ../frontend && npm ci && npm run build

# 7) seed permission (perm baru — seed.js idempotent utk perms)
cd /opt/wipms/backend && node src/seed.js

# 8) systemd service (template: docs/invopro-api.service)
cp /opt/wipms/docs/invopro-api.service /etc/systemd/system/
systemctl daemon-reload && systemctl enable --now invopro-api

# 9) nginx (template: docs/nginx-invopro.conf — ganti domain, tambah SSL)
cp /opt/wipms/docs/nginx-invopro.conf /etc/nginx/sites-enabled/invopro
nginx -t && systemctl reload nginx
certbot --nginx -d guardianinventory.my.id -d www.guardianinventory.my.id

# 10) verifikasi
curl https://guardianinventory.my.id/api/v1/health   # {"success":true,...}
```

## Verifikasi setelah restore

- [ ] Login `su@wipms.com` → data tiket/SLA/KPI tampil
- [ ] `SELECT COUNT(*) FROM users` di DB restore ≈ jumlah user aktif
- [ ] Lampiran gambar di ticket lama tampil (uploads ter-restore)
- [ ] Chat history personal + forum tampil
- [ ] Backup harian baru berjalan (cek backup.log)

## Kapan harus pakai runbook ini

- VPS mati total / provider hilang / disk rusak
- Akun VPS terkunci selamanya (fail2ban parah / password hilang total)
- Migrasi provider (pindah VPS) — prosedur sama, tinggal jalankan
