# HOSTING_READINESS_AUDIT.md

**Target:** Pindahkan WIPMS (Node.js/Express + PostgreSQL) dari Windows/VPS lokal ke hosting production.
**Hosting yang dibeli:** Jagoan Hosting — Cloud Hosting NextGen, plan **SUPERSTAR**, cPanel.
**Domain:** `guardianinventory.my.id`
**Audit tanggal:** 2026-08-10
**Status:** ⚠️ PARTIAL — ada 2 BLOCKER yang harus dikonfirmasi sebelum deployment.

---

## 1. Hosting capability

| Item | Nilai (terverifikasi) | Sumber |
|------|----------------------|--------|
| Provider | Jagoan Hosting | screenshot portal |
| Produk | Cloud Hosting NextGen – SUPERSTAR | screenshot kartu cPanel |
| Control panel | cPanel 136.0.33 | screenshot cPanel |
| Server name | `fortune.jagoanhosting.id` | screenshot |
| Lokasi server | Indonesia | screenshot |
| IP (internal) | `10.150.1.78` | screenshot |
| Nameserver | `best` / `one` / `great`.jagoanhosting.com | screenshot |
| Domain terikat | `guardianinventory.my.id` | screenshot |

**Resource plan SUPERSTAR (per WHTop/provider listing):**
- Disk: 15 GB SSD
- CPU: **2 core**
- RAM: **1 GB**
- Bandwidth: unmetered

> ⚠️ **Resource sangat kecil untuk target 1000 concurrent users.** 1 GB RAM total (Node + PostgreSQL + OS) akan OOM di beban tinggi. Lihat §8 Risks.

---

## 2. Node.js capability

| Item | Status | Catatan |
|------|--------|---------|
| Node.js app didukung | ✅ YA | Tutorial resmi Jagoan: "Cara Upload Project Node.js ke cPanel Hosting" via cPanel *Application Manager* (EasyApache Node.js) |
| Persistent process | ✅ (cPanel manages) | App jalan di port internal, reverse-proxy via Apache |
| Startup command | `npm start` → `node src/server.js` | sudah ada di `package.json` (`"start": "node src/server.js"`) |
| Build step | `npm install` + (frontend) `npm run build` | perlu dijalankan di environment |
| Version | ❓ tergantung server | EasyApache biasanya Node 18/20. **HARUS dikonfirmasi** (jalankan `node -v` di cPanel Terminal/SSH) |

**Catatan:** aplikasi WIPMS butuh Node 18+ (pakai ESM `import`, `better-sqlite3@11`, `pg@8`). Pastikan versi ≥ 18.

---

## 3. PostgreSQL connectivity

| Item | Status | Catatan |
|------|--------|---------|
| PostgreSQL di shared cPanel | ❓ **UNVERIFIED / KEMUNGKINAN TIDAK ADA** | cPanel shared umumnya hanya MySQL/MariaDB. Jagoan mendokumentasikan PostgreSQL hanya di **VPS** (Easy Panel), bukan shared SUPERSTAR |
| MySQL/MariaDB | ✅ (standard shared) | ada, tapi **TIDAK BOLEH dipakai** (RULE 2: jangan ganti PostgreSQL) |
| External PostgreSQL | ❓ butuh tes koneksi keluar | `pg` connect ke managed PG eksternal (Neon/Supabase) via TCP 5432 — shared hosting sering **blokir outbound** non-standard port |

> 🚩 **BLOCKER #1 — PostgreSQL.** WIPMS wajib PostgreSQL (RULE 2 + RULE 3). Shared SUPERSTAR kemungkinan besar **tidak** menyediakan PostgreSQL. Harus dikonfirmasi lewat cPanel (menu *Databases* → ada "PostgreSQL Databases" atau cuma "MySQL® Databases"?).
>
> **Jika tidak ada PostgreSQL di shared:** opsi yang masih patuh RULE:
> - (A) Upgrade ke **Jagoan VPS** (ada PostgreSQL via Easy Panel) — tapi ini VPS, bukan "hosting" yang dibeli.
> - (B) Pakai **external managed PostgreSQL** (Neon / Supabase / Railway) dan pastikan shared hosting mengizinkan outbound ke port 5432 / 443 (Neon pakai 5432, Supabase 5432/6543). Butuh tes konektivitas.

---

## 4. Environment variables

Backend `src/config/index.js` sudah env-driven (fail-fast, tidak hardcode secret). Yang dibutuhkan production:

| Var | Wajib | Keterangan |
|-----|-------|-----------|
| `NODE_ENV` | ✅ | `production` |
| `PORT` | ✅ | cPanel Node app port (biasanya 3000/internal, di-proxy Apache) |
| `DB_DRIVER` | ✅ | `pg` |
| `PGHOST` / `PGPORT` / `PGDATABASE` / `PGUSER` / `PGPASSWORD` | ✅ | kredensial PG (dari provider PG) |
| `JWT_SECRET` | ✅ | ≥16 char, **jangan commit** |
| `CORS_ORIGINS` | ✅ | `https://guardianinventory.my.id` (bukan `*`) |
| `PGPOOL_MAX` | ⚠️ | default 10 (masuk akal); jangan 1000 |
| `PGSSL` | ⚠️ | `true` jika provider PG butuh SSL |
| `UPLOAD_MAX_BYTES` | ⚠️ | harus **10485760** (10 MB) — saat ini default 5 MB (lihat §9) |
| `VITE_API_BASE` | ✅ (frontend) | `/api/v1` (same-domain) atau `https://guardianinventory.my.id/api/v1` |

