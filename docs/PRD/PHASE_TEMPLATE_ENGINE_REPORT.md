# PHASE_TEMPLATE_ENGINE_REPORT.md

**Tanggal:** 2026-08-14 · Commit `1175141`
**Status: ✅ PASS** — semua critical gate hijau (build, test dual-driver, E2E Excel asli, dedup, PG compat, no-mock)

---

## 1. Summary

Template Engine INVOPRO kini berfungsi penuh untuk 3 template operasional nyata
(Pickbin, Adjustment/Cycle Count, Markout) yang Panji berikan. Engine **data-driven**:
template baru = INSERT konfigurasi, bukan ubah kode. Operasional data ≠ KPI ledger:
**REPLACE file Excel TIDAK pernah menghapus/reset bobot KPI yang sudah tercatat.**

## 2. Templates implemented

| Template | Sheet | Source Shape | Filter | Quantity | Dedup |
|---|---|---|---|---|---|
| **PICKBIN** (PUTAWAY) | "To be putaway task" | TASK_GENERATION | `Pick bin` BLANK (dari 1000 → 40 kandidat) | 1/bin (`row_count`) | **SOURCE_KEY** (template+row) — replace puluhan kali/hari aman |
| **CYCLE_COUNT** (ADJUSTMENT) | "Stock Gain or Loss Task" | TRANSACTIONAL | Approval=Approved + Status∈{Created,Confirmed} (dari 11553 → 2642) | 1/row (`row_count`) — panduan: hitung status create+confirm | FILE_HASH |
| **MARKOUT** (MARK_OUT) | "MarkOut" (matriks) | AGGREGATED/matrix | — (32 tanggal) | Total Qty MO per tanggal | FILE_HASH + date |

## 3. Storage policy per template

Semua `APPEND` (file asli = aktivitas harian per-row, bukan cumulative snapshot):
- **PICKBIN**: import hanya membuat TICKET (`tx_on_import=false`); KPI muncul saat
  user CLAIM→COMPLETE (PRD §19). Replace file N kali → ticket tidak duplikat,
  KPI ledger tetap append.
- **CYCLE_COUNT / MARKOUT**: transaction dibuat saat import; re-import file sama
  → skipped duplicate.

## 4. Deduplication strategy

- **FILE_HASH** (sha256 konten, bukan nama file) untuk TRANSACTIONAL/AGGREGATED.
  Rename file → tetap terdeteksi duplikat.
- **SOURCE_KEY** (template_id + source_row) untuk TASK_GENERATION ticket —
  karena replace harian mengubah hash. Terbukti: process ke-2 → 0 ticket baru.

## 5. KPI calculation

Semua poin dihitung **backend** (Productivity Rule Engine dari DB, bukan frontend):
- PICKBIN: rule PUTAWAY (base 5 + 1/unit) → 6 poin per pick bin, saat ticket COMPLETE
- CYCLE_COUNT: rule CYCLE_COUNT (100/unit) → 100 poin per row valid (2642 × 100 = 264.200)
- MARKOUT: rule MARK_OUT (50/unit) → 50 × Total Qty MO per tanggal (31 hari → 158.700)

**KPI summary MONTHLY: totalProductivity = 424.977** — Dashboard & Leaderboard
membaca dari backend (no mock).

## 6. Operational data strategy

- Normalized operational data disimpan di `productivity_transactions.metadata_json`
  (raw Excel + metrik lengkap) + `import_jobs` (batch metadata).
- REPLACE file → batch baru (APPEND), KPI lama tidak disentuh (immutable ledger).

## 7. Productivity transaction strategy

`productivity_transactions` = **KPI ledger append-only**:
- `is_void` untuk koreksi (reversal, bukan delete) — 41 tx PICKBIN import
  yang sempat terlanjur di-void (karena ticket flow yang benar menghasilkan poin)
- Kolom provenance: `source_file, file_hash, source_row, template_id, import_batch_id, sku, bin_code, employee_ref`

## 8. Import batch strategy

`import_jobs` kini menyimpan: template_id, filename, uploaded_by, status
(PROCESSING/DONE/PARTIAL), total/valid/invalid/processed/skipped/error rows,
storage_policy, file_hash, completed_at. Audit trail: KPI → transaction →
import_batch → file.

## 9. Raw file retention

File Excel TIDAK disimpan permanen di DB (hanya metadata + hash). Upload
middleware memakai disk storage sementara. `retention_policy` tersedia di config
template (belum ada UI, default: file dihapus setelah process).

