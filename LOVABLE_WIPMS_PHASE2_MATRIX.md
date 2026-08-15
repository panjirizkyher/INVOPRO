# LOVABLE_WIPMS_PHASE2_MATRIX.md

> **PHASE 2 — Feature Matrix + Template Matrix (docs only, NO CODE).**
> Baseline: `wipms-frontend-lovable` (eksperimen) sudah di-REVERT (§16 audit). `ware-hero-clone` = clone mentah Lovable (pristine, gak diubah).
> Database authority = **PostgreSQL** (WIPMS). Lovable = UI/UX/flow reference only.
> Template Engine = **extensibility layer**, bukan logic di Dashboard.tsx/Productivity.tsx.
> Setelah doc ini → **STOP, tunggu review** (sesuai keputusan Panji).

---

## BAGIAN A — FEATURE MATRIX

Kategori: **KEEP** (logic WIPMS dipakai, Lovable jadi UI), **PORT** (ambil UI Lovable, sambungkan ke API WIPMS), **REPLACE** (ganti logic Lovable dgn WIPMS), **MERGE** (gabung Lovable+WIPMS), **BACKEND REQUIRED** (butuh endpoint baru di WIPMS dulu), **NOT NEEDED** (buang dari Lovable).

| # | Fitur Lovable | Reference (file) | Decision | Alasan / Mapping ke WIPMS |
|---|---|---|---|---|
| 1 | Auth login (email/pw) | `routes/auth.tsx`, `hooks/useAuth.ts` | **REPLACE** | Supabase Auth → JWT WIPMS (`POST /auth/login`, `/auth/me`). Lovable UI dipertahankan. |
| 2 | Auth guard route | `routes/_authenticated/route.tsx` | **REPLACE** | `supabase.getUser()` → cek `localStorage.wipms_token`. |
| 3 | Logout | `AppShell.tsx` | **REPLACE** | `supabase.signOut()` → hapus token + redirect. |
| 4 | RBAC client (`can()`) | `lib/rbac.ts`, `useAuth` | **PORT+REPLACE** | Format dot (`ticket.create`) → normalisasi colon (`ticket:create`) dari `permissions[]` WIPMS. Level-based Lovable diganti permission-list WIPMS. |
| 5 | Ticket list (filter tab) | `routes/_authenticated/tickets.tsx`, `lib/tickets.ts` | **PORT** | `supabase.from('tickets')` → `GET /tickets`. Map `status_name`. |
| 6 | Create ticket | `tickets.new.tsx` | **PORT** | `supabase.insert` → `POST /tickets` (butuh `priority_id`, `task_type_id`, `warehouse_id`). |
| 7 | Claim ticket | `tickets.$ticketId.tsx` | **PORT** | → `POST /tickets/:id/claim`. |
| 8 | Complete ticket | `tickets.$ticketId.tsx` | **PORT** | → `POST /tickets/:id/complete` → WIPMS productivity engine. |
| 9 | Comment | `tickets.$ticketId.tsx` | **PORT** | `supabase.insert` → `POST /tickets/:id/comment`. |
| 10 | Ticket image upload | `lib/storage.ts` | **BACKEND REQUIRED** | WIPMS belum punya endpoint. Implementasi `POST /tickets/:id/images` (multer) — tanpa mock. |
| 11 | Realtime refresh | `hooks/useRealtime.ts` | **REPLACE** | Supabase realtime → react-query invalidation pasca-mutasi (polling opsional nanti). |
| 12 | Dashboard KPI/stat | `modules/productivity/*`, `routes/_authenticated/dashboard.tsx` | **PORT** | UI Lovable → `GET /kpi/dashboard`, `/productivity/summary`, `/leaderboard`. **Aggregasi di backend, bukan di React** (§20, §31). |
| 13 | Productivity / Leaderboard | `modules/productivity/*` | **PORT** | → aggregation API WIPMS. |
| 14 | Reports | `routes/_authenticated/reports.tsx`, `modules/reports` | **MERGE** | Lovable report-engine UI + WIPMS export (`GET /export/*`). |
| 15 | Master: warehouses/areas/task_types | `master.tsx` | **PORT** | → `GET/POST/PUT /master/*`. |
| 16 | Master: kpi_settings edit | `master.tsx` | **BACKEND REQUIRED** | WIPMS punya `kpi_rules` (bukan `kpi_settings`). Map UI ke `PUT /master/kpi-rules/:id` atau buat endpoint. |
| 17 | Master: sla_settings edit | `master.tsx` | **BACKEND REQUIRED** | WIPMS `sla_config` → `PUT /master/sla/:id`. |
| 18 | Team / user manage | `team.tsx`, `users.functions.ts` | **BACKEND REQUIRED** | Supabase admin createUser → WIPMS `users`+`roles`. Cek `POST /users` ada/tidak; kalau tidak, implementasi. |
| 19 | Reset password | `reset-password.tsx` | **NOT NEEDED** | Supabase `updateUser` tidak ada di WIPMS. Disable di UI (atau buat flow forgot-password nanti). |
| 20 | Google/Lovable OAuth | `auth.tsx` | **NOT NEEDED** | WIPMS JWT only. Buang tombol. |
| 21 | i18n / theme | `lib/i18n`, `lib/theme` | **KEEP** | Pertahankan (UI reference). |
| 22 | Excel Import (bin/item/daily/cycle) | (belum ada di Lovable) | **MERGE** | WIPMS `POST /import/*` (ExcelJS) → UI Lovable-style import wizard. **Ini jadi gerbang Template Engine** (§18). |
| 23 | Excel Export | (belum ada di Lovable) | **MERGE** | WIPMS `GET /export/*` → tombol export di UI Lovable. |
| 24 | Navigation / AppShell | `AppShell.tsx` | **KEEP** | UI reference; nav difilter `can()`. |
| 25 | Badges (status/priority/role) | `components/Badges.tsx` | **KEEP** | Pertahankan; map nilai ke enum WIPMS. |

