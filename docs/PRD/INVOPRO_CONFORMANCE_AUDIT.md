# INVOPRO — PRD Conformance Audit (WIPMS → INVOPRO)

**Tanggal:** 2026-08-14
**Method:** audit-driven development (PRD §80 source-of-truth vs repo `C:/Users/USER/wipms`)
**Runtime evidence:** `npm test` → **Test Files 10 passed · Tests 152 passed (152)** (fresh, 2026-08-14)

---

## 0. Kondisi Repositori (Preflight)

| Item | Status |
|---|---|
| Backend | ✅ Node + Express, layered (routes → controllers → services → repositories → db) |
| Frontend | ✅ React 19 + Vite + TS SPA terpisah (`frontend/`, hash router, JWT) |
| Database | ⚠️ SQLite (dev) + async DB adapter + DDL Postgres (`migrations/001-init-pg.sql`, `002-template-engine.sql`) — **005G part 2 masih UNCOMMITTED (working tree kotor)** |
| Tests | ✅ 152/152 (10 files) |
| Git | ⚠️ Modified: `migrations/001-init-pg.sql`, `src/app.js`, `src/auth.js`, `src/config/database.js`, controllers, `src/db/adapter.js`, dll. → WIP async-port harus di-commit/stash dulu sebelum kerja INVOPRO |
| Deploy | ⚠️ Hanya `deploy/vps_ssh.py` — belum ada Docker / backup / HTTPS script |

**Verdict:** WIPMS adalah fondasi yang TEPAT untuk INVOPRO. Bukan rewrite. ~80–90% P0 sudah ada; PRD = rebrand + penutupan gap (Report Center, Export Engine, KPI composite, auth gaps, admin screens, produksi).

---

## 1. Entity Coverage Matrix (PRD §51 vs schema)

| PRD Entity | WIPMS | Catatan |
|---|---|---|
| users / roles / permissions / user_roles | ✅ | `users`, `roles`, `permissions`, `role_permissions` |
| warehouses / areas | ✅ | + zones/racks/bins/items (bonus) |
| task_types / priorities | ✅ | `master_task_types`, `master_priorities` (level Low–Critical) |
| tickets / ticket_comments / ticket_attachments / ticket_events | ✅ | `tickets`, `ticket_comments`, `ticket_images`, `ticket_history` |
| sla_rules | ✅ | `sla_config` (target_minutes, bonus/penalty) |
| productivity_rules / productivity_rule_versions | ✅ | `productivity_rules` (versioned: effective_from/to, snapshot) |
| productivity_records | ✅ | `productivity_transactions` (source_type TICKET/EXCEL_IMPORT, idempotent UNIQUE(source_type,source_id,is_void)) |
| kpi_rules / kpi_results | ✅ | per-metric target (POINTS/COMPLETION_RATE/SLA/AVGTIME) + snapshot cache |
| report_templates / versions | ✅ | `productivity_templates` + `productivity_template_mappings` + `productivity_template_validations` (005E, config-driven) |
| report_import_batches / rows / errors | ✅ | `import_jobs` + `import_errors` (preview → confirm atomic) |
| audit_logs | ✅ | `audit_logs` + `insertAudit` |
| notifications | ⚠️ | Tabel ada, **belum di-wire** ke service/controller mana pun |
| export_jobs (PRD export §19) | ❌ | Belum ada — export sinkron single-sheet |
| settings (PRD §45) | ⚠️ | Tabel `settings` + `config_history` ada, **belum ada route/service** |
| — | ➕ bonus | `daily_reports`, `master_departments`, `master_report_types`, `master_status` |

## 2. Prinsip & Rule Kritikal (PRD §74) — Conformance

| Rule | Status | Bukti |
|---|---|---|
| R1 Jangan dummy productivity engine | ✅ | `productivity_transactions` dari ticket (TICKET) + import (EXCEL_IMPORT) |
| R2 Jangan hard-code point di frontend | ✅ | frontend hanya render JSON; calc server-side (`domain/points.js` centi-point) |
| R3/R4 Jangan hard-code Excel template; config-driven | ✅ | `productivity_templates` + mappings + validations; engine switch hanya `source_shape` |
| R5 Pisah raw vs calculated | ✅ | tickets/import_jobs (fact) → transactions (calculated) → kpi_results (cache) |
| R6 Jangan hapus history saat rule berubah | ✅ | rule versioning + snapshot di transactions |
| R7/R8 Semua calc di backend | ✅ | `requirePerm` + service layer |
| R9 Permission server-side | ✅ | permission-based RBAC (bukan role-name), cache invalidate |
| R10 No mock setelah backend ada | ✅ | test pakai isolated DB |
| R12 Migration untuk schema change | ✅ | `migrations/001-init-pg.sql`, `002-template-engine.sql` |
| R13/R14 Password hash + no secrets | ✅ | bcrypt, JWT_SECRET fail-fast, `.env` gitignored |
| R15 Siap ratusan user | ⚠️ | Postgres target; 005G part 2 belum commit + belum live-verified |

## 3. Gap Utama (urut dampak)

### GAP-1 (P0) — Report Center backend + frontend ❌
PRD §38–40, §63. Backend **tidak punya report routes/service** (`src/routes/` tidak ada `report.routes.js`). Frontend `ReportsView.tsx` hanya redirect ke export URL. Yang wajib: filters kombinasi (date range, warehouse, area, PIC, task, status, priority, source), grouping (hari/minggu/bulan/user/task/warehouse/area), summary (total/done/overdue/avg durasi/point/%) + detail. **End-to-end missing.**

