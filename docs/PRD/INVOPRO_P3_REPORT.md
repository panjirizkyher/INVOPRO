# INVOPRO — P-3 REPORT: Report Center

**Tanggal:** 2026-08-14 · Commit `314c6a7`
**Status:** ✅ **DONE — Report Center backend + frontend, dual-driver green**

---

## 1. Ringkasan

P-3 membangun **Report Center** (PRD §38–40, GAP-1 — gap P0 terbesar). Sebelumnya backend **tidak punya report routes sama sekali** dan frontend `ReportsView` hanya daftar tombol export. Sekarang: filter lengkap + grouping + summary + detail, semua aggregasi **server-side** (PRD §60, §63).

## 2. Verifikasi (runtime)

| Gate | Hasil |
|---|---|
| Report unit/integration tests | ✅ **10/10** |
| Backend suite SQLite | ✅ **162/162** (11 files) |
| Backend suite PostgreSQL | ✅ **162/162** |
| Frontend vitest | ✅ 25/25 |
| Build | ✅ `tsc + vite build` hijau |
| HTTP live | ✅ summary per hari (7 tickets, 92 pts), group=task, detail join lengkap |
| Browser `:5173/#/reports` | ✅ render penuh: filter panel, 7 summary cards, grouped table, detail table + badges |

## 3. Backend (baru)

| File | Isi |
|---|---|
| `src/repositories/report.repository.js` | `summary()` (grouped aggregates: total/done/overdue SLA/avg duration/points/quantity + totals), `detail()` (paginated + SLA status + points), `buildWhere()` (9 filter types, all parameterized), `resolveGroup()` (whitelist, fail-closed → day) |
| `src/services/report.service.js` | normalize + validasi filter, pagination cap (limit ≤ 200) |
| `src/controllers/report.controller.js` | thin |
| `src/routes/report.routes.js` | `GET /reports/summary`, `GET /reports/detail` — RBAC `report:view` |
| `tests/report.test.js` | 10 test: aggregation, group=task, date filter, user filter, pagination, fail-closed group injection (`group=hack; DROP TABLE` → day), search, HTTP 200, RBAC 403 |

## 4. Frontend

`ReportsView.tsx` di-rewrite: filter panel (Dari/Sampai, Warehouse, Area, Jenis Task, Status, Prioritas, PIC, Cari, **Kelompokkan** 9 opsi), tombol Filter + Reset, 7 summary cards (Total, Done, Overdue SLA, Rata-rata Waktu, Point, Kepatuhan SLA, Kuantitas), tabel summary per group, tabel detail (No. Ticket, Task, PIC, Status/Priority/SLA badges, Qty, Durasi, Point). Zero agregasi di React.

## 5. Bug tambahan yang ditemukan & diperbaiki

1. **`t.is_within_sla` & `t.claimed_at` tidak ada di tabel tickets** — kolom benar: SLA di `productivity_transactions.is_within_sla`, timestamp di `start_time/finish_time/updated_at`. (Pelajaran: verifikasi runtime sebelum bangun UI.)
2. **Row duplikat di detail** — LEFT JOIN ke transactions menghasilkan 2 baris per ticket yang punya 2 transactions → diganti **scalar subqueries**.
3. **KPI `resolveKpiRule` non-deterministik** (flake di PG test 16) — semua test rule pakai `effective_from` identik → tie-break tergantung urutan row DB. Fix: **latest effective_from, tie-break newest id**.

## 6. Catatan jujur

- `sla_status = null` pada ticket lama (data dev dibuat sebelum kolom SLA) — data baru terisi normal.
- Dropdown master (Warehouse/Task/Status/Priority) tampak duplikat di dev — efek DB `wipms` yang di-seed sebelum fix idempotent P-0; DB produksi bersih.
- Export Excel dari Report Center (PRD appendix) belum termasuk P-3 — masuk **P-4 Export Engine**.

## 7. Next (menunggu GO)

- **P-4 Export Engine** (multi-sheet, summary/detail, grouping-aware, naming INVOPRO_*, export jobs)
- **P-7 Produksi** (Docker, Nginx, HTTPS, backup, deploy VPS — kunci "ribuan user")
- **P-5 KPI Composite** (weighted score + Quality)
- **P-6 Admin Screens** (Audit Log UI, Import History, dll)

---
*Verifikasi nyata: 162/162 SQLite + 162/162 PG + 25/25 frontend + browser live. Tidak ada dummy.*