**Kesimpulan Feature Matrix:** Tidak ada fitur yang "cuma clone visual lalu buang logic backend". Semua PORT/REPLACE menyambung ke WIPMS API. 4 item BACKEND REQUIRED (no. 10,16,17,18) harus diselesaikan di PHASE 3 (backend reconciliation) sebelum UI jalan penuh.

---

## BAGIAN B — TEMPLATE MATRIX (3 Excel riil)

Sumber: diekstrak langsung dari file (`Add Pickbin Report.xlsx`, `Report Adjustment Cycle Count.xlsx`, `Report Markout.xlsx`). Header ASLI di bawah.

### B.1 PICKBIN — `Add Pickbin Report.xlsx`
- **Sheet data:** `To be putaway task` (1000 baris, 15 kolom)
- **Sheet panduan:** `PANDUAN REPORT INBOUND`
- **Header ASLI:**
  `[1]WH | [2]Pick bin | [3]Pick bin Storage type | [4]Article Code | [5]Article Name | [6]DropZone | [7]Container Code | [8]Carton Qty. | [9]Carton Unit | [10]Received Qty (Picking unit) | [11]Picking Unit | [12]Inbound Putaway Identifier | [13]Stay time | [14]Receiving and Palletizing Confirmed By | [15]Receive and palletize time`
- **Panduan (verbatim):** *"TEMPLATE INI ADALAH TASK UNTUK MENAMBAHKAN LOKASI DARI TEAM INBOUND… HITUNG BERAPA PICK BIN YANG BLANK… user yang mengambil task ini dan mengerjakannya, akan terecord dan mendapatkan point… TASK INI JUGA BISA DI TAMPILKAN DI menu ticket management sebagai task."*
- **Source Type:** `TICKET` (khusus — import otomatis jadi TICKET task, per instruksi Panji) **DAN** `EXCEL_IMPORT` (untuk produktivitas).
- **Mapping ke normalized:**
  - `Article Code` → `sku`
  - `Article Name` → `sku_name` (metadata)
  - `Pick bin` → `bin_code`
  - `WH` → `warehouse_code` → `warehouse_id`
  - `Received Qty (Picking unit)` → `quantity`
  - `Picking Unit` → `unit`
  - `Receiving and Palletizing Confirmed By` → `employee_name` → `employee_id`
  - `Receive and palletize time` → `completed_at`
- **Task Type:** `putaway` (atau `pickbin`) di `master_task_types`.
- **Productivity Rule:** point per completed task (contoh: `pickbin_point`).
- **Catatan:** Ini tidak boleh jadi `if report==='pickbin'` di controller. Cukup template `PICKBIN` dengan config di atas.

### B.2 CYCLE COUNT — `Report Adjustment Cycle Count.xlsx`
- **Sheet data:** `Stock Gain or Loss Task` (11553 baris, 57 kolom)
- **Sheet panduan:** `PANDUAN MENGHITUNG KPI`
- **Header ASLI (57 kolom, ringkas):** `ID | Warehouse | WO number | Task num | Task line item | Status | Approval Status | Task type | Article Code | Article name | Planned Qty | … | Source bin code | Target bin code | … | Founder | Created Time | Confirm by | Confirmation time`
- **Panduan (verbatim):** *"hitung total status create dan confirm dengan approval status nya approve oleh masing masing founder… cancel dan pending adjustment tidak termasuk KPI… sum total Actual Loss/Gain Amount."*
- **Source Type:** `EXCEL_IMPORT` (row-level).
- **Mapping ke normalized:**
  - `Founder` → `employee_name` → `employee_id`
  - `Article Code` → `sku`
  - `Source bin code` / `Target bin code` → `bin_code`
  - `Warehouse` → `warehouse_code`
  - `Actual Loss/Gain Amount` → `quantity` (atau metric khusus)
  - `Created Time` / `Confirmation time` → `transaction_date` / `completed_at`
  - `Status` + `Approval Status` → `status_mapping` (create+approve / confirm+approve dihitung; cancel/pending di-skip)
