# LOVABLE_WIPMS_INTEGRATION_AUDIT.md

> Status: **PHASE 1 — AUDIT (pre-implementation).**
> Per MASTER DIRECTIVE §2 + §40: kerjakan audit, lalu **STOP & WAIT FOR REVIEW**.
> Semua perubahan kode rewiring sebelumnya bersifat **UNCOMMITTED / eksperimental** dan **diparkir** sampai audit ini disetujui (lihat §16).

---

## 1. TUJUAN AUDIT

Memetakan dua sistem yang sudah ada:
- **LOVABLE WIPMS** (`ware-hero` / `WIPMS-LOVA`) — UI/UX/frontend logic reference.
- **WIPMS PRODUCTION BACKEND** (Express + async adapter + PostgreSQL) — sumber otoritas data & bisnis.

Tanpa rewrite buta. Hasil audit jadi dasar PHASE 2 (matrix) → PHASE 3-4 (port+API) → PHASE 5 (Template Engine).

---

## 2. LOVABLE — ARSITEKTUR (terverifikasi)

| Aspek | Fakta |
|---|---|
| Framework | **TanStack Start** (Vite + React + SSR via Nitro) |
| Bahasa | TypeScript, React 18 |
| UI | Radix UI + shadcn-style (`src/components/ui/*`), Tailwind |
| Auth | **Supabase Auth** (`supabase.auth.signInWithPassword`, `getSession`, `getUser`) |
| DB | **Supabase** (PostgreSQL cloud) via `src/integrations/supabase/client.ts` |
| State | TanStack Query (`@tanstack/react-query`) + TanStack Router |
| Realtime | Supabase realtime channels (`useRealtimeTickets`) |
| Routing | File-based (`src/routes/**`) |
| Modules | `src/modules/productivity` (KPI engine, leaderboard, charts), `src/modules/reports` (report-engine) |
| i18n | `src/lib/i18n` (id/en) |
| Theme | `src/lib/theme` |

### 2.1 Lovable Routes (hasil `find src/routes`)
- `/auth` — login (email/pw + Google/Lovable OAuth)
- `/reset-password` — reset (Supabase `updateUser`)
- `/_authenticated` — guard + `AppShell`
  - `/dashboard`
  - `/tickets` (list, tab: available/mine)
  - `/tickets/new`
  - `/tickets/$ticketId`
  - `/productivity`
  - `/reports`
  - `/team` (users + roles)
  - `/master` (warehouses/areas/task_types/kpi_settings/sla_settings)
  - `/settings`

### 2.2 Lovable Komponen Penting
- `AppShell` (sidebar navy, nav dengan permission filter)
- `Badges` (PriorityBadge, SlaBadge, StatusBadge, RoleBadge)
- `components/ui/*` (button, input, table, dialog, chart wrappers)
- `modules/productivity/*` (KPI cards, leaderboard, charts)

### 2.3 Lovable Hooks / Services (Supabase-coupled)
- `src/hooks/useAuth.ts` — `useSession`, `useCurrentUser`, `Profile`, `AppRole`, RBAC lokal via `src/lib/rbac.ts`
- `src/lib/tickets.ts` — `supabase.from('tickets').select(...)`, `warehousesQuery`, `areasQuery`, `taskTypesQuery`
- `src/lib/users.functions.ts` — `createServerFn` + `requireSupabaseAuth` + supabase admin (createUser)
- `src/lib/storage.ts` — `supabase.storage` upload
- `src/hooks/useRealtime.ts` — Supabase realtime
- `src/integrations/supabase/*` — `client.ts`, `client.server.ts`, `auth-middleware.ts`, `auth-attacher.ts`

### 2.4 Lovable RBAC
- Format **dot**: `ticket.create`, `ticket.claim`, `kpi.viewOwn`, `master.manage`, `report.all`, `dashboard.team`
- `src/lib/rbac.ts`: tiap permission punya `MIN_LEVEL`; `can(p)` cek level role.
- Role: `warehouse_user`, `inventory_staff`, `leader`, `supervisor`, `admin`, `super_user`.

### 2.5 Lovable Database Assumptions (11 tabel dari migrasi Supabase)
`profiles`, `user_roles`, `warehouses`, `areas`, `task_types`, `tickets`, `ticket_images`, `ticket_comments`, `ticket_activity`, `kpi_settings`, `sla_settings`.

