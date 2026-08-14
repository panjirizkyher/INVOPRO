# INVOPRO — P-0 REPORT: Stabilisasi Baseline + Live-PostgreSQL Verification

**Tanggal:** 2026-08-14
**Branch:** `feature/backend-foundation`
**Status:** ✅ **DONE — baseline bersih, dual-driver green**

---

## 1. Ringkasan

P-0 menyelesaikan dua hal: (1) meng-commit seluruh pekerjaan yang belum masuk git (005E backend template engine, 005G part 2 async port, frontend Phase 4.x), dan (2) membuktikan suite berjalan di **PostgreSQL live** — bukan hanya SQLite.

Sebelum P-0, skill mencatat: *"005G part 2 code-complete, suite green 152/152 on SQLite, but live-Postgres verification PENDING — Do NOT claim PG-ready until the suite is green against a LIVE pg instance."* P-0 menutup gate itu.

## 2. Hasil Verifikasi (runtime, fresh)

| Gate | Hasil | Bukti |
|---|---|---|
| SQLite suite | ✅ 152/152 (10 files) | `npm test` exit 0 |
| PostgreSQL suite (live PG 17 lokal) | ✅ 152/152 (10 files) | `DB_DRIVER=pg ... npx vitest run --no-file-parallelism` exit 0 |
| HTTP E2E vs server PG (port 4200) | ✅ 10/10 | login → /auth/me → master data → create ticket 201 → claim → complete → kpi/me → by-task-type |
| Seed idempotency PG | ✅ 2x seed → 0 duplikat | master_status/warehouses/priorities dup count = 0 |
| Git baseline | ✅ bersih | 5 commit baru (aabeb51 → dafbc2b) |

## 3. Commit yang dibuat

| Commit | Isi |
|---|---|
| `aabeb51` | TASK 005E (backend): Template Engine config-driven + user routes + migrations/002 + seed-templates (sebelumnya UNCOMMITTED) |
| `2a75092` | TASK 005G part 2: async getDb() port repos/services/controllers/server/seed/tests |
| `10ac3ba` | Frontend Phase 4.x: auth guard, dashboard, tickets, productivity, leaderboard, reports, templates, team + design tokens |
| `9b22927` | chore: gitignore scratch/Lovable clone + deploy scripts + INVOPRO audit doc |
| `dafbc2b` | TASK 005G part 2 (PG verify): driver-aware fixtures + type parsers + idempotent seed |

## 4. Bug yang ditemukan & diperbaiki (semua dari verifikasi PG live)

### 4.1 Fixtures test SQLite-only (`INSERT OR IGNORE`) — KRITIS
`tests/fixtures.js` + `tests/prod-fixtures.js` menulis via `db.prepare('INSERT OR IGNORE ...')` — syntax SQLite-only. Di mode PG, data masuk ke file SQLite temp sedangkan app membaca PostgreSQL → **semua master data kosong di PG** → cascade: login 401, "Jenis pekerjaan tidak valid", import preview crash. Suite PG awal: **117 failed**.
**Fix:** rewrite driver-aware via `getDb()` adapter + helper `insertIgnore` (try/catch unique) — pola sama `src/seed.js`.

### 4.2 PG SERIAL sequence tidak reset oleh DELETE — KRITIS
SQLite `AUTOINCREMENT` otomatis reset saat DELETE; PG `BIGSERIAL` tidak. Setelah fixtures DELETE semua tabel, insert baru mulai dari id sequence lama → `duplicate key violates unique constraint "warehouses_pkey"` → 500 → `data.id` undefined cascade.
**Fix:** di `prod-fixtures.js` untuk driver pg: `SELECT setval(pg_get_serial_sequence('<t>','id'), 1, false)` untuk 27 tabel.
**Pitfall:** `role_permissions` TIDAK punya kolom `id` (composite PK) — `pg_get_serial_sequence` error → jangan masukkan ke daftar.

### 4.3 PG mengembalikan BIGINT/NUMERIC sebagai string
`COUNT(*)`, `SUM()`, `AVG()` di PG = `int8`/`numeric` → dikembalikan sebagai **string** (SQLite mengembalikan number). Semua assertion `toBe(1)` gagal dengan `'1'`.
**Fix:** `adapter.js` module scope: `pg.types.setTypeParser(20/21/23, parseInt)` + `setTypeParser(1700, parseFloat)`.

