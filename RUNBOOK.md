# INVOPRO — Recovery Runbook (VPS Hangus / Mulai Dari Nol)

> Dibuat: 2026-08-25 · Panji. Dokumen ini menjawab: **"Kalau VPS mati/hangus,
> INVOPRO bagaimana?"** Jawaban: semua aset ada di 2 tempat — kode di PC
> (`C:/Users/USER/wipms`) + backup data harian di PC
> (`C:/Users/USER/wipms-backups/`). Rebuild = ±30 menit kerja + install.

## Apa yang diamankan & di mana

| Aset | Lokasi utama | Lokasi cadangan (off-site) |
|---|---|---|
| Kode aplikasi (BE+FE) | VPS `/opt/wipms` | **PC Panji** `C:/Users/USER/wipms` (git history penuh) |
| Database (PostgreSQL) | VPS `/opt/wipms/backups/wipms-*.sql.gz` (harian 02:00) | **PC Panji** `C:/Users/USER/wipms-backups/<tanggal>/` (harian 03:30) |
| Uploads (gambar/xlsx lampiran) | VPS `/opt/wipms/backend/uploads` | **PC Panji** `C:/Users/USER/wipms-backups/<tanggal>/uploads-*.tar.gz` |
| Konfigurasi rahasia (.env) | VPS `/opt/wipms/backend/.env` | **PC Panji** (deploy.sh + `.vps_creds.txt` saat deploy; tulis ulang manual) |

## Jadwal backup otomatis

- **02:00** (VPS, crontab): `pg_dump` → `/opt/wipms/backups/wipms-<ts>.sql.gz`, rotasi 14 hari
- **03:30** (PC Panji, Hermes cron `invopro-backup-offsite`): tarik dump DB + uploads → `C:/Users/USER/wipms-backups/<tanggal>/`, rotasi 14 hari
- Cek status: `cronjob(action='list')` di Hermes · log VPS: `tail /opt/wipms/backups/backup.log`

## Recovery — VPS baru (contoh Ubuntu 22.04, IP baru)

```bash
# 1) persiapan di VPS baru
apt update && apt install -y postgresql nginx nodejs npm git sshpass unzip certbot
# Node 20+: gunakan nodesource jika perlu

# 2) kode dari PC Panji (bukan build dari nol!)
cd / && git clone ... # atau: dari PC: scp -r C:/Users/USER/wipms root@IP:/opt/wipms
# pastikan backend/.env dibuat ulang (lihat template .env.example / tanya PEWE)

# 3) restore database dari backup terbaru di PC
#    (file: C:/Users/USER/wipms-backups/<tanggal>/wipms-*.sql.gz)
sudo -u postgres createdb wipms
gunzip -c wipms-20260825-*.sql.gz | sudo -u postgres psql -d wipms
# atau psql -h 127.0.0.1 -U wipms -d wipms < dump.sql (sesuai .env)

# 4) restore uploads
mkdir -p /opt/wipms/backend/uploads
tar xzf uploads-<tanggal>.tar.gz -C /opt/wipms/backend/

# 5) install dependensi + build + deploy (dari PC Panji, seperti biasa)
cd C:/Users/USER/wipms && bash deploy.sh be && bash deploy.sh fe

# 6) seed permission (cuma perm baru — seed.js idempotent untuk perms)
cd /opt/wipms/backend && node src/seed.js

# 7) nginx + SSL (pola certbot seperti setup awal) + restart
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