> **CATATAN:** Ini **prototype** — belum ada bins/items/zones/racks, belum ada productivity_transactions, belum ada 108-permission granuler.

---

## 3. WIPMS BACKEND — ARSITEKTUR (terverifikasi)

| Aspek | Fakta |
|---|---|
| Framework | Node.js + Express |
| DB | **PostgreSQL** via async adapter (`DB_DRIVER=pg`); SQLite hanya dev/test |
| Auth | **JWT** (`/api/v1/auth/login`, `/api/v1/auth/me`) |
| RBAC | **granular 108 permission**, `role_permissions` |
| Schema | **33 tabel** (lihat §4) |
| Productivity | `productivity_rules` + `productivity_transactions` (engine lengkap) |
| Excel | ExcelJS import (preview→confirm atomic) + export |
| Tests | 152/152 (SQLite); PG live smoke PASSED |

### 3.1 Backend Routes (ringkas)
- `auth`: `/login`, `/me`, `/refresh`
- `tickets`: `GET /`, `POST /`, `GET /:id`, `POST /:id/claim`, `/assign`, `/complete`, `/update`, `/comment`
- `master`: `/warehouses`, `/areas`, `/zones`, `/racks`, `/bins`, `/items`, `/task-types`, `/priorities`, `/statuses`, `/departments`, `/sla`, `/productivity-rules`, `/kpi-rules`
- `productivity`: `/transactions`, `/summary`, `/leaderboard`
- `kpi`: `/results`, `/dashboard`
- `import`: `/bin`, `/item`, `/daily-report`, `/cycle-count` (upload→preview→confirm)
- `export`: `/tickets`, `/productivity`, `/kpi`, `/dashboard`, `/daily-report`, `/cycle-count`, `/bin`, `/item`
- `audit`: `/logs`

### 3.2 Ticket List Response Shape (backend, `BASE_SELECT`)
`t.*` + `task_type_name`, `priority_name`, `status_name`, `pic_name`, `reporter_name`, `warehouse_name`, `warehouse_code`, `area_name`, `area_code`, `sla_minutes`, `processing_seconds`, `start_time`, `finish_time`.

Status: `open | claimed | process | done | cancelled` (string `status_name`).
Priority: `low | medium | high | critical` (tapi backend simpan `priority_id` FK, frontend kirim `priority_id`).

### 3.3 WIPMS RBAC
- Format **colon**: `ticket:create`, `ticket:view_all`, `ticket:claim`, `master:warehouse:create`, `import:cycle_count`, `export:kpi`, dll.
- `requirePerm('ticket:create')` di route; `getPermissions(role_id)` di service.

---

## 4. WIPMS POSTGRESQL SCHEMA (33 tabel — terverifikasi via `001-init-pg.sql`)

**RBAC:** `roles`, `permissions`, `role_permissions`, `users`, `user_roles`(jika ada), `departments`.
**Master:** `warehouses`, `areas`, `zones`, `racks`, `bins`, `items`, `master_task_types`, `master_priorities`, `master_status`, `master_report_types`, `sla_config`, `master_departments`, `master_task_types_meta`.
**Tickets:** `tickets`, `ticket_comments`, `ticket_history`, `ticket_images`.
**Productivity:** `productivity_rules`, `productivity_transactions`, `kpi_rules`, `kpi_results`.
**Import:** `import_jobs`, `import_rows` (atau setara).
**Audit:** `audit_logs`.
**Lain:** `daily_reports`, `cycle_count_*`, settings.

> Vs Lovable 11 tabel → **WIPMS jauh lebih lengkap** (bins/items/zones/racks + productivity engine + 108-perm).

---

## 5. FEATURE MAPPING (INTEGRATION MATRIX — draft)