`.env` **dilarang di-commit** (sudah ada `.gitignore`? harus dipastikan).

---

## 5. SSL

| Item | Status |
|------|--------|
| Free SSL (cPanel) | ✅ ada menu "Free SSL" di sidebar cPanel |
| HTTPS domain | ✅ bisa diaktifkan untuk `guardianinventory.my.id` |
| HSTS / secure headers | ❌ belum — butuh `helmet` (lihat §9) |

---

## 6. File storage

| Item | Status | Risiko |
|------|--------|--------|
| Filesystem persistent | ✅ (home directory shared hosting) | — |
| Upload temp (`uploads/`) | ⚠️ lokal | Jika hosting multi-instance/cloud-node, preview→confirm bisa beda instance → gagal. Plan SUPERSTAR tampak single-instance (aman), tapi **belum diverifikasi** |
| Public web root | `public_html` | jangan taruh upload di sana (RULE 10) |
| Excel permanen | ❌ jangan simpan permanen di fs produksi | import flow pakai temp lalu proses |

---

## 7. Deployment

| Item | Status | Catatan |
|------|--------|---------|
| Git deployment | ⚠️ cPanel punya Git Version Control | bisa pull repo |
| SSH | ✅ (cPanel Terminal/SSH Access) | untuk `npm install`, migrate, seed |
| Node app register | ✅ cPanel Application Manager | set startup `npm start` |
| Reverse proxy | ✅ Apache (otomatis) | domain → Node port |
| Frontend build | `npm run build` → `dist/` | taruh di `public_html` atau serve via backend static (server.js sudah serve `../frontend/dist`) |

---

## 8. Resource limits & Risks

🚩 **RISK #1 — Underprovisioned untuk 1000 concurrent.**
Plan SUPERSTAR = **1 GB RAM, 2 CPU**. Node.js + PostgreSQL + OS di 1 GB akan OOM pada beban tinggi. 1000 concurrent users (RULE: bukan 1000 koneksi DB) tetap butuh:
- PostgreSQL pool 10–30 koneksi (OK secara pool)
- tapi 1 GB RAM total tidak cukup untuk PG buffer + Node heap di 1000 req/sec.

**Rekomendasi:** naik plan (VPS atau shared lebih tinggi RAM ≥4 GB) **ATAU** revisi target concurrency ke angka realistis (misal 100–250 concurrent) sampai load test membuktikan.

🚩 **RISK #2 — PostgreSQL tidak tersedia di shared (BLOCKER #1).**

🚩 **RISK #3 — Helmet/CORS belum ada** (server.js pakai `cors()` terbuka + tanpa helmet). Harus diperbaiki sebelum prod.

🚩 **RISK #4 — Ticket number race** (`ticketNo()` COUNT+1 tanpa lock) → duplicate di 1000 concurrent. Perlu sequence/advisory lock di PG.

🚩 **RISK #5 — Graceful shutdown** belum ada (SIGTERM/SIGINT + pool end).

🚩 **RISK #6 — Export masih CSV** (bukan ExcelJS + perm `export:*` per checklist 005D/011). Perlu audit 005D.

---

## 9. Code gaps found (relevant to hosting/prod)

| Area | Temuan | Severity |
|------|--------|----------|
| `helmet` | tidak ada di `package.json` | 🔴 HIGH |
| CORS | `app.use(cors())` terbuka semua origin | 🔴 HIGH |
| Upload limit | `UPLOAD_MAX_BYTES` default 5 MB, butuh 10 MB (005C) | 🟠 MED |
| Ticket no | race condition di `ticketNo()` | 🔴 HIGH |
| Graceful shutdown | tidak ada handler | 🟠 MED |
| PG pool SSL/timeout | `new Pool` tanpa `ssl`/`connectionTimeoutMillis` | 🟡 LOW |
| `/health/db` | belum ada | 🟡 LOW |
| Export | CSV, bukan ExcelJS + perm `export:*` | 🟠 MED |

(Detail lengkap ada di `POSTGRES_PORTING_STATUS.md` + akan masuk `DEPLOYMENT.md`.)

---

## 10. Recommendation

**JANGAN deploy sebelum 2 blocker dikonfirmasi:**

1. **BLOCKER #1 (PostgreSQL):** Cek cPanel → menu *Databases*. Ada "PostgreSQL Databases"/wizard?
   - Jika **ADA** → lanjut migrate ke PG di shared.
   - Jika **TIDAK** → pakai external managed PG (Neon/Supabase) dengan tes outbound, **ATAU** upgrade ke Jagoan VPS.

2. **BLOCKER #2 (Resource):** Plan SUPERSTAR (1 GB RAM) tidak cukup untuk 1000 concurrent. Naik plan RAM ≥4 GB, atau set target concurrency realistis dulu.

**Setelah blocker cleared:**
- Pasang `helmet`, perbaiki CORS allowlist.
- Fix upload 10 MB, ticket-no race, graceful shutdown.
- `DB_DRIVER=pg`, migrate `001-init-pg.sql`, seed idempoten 2x.
- Frontend `VITE_API_BASE=/api/v1`, `npm run build`.
- Smoke test + (staging) load test 100→1000.

**Tidak ada yang di-coding/di-deploy pada audit ini. Menunggu approval + jawaban BLOCKER #1.**
