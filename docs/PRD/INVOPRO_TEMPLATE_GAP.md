# INVOPRO — TEMPLATE ENGINE GAP REPORT (Phase Audit)

**Tanggal:** 2026-08-14
**Status:** AUDIT COMPLETE — 7 gap teridentifikasi, menunggu implementasi
**Source of truth:** 3 Excel asli dari Panji (Desktop/report kpi/) + PRD

---

## 1. Ringkasan

Engine Template **sudah ada dan sebagian besar bekerja** (sebelumnya 005E):
template CRUD, mapping, validation, preview?, process, idempotency per row,
productivity transaction, audit. **Tapi belum pernah diuji dengan Excel asli** —
audit ini membandingkan engine + 3 file nyata dan menemukan **7 gap** yang harus
ditutup sebelum fase ini PASS.

## 2. Struktur Excel Asli (dari audit file nyata)

### TEMPLATE 1 — PICKBIN (`Add Pickbin Report.xlsx`)
- Sheet data: **"To be putaway task"** (1000 rows, 15 kolom, header row 1)
- Sheet panduan: "PANDUAN REPORT INBOUND"
- Kolom: `WH | Pick bin | Pick bin Storage type | Article Code | Article Name | DropZone | Container Code | Carton Qty. | Carton Unit | Received Qty (Picking unit) | Picking Unit | Inbound Putaway Identifier | Stay time | Receiving and Palletizing Confirmed By | Receive and palletize time`
- **PRIMARY CONDITION: `Pick bin` BLANK/kosong** — row dengan Pick bin terisi BUKAN kandidat
- Performer: **TIDAK ada di Excel** — "Receiving and Palletizing Confirmed By" = nama orang receiving, bukan performer

### TEMPLATE 2 — ADJUSTMENT/CYCLE COUNT (`Report Adjustment Cycle Count.xlsx`)
- Sheet data: **"Stock Gain or Loss Task"** (11553 rows, 57 kolom, header row 1)
- Sheet panduan: "PANDUAN MENGHITUNG KPI"
- Kolom penting: `ID | Warehouse | WO number | Task num | Task line item number | Status | Approval Status | Task type | Article Code | Article name | Planned Qty. | Planned amount of stock loss and gain | Actual cfm. Qty. | Actual Loss/Gain Amount | ...`
- **FILTER KPI (dari panduan):** `Approval Status = Approved` DAN `Status = Create/Confirm` — CANCEL & PENDING ADJUSTMENT **dikecualikan**
- Performer: **"Founder" TIDAK ADA di kolom Excel** (mapping existing salah!)
- Aggregate: SUM `Actual Loss/Gain Amount` + total bin/task

### TEMPLATE 3 — MARKOUT (`Report Markout.xlsx`)
- Sheet data: **"MarkOut"** (1000 rows, 37 kolom) — **bukan row-per-record!**
- Struktur: **MATRIKS** — baris 3-4 = tanggal (kolom 2+), baris 5+ = metrik
  - `Outbound Qty(Suf) | Persentage | Total Sku MO | Total Qty MO(Suf) | Total Qty MO in Pharmacy | Total Qty MO in H&B | Total Value MO | Qty Item Reason MO (5 reason) | % Item MO (5 reason) | Total %`
- Sheet panduan: "PANDUAN REPORT MARKOUT" (26 baris, berisi formula contoh)
- **Formula terverifikasi dari file:** `Persentage = Total Qty MO / (Outbound Qty + Total Qty MO)`; `reason% = reason qty / Total Qty MO`; `Total % = 1`
- Performer: **tidak ada di Excel** — panduan: "DIKERJAKAN SETIAP HARI OLEH USER INVENTORY STAFF... CATAT SIAPA YANG MENGERJAKAN"

## 3. GAP (dari audit engine vs file asli)

| # | Gap | Severity | Detail |
|---|---|---|---|
| G1 | **Row filter (primary condition) tidak didukung engine** | KRITIS | PICKBIN butuh "hanya row dengan Pick bin BLANK". Engine sekarang memproses SEMUA row. Perlu filter data-driven di config (bukan if/else template) |
| G2 | **status_filter kolom ada tapi tidak dieksekusi** | KRITIS | CYCLE_COUNT butuh `Approval Status=Approved` + `Status∈{Create,Confirm}` + exclude CANCEL/PENDING. `status_filter` tersimpan tapi tidak dipakai proses |
| G3 | **Performer attribution salah/tidak ada** | KRITIS | PICKBIN mapping `Receiving...Confirmed By→employee` (salah — itu bukan performer); CYCLE_COUNT mapping `Founder→employee` (**kolom tidak ada di Excel!**); MARKOUT tidak ada performer. PRD §H: jangan karang user — attribution harus dari **current logged-in user saat import** atau explicit selection |
| G4 | **Mapping existing tidak cocok file asli** | TINGGI | Mapping CYCLE_COUNT merefer kolom `Founder` & `Source bin code` yang tidak ada; PICKBIN `WH→warehouse transform number` padahal WH="HNB" (bukan angka → jadi null). Mapping harus sesuai header nyata |
| G5 | **Shape AGGREGATED tidak cocok struktur matriks MARKOUT** | TINGGI | MARKOUT baris = metrik, kolom = tanggal. Engine AGGREGATED mengharapkan row-per-record. Perlu reader matriks (data-driven via config: `metric_row`, `date_row`) |
| G6 | **Idempotency hanya (source_file, source_row)** | SEDANG | File sama di-upload 2x dengan nama berbeda → duplikat. Perlu **file content hash** + business key (template+source row) |
| G7 | **Preview/validation flow belum end-to-end via API** | SEDANG | Perlu endpoint preview yang menampilkan normalized rows + error per row sebelum confirm (PRD §K) — audit route import/template |

## 4. Yang SUDAH bekerja (tidak perlu diubah)

- Template CRUD + mapping + validation persistence ✅
- Column mapping → transform → normalized ✅
- Validation data-driven (REQUIRED/NUMERIC/DATE/EMPLOYEE_EXISTS) ✅
- Productivity rule resolution (task_type → rule aktif) ✅
- computePoints (base + per-unit, min/max) ✅
- Insert transaction atomik + audit ✅
- Task generation (creates_ticket) via ticketService ✅

## 5. Rencana Implementasi (hanya gap)

1. **G1+G2**: tambah `row_filter` di config_json (data-driven): `{field, op: blank|not_blank|eq|in|not_in, value}` dieksekusi generic di process
2. **G3**: dukung `transform: 'actor'` pada mapping → employee = current logged-in user (attribution jujur, bukan karang user); update mapping 3 template
3. **G4**: tulis ulang mapping 3 template sesuai header Excel asli
4. **G5**: dukung config `matrix: {metric_rows: {...}, date_row: N}` untuk shape AGGREGATED
5. **G6**: hitung SHA-256 content file; idempotency key = (template_id, file_hash, source_row)
6. **G7**: endpoint preview per template (normalized + errors) — audit dulu route existing

## 6. Kepatuhan PRD (no-mock)

- Tidak ada hardcode point per template (rule dari DB) ✅ (engine sudah benar)
- Tidak ada dummy user — attribution via actor/performer ✅ setelah G3
- Tidak ada fallback angka contoh — semua dari file ✅
- PostgreSQL compatible (query via adapter) — verifikasi di akhir

---
*Audit berdasarkan file asli + engine code. Semua gap punya bukti dari audit di atas.*