| Lovable Feature | Lovable Logic | WIPMS API | WIPMS Logic | Action |
|---|---|---|---|---|
| Login | Supabase Auth | `POST /auth/login` | JWT | **CONFLICT**→ port ke JWT |
| Auth guard | `supabase.getUser` | token localStorage | JWT | CONFLICT→ port |
| Ticket list | `supabase.from('tickets')` | `GET /tickets` | repo.list | SAME (map field) |
| Create ticket | `supabase.insert` | `POST /tickets` | svc.createTicket | SAME (map field) |
| Claim | ? | `POST /tickets/:id/claim` | svc.claim | MISSING API di Lovable→ pakai WIPMS |
| Complete | ? | `POST /tickets/:id/complete` | svc.complete + productivity | MISSING API di Lovable→ pakai WIPMS |
| Comment | `supabase.insert` | `POST /tickets/:id/comment` | svc.addComment | SAME |
| Warehouse list | `supabase.from('warehouses')` | `GET /master/warehouses` | repo | SAME |
| Area list | `supabase.from('areas')` | `GET /master/areas` | repo | SAME |
| Task type list | `supabase.from('task_types')` | `GET /master/task-types` | repo | SAME |
| Master kpi_settings edit | `supabase.update('kpi_settings')` | — | **tidak ada endpoint** | **MISSING API** (§5) |
| SLA settings edit | `supabase.update('sla_settings')` | — | tidak ada | MISSING API |
| Team/user manage | `supabase.admin.createUser` + `user_roles` | `GET /users` (?), `POST /users`? | ada? perlu cek | MISSING/CONFLICT |
| Ticket image upload | `supabase.storage` | — | tidak ada endpoint image | **MISSING API** |
| Dashboard KPI | Lovable compute | `GET /kpi/dashboard`, `/productivity/summary` | aggregation API | SAME (pakai WIPMS) |
| Productivity/Leaderboard | Lovable compute | `GET /productivity/leaderboard` | aggregation | SAME |
| Realtime | Supabase realtime | — | tidak ada | **MISSING** (bisa di-skip / polling) |
| Reset password | Supabase `updateUser` | — | tidak ada | MISSING (disable di UI) |
| Excel Import | — | `POST /import/*` | ExcelJS | WIPMS ONLY (connect UI) |
| Excel Export | — | `GET /export/*` | ExcelJS | WIPMS ONLY (connect UI) |

---

## 6. MOCK / DEMO DATA INVENTORY (Lovable)

Hasil scan awal:
- `useRealtimeTickets` → no-op setelah port (aman).
- Tidak ditemukan hardcoded KPI/ticket count di kode yang sudah dibaca.
- **RISIKO:** Lovable mungkin punya seed/demo data di Supabase (bukan di repo). Setelah port, semua data harus dari PG WIPMS (§5 ZERO MOCK).
- `storage.ts` / image upload di-stub (backend belum punya endpoint) → **bukan mock data, tapi fitur belum tersedia**. Harus diimplementasi kecil di backend, bukan di-fake.

---

## 7. CONFLICT LIST (harus di-report, tidak diselesaikan diam-diam)

1. **Auth:** Supabase Auth vs JWT kita. → Resolution: pakai JWT kita (WIPMS authoritative).
2. **RBAC format:** Lovable `ticket.create` (dot+level) vs WIPMS `ticket:create` (colon+108 perm). → Resolution: frontend normalisasi `dot→colon`, `can()` cek `permissions[]` dari `/auth/me`.
3. **Schema:** 11 vs 33 tabel. → Lovable hanya butuh subset; map ke WIPMS. Field `status`(Lovable) ↔ `status_name`(WIPMS).
4. **Productivity engine:** Lovable `kpi_settings` (belum tx) vs WIPMS `productivity_rules`+`transactions` (lengkap). → Pakai WIPMS; Lovable `kpi_settings` UI mungkin di-drop atau map ke `kpi_rules`.
5. **Realtime:** Supabase realtime tidak ada di WIPMS. → Pakai react-query invalidation pasca-mutasi (sudah di-stub `useRealtimeTickets`).
6. **User management:** Lovable pakai Supabase admin createUser; WIPMS punya `users`+`roles`. → Perlu cek endpoint `POST /users` ada/tidak; kalau tidak, implementasi kecil (§5).

---

## 8. MISSING API LIST (implementasi kecil, konsisten arsitektur ada)

1. `PUT /master/kpi-settings/:id` (atau map ke `kpi_rules`) — utk `master.tsx`.
2. `PUT /master/sla-settings/:id` — utk `master.tsx`.
3. `POST /tickets/:id/images` (multer) — utk upload lampiran ticket.
4. `POST /users` + `PUT /users/:id/role` — utk `team.tsx` (cek dulu ada/tidak).
5. Aggregation dashboard: pastikan `GET /kpi/dashboard` & `/productivity/summary` & `/leaderboard` sudah ada & cukup untuk UI Lovable.