### GAP-2 (P0) — Export Engine → Report Export Engine (appendix PRD) ⚠️
Export ada (`export.service.js`, 8 entity, audit, read-only) tapi **jauh dari spec appendix**: single-sheet, tanpa summary/detail split, tanpa grouping-aware, nama file `export_<key>_<ts>.xlsx` (spec: `INVOPRO_Ticket_Report_...`), tanpa freeze panes/auto-filter/formatting pro, tanpa export_jobs async utk data besar, tanpa granular export permission per report type.

### GAP-3 (P0) — Auth: Google OAuth + Forgot Password ❌
PRD §6. Hanya email+password (`/auth/login`). Tidak ada route forgot-password, tidak ada Google OAuth. (Self-registration sudah benar ditutup ✅.)

### GAP-4 (P1) — KPI composite score (weighted) ❌
PRD §33–35. Ada per-metric target (POINTS/COMPLETION_RATE/SLA_ACHIEVEMENT/AVG_TIME) tapi **tidak ada composite KPI score** (mis. Productivity 50% + SLA 30% + Quality 20%), **tidak ada komponen Quality**, bobot tidak configurable sebagai satu skor final. Leaderboard pakai PRODUCTIVITY_POINTS saja.

### GAP-5 (P0) — Settings admin ❌
PRD §45. Tabel `settings` ada, **tidak ada route/service/UI**. Application name, logo, timezone (Asia/Jakarta default), date format, dst.

### GAP-6 (P1) — Admin screens ❌
Audit Log UI (backend ✅, UI ❌), Import History/Result UI (partial), KPI Rules UI, Productivity Rules UI (backend ada), Settings UI (stub `<div>Settings</div>` di `App.tsx`).

### GAP-7 (P1) — Screen "Tugas Tersedia" & "Tugas Saya" ⚠️
Ada sebagai tabs di `TicketsView` (All/Available/Mine) — PRD §15–16 minta halaman terpisah dgn filter lengkap (overdue, priority, task type, date).

### GAP-8 (P2) — Notifications wiring ⚠️
Tabel ada; in-app notification (ticket assigned/claimed/overdue/import done) belum dibuat. PRD izinkan MVP in-app.

### GAP-9 (P0 produksi) — PostgreSQL completion + Docker + Backup ❌
005G part 2 (async port) uncommitted, live-PG verification pending. Belum ada `docker-compose` (frontend/backend/postgres/nginx), belum ada backup otomatis + retention + restore procedure (PRD §56–58).

### GAP-10 (P0) — Rebrand WIPMS → INVOPRO ⚠️
PRD §71 eksplisit mengizinkan perubahan nama aplikasi WIPMS→INVOPRO + logo/tagline + teks. Login screen + sidebar + header masih WIPMS.

## 4. Yang SUDAH Sesuai (jangan diutak-atik)
- **6 role seed PERSIS PRD §5**: super_user, admin, leader, supervisor, inventory_staff, warehouse_user ✅
- Format ticket `WIP-YYYYMMDD-XXXX` persis PRD §13 ✅
- Claim race handling (guarded UPDATE) ✅
- Template engine config-driven (tambah template baru tanpa ubah core) ✅
- Import flow: upload → preview (no commit) → confirm atomic → audit ✅
- Duplicate protection (UNIQUE(source_type, source_id, is_void)) ✅
- SLA engine (`sla_config`, target_minutes, bonus/penalty) ✅
- Master data generik + granular RBAC (`master:{res}:view|create|update|delete`, `import:*`, `export:*`) ✅
- API versioning + envelope `{success,data}` (PRD §64) ✅
- Visual: navy sidebar / orange accent / design tokens (oklch) sesuai PRD §4 ✅

## 5. Roadmap Usulan (INVOPRO phases — menunggu GO Panji)

| Phase | Isi | Gap |
|---|---|---|
| **P-0 Stabilisasi** | Commit/stash 005G part 2 → live-PG verify → baseline hijau | GAP-9 (sebagian) |
| **P-1 Rebrand** | WIPMS→INVOPRO (app name, login, sidebar, header, tagline, favicon) | GAP-10 |
| **P-2 Auth & Settings** | Google OAuth, forgot password, settings CRUD (app name/logo/timezone/date format) | GAP-3, GAP-5 |
| **P-3 Report Center** | Backend report engine (filter/grouping/aggregation) + frontend Report Center + Report Detail | GAP-1 |
| **P-4 Export Engine** | Upgrade ke spec appendix: multi-sheet, summary/detail, grouping-aware, naming INVOPRO_*, formatting pro, export_jobs, permission granular | GAP-2 |
| **P-5 KPI Composite** | Weighted score (configurable), komponen Quality, recalculation, leaderboard composite | GAP-4 |
| **P-6 Admin Screens** | Audit Log UI, Import History/Result, KPI Rules UI, Productivity Rules UI, Tugas Tersedia/Saya standalone | GAP-6, GAP-7, GAP-8 |
| **P-7 Produksi** | Docker (frontend/backend/postgres/nginx), HTTPS, backup otomatis + retention, deploy VPS + custom domain | GAP-9 |

Setiap phase: BUILD → TEST → fresh runtime verification → PHASE REPORT → **HARD STOP untuk review Panji** (sesuai gaya kerja).

---
*Dokumen ini adalah hasil audit. Belum ada kode yang diubah. VCS head unmoved (kecuali WIP 005G part 2 yang memang sudah kotor sebelumnya).*