### 4.4 Vitest parallel file ≠ PG shared DB
SQLite: tiap file test dapat temp DB sendiri (setup.js). PG: semua file share satu database → file saling tabrakan DELETE/INSERT → flaky duplicate key.
**Fix:** jalankan suite PG dengan `npx vitest run --no-file-parallelism`.

### 4.5 `adapter.test.js` DDL AUTOINCREMENT SQLite-only
`CREATE TABLE ... AUTOINCREMENT` error di PG → seluruh suite failed.
**Fix:** guard `if (getDriver() !== 'sqlite') return;` di beforeAll + test driver-aware.

### 4.6 Seed tidak idempotent untuk master data (bug laten produksi!)
`src/seed.js` `def()` pakai `insertIgnore` yang hanya menangkap unique constraint — tapi `master_status`, `master_priorities`, `master_report_types`, `master_departments`, `master_task_types`, `warehouses` **tidak punya UNIQUE(name)** → seed dijalankan 2x = duplikat (terbukti: `master_status` 8 baris, `warehouses` 2×WH01). Di VPS, deploy ulang akan menggandakan master data.
**Fix:** `def()` → check-then-insert (`SELECT id FROM t WHERE name=?` sebelum INSERT); warehouses di-guard by code.

### 4.7 (Ditemukan E2E, bukan bug app) Nama resource master
URL `/master-data/task-type` → `UNKNOWN_RESOURCE`; yang benar `/master-data/task_type` (underscore). Ini kontrak API yang sudah benar — script E2E saya yang salah.

## 5. Pola verifikasi PG yang terbukti (reusable)

```bash
# 1. Setup (sekali): role + 2 database (prod-sim + test-isolated)
psql -U postgres -c "CREATE ROLE wipms LOGIN PASSWORD 'wipms' SUPERUSER"
psql -U postgres -c "CREATE DATABASE wipms OWNER wipms"      # seed + smoke
psql -U postgres -c "CREATE DATABASE wipms_test OWNER wipms" # suite

# 2. Migrate (idempotent) — WAJIB untuk kedua DB
DB_DRIVER=pg PGHOST=127.0.0.1 PGUSER=wipms PGPASSWORD=wipms PGDATABASE=wipms node src/db/migrate-pg.js

# 3. Seed PG (jangan lupa env prefix — seed menulis ke driver aktif)
DB_DRIVER=pg ... node src/seed.js

# 4. Suite vs PG (SERIAL! shared DB)
DB_DRIVER=pg ... npx vitest run --no-file-parallelism

# 5. HTTP smoke: server PG di port berbeda dari dev
DB_DRIVER=pg ... PORT=4200 node src/server.js
```

**Penting:** suite PG harus menargetkan database TERPISAH (`wipms_test`) dari data seed (`wipms`) — suite men-delete tabel.

## 6. Risiko sisa (diketahui, bukan blocker P-0)

- VPS PG (`38.103.171.45:5432`) belum ter-reach dari dev box — verifikasi di VPS asli tetap pending (bukan mock; lokal PG 17 = engine PG sungguhan). Flag ini konsisten dengan catatan skill sebelumnya.
- `seed-templates.js` (4 template Excel) belum diverifikasi live di PG path (suite test tidak menutup template engine E2E; verifikasi template dilakukan lewat script ad-hoc sesi 005E). Rekomendasi: test template engine masuk P-3 Report Center scope.

## 7. Next (menunggu GO Panji)

- **P-1 Rebrand WIPMS → INVOPRO** (app name, login screen sesuai screenshot Lovable, sidebar, header, tagline, favicon)
- **P-2 Auth & Settings** (Google OAuth, forgot password, settings CRUD)
- **P-3 Report Center** (backend report engine + UI)
- **P-4 Export Engine** (spec appendix: multi-sheet, summary/detail, grouping, naming INVOPRO_*)
- **P-5 KPI Composite** (weighted score, Quality component)
- **P-6 Admin Screens** (Audit Log, Import History, KPI Rules UI, dll)
- **P-7 Produksi** (Docker, HTTPS, backup, deploy VPS + custom domain)

---
*Dokumen ini hasil verifikasi nyata. Tidak ada data palsu; semua angka dari eksekusi suite/E2E yang sebenarnya.*