> Semua harus **tanpa mock**, pakai schema PG ada. Tidak bikin duplikat endpoint (§27).

---

## 9. PRODUCTIVITY TEMPLATE ENGINE — PROPOSAL (sesuai §9-§19, §33-§34, §39)

**PRINSIP INTI:** jangan bikin `CycleCountTemplate`/`PutawayTemplate`/`PickingTemplate` sebagai logic terpisah. Semua jadi **TEMPLATE** (config) di dalam **satu Template Engine**.

```
WIPMS Core (tetap)
   │
   ├─ Ticket source        ─┐
   ├─ Excel Import source  ─┤
   ├─ Manual source        ─┼─► Normalizer ─► Productivity Engine ─► KPI ─► Dashboard
   └─ API source           ─┘
```

### 9.1 Master Tables (baru, extensible)
- `productivity_templates`
  - `id`, `code`, `name`, `report_type`, `source_type` (`TICKET|EXCEL_IMPORT|MANUAL|API`), `version`, `active`, `config_json` (column_mapping, validation, employee_map, task_type_map, warehouse_map, quantity_map, unit_map, date_map, status_map, productivity_rule_ref, duplicate_rule), `effective_from`, `effective_to`, `created_by`, `updated_by`.
- `productivity_template_versions` (history, auditabilitas).
- `productivity_transactions` sudah ada → tambah kolom `template_id`, `template_version`, `source_file`, `source_row` (§11, §13).

### 9.2 Normalized Structure (§13)
Semua sumber → struktur umum:
`{ source_type, source_id, template_id, template_version, employee_id, task_type_id, warehouse_id, area_id, zone_id, sku, bin, quantity, unit, transaction_date, started_at, completed_at, metadata }`.

### 9.3 Rule Engine (§14)
`productivity_rules` sudah ada (poin per task/qty). Template refer rule by `task_type_id` + `source_type`. **Tidak ada** `if reportType==='cycle_count'` di core.

### 9.4 Template Builder UI (§16)
Master Data → Productivity Templates → Create → Upload Sample → Map Columns → Validation → Task Type → Employee → Rule → Preview → Test Calc → Activate.

### 9.5 Acceptance Test (§33)
2 format beda (mis. Cycle Count vs Markout) → 2 template → proses → keduanya hasilkan normalized productivity transaction **tanpa ubah core**.

---

## 10. TEMPLATE DATA MODEL — 3 EXCEL LO (terverifikasi kolom & sheet)

| File | Sheets | Cols | Panduan | Mapping ke core |
|---|---|---|---|---|
| **Add Pickbin Report.xlsx** | `To be putaway task`, `PANDUAN REPORT INBOUND` | 15 | "To be putaway task…" | Putaway/Pickbin → `task_types` (putaway), `bins`, `productivity_transactions`. **Import otomatis jadi TICKET task** (per instruksi lo). |
| **Report Adjustment Cycle Count.xlsx** | `Stock Gain or Loss Task`, `PANDUAN MENGHITUNG KPI` | 57 | panduan KPI 500 char | Cycle Count → `task_types` (cycle_count), `productivity_transactions`. |
| **Report Markout.xlsx** | `MarkOut`, `PANDUAN REPORT MARKOUT` | 37 | panduan 863 char | Markout → `task_types` (markout), `productivity_transactions`. |

> Detail column_mapping (PIC→employee_id, SKU→sku, BIN→bin_code, QTY→quantity, DATE→transaction_date) dibuat di **PHASE 2** per template, bukan di-hardcode di core.

---

## 11. MIGRATION PLAN (fase, per §36)

- **PHASE 1** (ini): Audit → STOP.
- **PHASE 2**: Integration matrix final + column mapping 3 template.
- **PHASE 3**: Frontend port (Lovable → API kita). *Rewiring yang sudah diparkir dilanjut di sini.*
- **PHASE 4**: API integration + implementasi missing APIs (§8).
- **PHASE 5**: Template Engine (tables + normalizer + rule binding).
- **PHASE 6**: Template Builder UI.
- **PHASE 7**: PG verification (migrate + seed + smoke).
- **PHASE 8**: Production hardening (pool, helmet, cors, rate-limit, graceful shutdown).
- **PHASE 9**: Deploy VPS (Nginx + PM2 + PG + HTTPS).