- **Task Type:** `cycle_count`.
- **Productivity Rule:** point per confirmed task (contoh: `cycle_count_point`).
- **Aggregation KPI:** sum `Actual Loss/Gain Amount` per founder per tanggal (ini aggregation rule di template, bukan hardcode di Dashboard).

### B.3 MARKOUT — `Report Markout.xlsx`
- **Sheet data:** `MarkOut` (1000 baris, 37 kolom) — **STRUKTUR AGREGAT, BUKAN row-per-transaction**.
  - Baris 1: title `Daily Report - Mark Out`
  - Bagian atas: metric summary (`Outbound Qty`, `Total Sku MO`, `Total Qty MO`, `Total Value MO`, breakdown reason)
  - Baris 21+: tabel breakdown alasan (`Picker & Checker Not Take Product`, `Not Found Product on Pickbin`, dll) dengan persentase.
- **Sheet panduan:** `PANDUAN REPORT MARKOUT`
- **Source Type:** `DAILY_REPORT` (agregat harian, bukan EXCEL_IMPORT row-level).
- **Mapping:** tidak memetakan ke `productivity_transactions` per-row, tapi ke **daily_report aggregate** + bisa menghasilkan productivity dari total qty / sku.
- **Task Type:** `markout` (jika dihitung produktivitas per qty).
- **Catatan:** Markout membuktikan Template Engine harus support **multiple source shapes** (row-level vs aggregated), bukan cuma satu format.

### B.4 Kesimpulan Template Matrix
| Template | Source Type | Shape | Task Type | Employee Col | Date Col | Qty Col | Rule |
|---|---|---|---|---|---|---|---|
| `PICKBIN` | TICKET + EXCEL_IMPORT | row-level | putaway/pickbin | `Receiving…Confirmed By` | `Receive…time` | `Received Qty` | `pickbin_point` |
| `CYCLE_COUNT` | EXCEL_IMPORT | row-level | cycle_count | `Founder` | `Confirmation time` | `Actual Loss/Gain` | `cycle_count_point` |
| `MARKOUT` | DAILY_REPORT | aggregated | markout | (summary) | report date | `Total Qty MO` | `markout_point` |

Semua dikonfigurasi sebagai **TEMPLATE**, tidak ada `if report===` di core.

---

## BAGIAN C — TEMPLATE ENGINE CONFIG (admin concept, dari keputusan Panji)

Satu baris konfigurasi per template (disimpan di `productivity_templates.config_json`):

```
Template Code      : PICKBIN
Template Name      : Pickbin Productivity
Source Type        : Excel
Sheet              : To be putaway task
Header Row         : 1
Employee Column    : Receiving and Palletizing Confirmed By
Date Column        : Receive and palletize time
Task Column        : (fixed: putaway)
Quantity Column    : Received Qty (Picking unit)
Point Rule         : pickbin_point
Grouping           : Employee + Date
Status             : Active
```

Struktur `config_json` (proposal):
```json
{
  "sheet": "To be putaway task",
  "header_row": 1,
  "columns": {
    "employee":  "Receiving and Palletizing Confirmed By",
    "date":      "Receive and palletize time",
    "sku":       "Article Code",
    "bin":       "Pick bin",
    "warehouse": "WH",
    "quantity":  "Received Qty (Picking unit)",
    "unit":      "Picking Unit"
  },
  "task_type_code": "putaway",
  "point_rule": "pickbin_point",
  "grouping": ["employee", "date"],
  "status_filter": null,
  "validation": {
    "required": ["employee","sku","quantity"],
    "quantity_numeric": true,
    "employee_must_exist": true
  },
  "creates_ticket": true
}
```

**Normalisasi pipeline (satu jalur, semua template):**
```
Excel Column → WIPMS Field → Normalization → Validation → Productivity Rule → Transaction
```

**Extensibility:** admin buat template `RECEIVING`/`STOCK_OPNAME`/`PUTAWAY` baru cukup isi config di atas. **Core productivity engine TIDAK diubah.**

---

## BAGIAN D — DECISION / GATE

PHASE 2 selesai (docs). **Tidak ada kode ditulis.**

Konfirmasi untuk lo:
1. Feature Matrix (BAGIAN A) — keputusan KEEP/PORT/REPLACE/MERGE/BACKEND REQUIRED/NOT NEEDED sudah pas?
2. Template Matrix (BAGIAN B) — mapping 3 Excel sudah benar? Khususnya **PICKBIN → jadi TICKET** (sesuai instruksi lo) dan **MARKOUT → DAILY_REPORT agregat** (bukan row-level).
3. Template config concept (BAGIAN C) — format `config_json` sudah sesuai bayangan lo?

**GATE:** Tunggu review & approval sebelum PHASE 3 (Backend/API reconciliation — selesaikan 4 item BACKEND REQUIRED + auth/RBAC mapping).