## 10. Database changes

- SQLite: `tickets` + source_template_id/source_row; `productivity_transactions`
  + file_hash/import_batch_id/source_file/source_row/template_id/template_version/
  employee_ref/sku/bin_code/metadata_json, UNIQUE baru (source_type, source_id,
  file_hash, is_void); `import_jobs` + 9 kolom. Rebuild tabel (hapus UNIQUE lama).
- PG: migration `004-template-file-hash.sql` + `005-ticket-source-provenance.sql`
  (idempotent ADD COLUMN IF NOT EXISTS) — **83 statements OK di wipms & wipms_test**.

## 11. Backend changes

- `templateEngine.service.js`: row_filter, status_filter, actor transform,
  matrix reader, quantity_mode, file_hash, SOURCE_KEY dedup, import job,
  previewExcel, tx_on_import, resolveWarehouse (id/code/name + default fallback)
- `ticket.service.js` / `ticket.repository.js`: passthrough source_template_id/source_row
- `template.controller.js` + routes: endpoint POST /templates/:id/preview
- `migrate-pg.js`: runner OK (per-statement dalam transaksi)

## 12. Frontend changes

Tidak ada perubahan UI besar (sesuai instruksi — UI Template sudah diterima).
Frontend tetap konsisten; `listMaster` per_page fix dari fase sebelumnya berlaku.

## 13. E2E results (Excel asli dari Panji)

| Test | Hasil |
|---|---|
| PICKBIN preview | 1000 rows → 254 baris data → **40 kandidat** (Pick bin BLANK) |
| PICKBIN process #1 | **40 ticket** dibuat (deferred, no tx) |
| PICKBIN process #2 (file sama) | **0 ticket baru** — 40 `ticket_exists` ✅ |
| CYCLE_COUNT preview | 11553 → 2642 valid (filter Approved+Confirmed) |
| CYCLE_COUNT process #1 | **2642 tx, 264.200 pts** |
| CYCLE_COUNT process #2 | **0 processed, 2642 duplicate** ✅ |
| MARKOUT process #1 | **31 tx, 158.700 pts** (1 per tanggal, metrik di metadata) |
| MARKOUT process #2 | **0 processed, 31 duplicate** ✅ |
| KPI summary | totalProductivity = **424.977** ✅ |

## 14. Build result

`npm run build` → **GREEN** (frontend, 4.9s)

## 15. Test result

- Backend SQLite: **165/165**
- Backend PostgreSQL: **165/165** (`--no-file-parallelism`)
- Frontend: **26/26**

## 16. Known issues

1. `productivity_rules` berisi ~214 baris (duplikat dari seed berulang) — resolve
   memakai version DESC sehingga aman, tapi perlu cleanup seed idempotent nanti.
2. Warehouse Excel (HNB) tidak match master warehouse → ticket pakai
   default_warehouse (WH01). Perlu mapping WH code → warehouse jika beda gudang.
3. Ticket PICKBIN dibuat dengan reporter = actor (user yang import). Jika crew
   mengambil ticket, reporter tetap import user — acceptable (audit via created_by).
4. `retention_policy` config ada tapi belum ada job pembersih file sementara.

## 17. Risks

- Import file besar (11.553 rows) butuh ±10-30s — belum di-async. Untuk puluhan
  upload/hari, pertimbangkan background queue (future phase).
- Per-row DB query untuk dedup → O(n) query per import; untuk skala besar bisa
  di-batch dengan preload set.

## 18. PostgreSQL compatibility

**VERIFIED**: migration 004+005 jalan di PG (wipms & wipms_test), suite PG 165/165,
query engine memakai parameterized SQL via adapter (portable). Tidak ada
SQLite-only syntax di engine. `resolveTaskType` tetap memakai `master_task_types`
(konsisten dengan schema saat ini — catatan PRD §18 soal `task_types` vs
`master_task_types` di dokumen sebelumnya, schema aktif = master_task_types).

## 19. Recommended next phase

1. **Import UI** (pilih template → upload → preview → confirm → result summary)
   — endpoint preview/process sudah siap, tinggal frontend
2. **Report/Export engine**: productivity report, KPI report, import history
3. **Async processing** untuk file besar (background job)
4. **Cleanup seed** productivity_rules (idempotent, hapus duplikat)

---
**HARD STOP — menunggu review Panji.**