---

## 12. TESTING PLAN (§32)

- `npm test` tetap hijau (152/152 SQLite).
- PG live smoke: login→create→claim→complete→productivity_transactions.
- Import: upload→preview→validate→confirm→productivity.
- Export: export→download→verify xlsx.
- RBAC: authorized=200, unauthorized=403.
- **Template Engine acceptance** (§33): 2 format beda → 2 template → normalized tx tanpa ubah core.

---

## 13. PRODUCTION DEPLOYMENT PLAN (§29)

```
Internet → guardianinventory.my.id → Nginx (HTTPS/Let's Encrypt) → PM2 (Node)
→ WIPMS Backend → PostgreSQL
Frontend (TanStack Start build) di-serve dari VPS/Nginx yg sama.
```
- Frontend TanStack Start butuh Node server (bukan static murni) → jalan via PM2.
- `.env`: `VITE_API_BASE=https://guardianinventory.my.id/api/v1`, `DB_DRIVER=pg`.

---

## 14. RISKS

1. **TanStack Start SSR + auth**: perlu pastikan `localStorage` token aman di SSR (gia pakai `ssr:false` di `_authenticated`).
2. **Schema gap 11 vs 33**: Lovable tidak tahu bins/items → fitur tersebut butuh UI tambahan atau di-skip.
3. **Missing APIs** (§8): harus diimplementasi di backend dulu sebelum UI master/team jalan.
4. **Realtime hilang**: dashboard tidak auto-refresh; pakai invalidation/polling.
5. **Git history Lovable**: `AGENTS.md` melarang force-push/rewrite — patuh, jangan commit sebelum review (§37).
6. **Tool budget**: rewiring besar; lakukan bertahap + tiap step di-review.

---

## 15. ESTIMATED IMPLEMENTATION PHASES

| Phase | Scope | Gate |
|---|---|---|
| 1 | Audit (doc ini) | **REVIEW LO** |
| 2 | Matrix + mapping | review |
| 3 | Frontend port (auth+tickets+master) | browser check |
| 4 | Missing APIs + integration | test |
| 5 | Template Engine | acceptance §33 |
| 6 | Template Builder UI | browser check |
| 7 | PG verify | smoke |
| 8 | Hardening | security check |
| 9 | Deploy | health check |

---

## 16. STATUS CODE REWIRING (transparansi)

Rewiring Supabase→API yang sudah gue lakukan **SEBELUM audit** (melanggar §2/§40, maka **diparkir**):
- ✅ Sudah di-convert: `api.ts`, `useAuth.ts`, `auth.tsx`, `__root.tsx`, `AppShell.tsx`, `start.ts`, `tickets.ts`, `tickets.new.tsx`, `tickets.$ticketId.tsx`, `useRealtime.ts`, `storage.ts`, `.env`.
- ❌ Masih nyangkut Supabase (build bakal crash): `master.tsx`, `team.tsx`, `users.functions.ts`, `reset-password.tsx`.
- **Semua UNCOMMITTED.** Akan dilanjutkan di PHASE 3 setelah lo review audit ini. Tidak ada commit/force-push (patuh §37 + AGENTS.md).

---

## 17. KESIMPULAN & GATE

Audit selesai. **TIDAK ada rewrite core dilakukan.** Template Engine dirancang sebagai **satu engine + config template** (bukan per-report logic terpisah) — sesuai §34 + §39.

**GATE:** Menunggu review & approval lo sebelum PHASE 2.

**Open questions untuk lo:**
1. Setujukah audit ini (arsitektur, conflict, missing APIs, Template Engine proposal)?
2. Rewind rewiring yang setengah jadi (revert) atau biarkan ter-parkir di working tree?
3. Prioritas PHASE 2: mulai dari matrix 3 template Excel, atau matrix fitur dulu?

---

*Dokumen ini adalah DELIVERABLE WAJIB PHASE 1 per MASTER DIRECTIVE §40. Tidak ada implementasi kode inti yang dilakukan di luar yang sudah diparkir di §16.*
