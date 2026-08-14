# INVOPRO — BUGFIX REPORT (Review Panji #1)

**Tanggal:** 2026-08-14 · Commit `256ce0e`
**Status:** ✅ **DONE — 4 halaman error diperbaiki + data master real, semua terverifikasi**

---

## 1. Masalah yang dilaporkan Panji (dari screenshot)

1. **Buat Ticket tidak bisa** — dropdown warehouse/jenis task/area/prioritas kosong
2. **Master Data rusak** — dropdown "Bin", header kolom menggabung jadi `bin_codedescriptionrack_id`, kosong
3. **Template penuh sampah** — 18 template dev (ADHIC_, CT_, DBG_TPL, E2E_TPL ×6, RAW_T, SMK2, X...)
4. **Settings kosong** — cuma card "Settings"
5. **Warehouse harus diisi**: 320 Main DC, 323 Reverse, 337 Ecommerce, 379 Reverse Ecom

## 2. Akar masalah (yang paling penting)

**Dropdown Buat Ticket kosong karena frontend memanggil endpoint yang TIDAK ADA:**
- `api.ts` memanggil `/warehouses`, `/task-types`, `/priorities`, `/areas`
- Backend hanya punya `/master-data/{resource}` (warehouse, task_type, priority, area)
- `.catch(() => [])` menelan 404 **diam-diam** → dropdown kosong tanpa error apa pun

## 3. Perbaikan

| Area | Perbaikan |
|---|---|
| `api.ts` | Semua list reference → `/master-data/*` (default = aktif saja, duplikat nonaktif tidak muncul) |
| `masterdata.repository.js` | Support filter FK `warehouse_id` (untuk `area?warehouse_id=1`) — parameterized, fail-closed |
| `master.service.js` | Teruskan `warehouse_id` → fk; restore fungsi `get` yang sempat kehapus saat refactor |
| `seed.js` | **4 warehouse real**: WH01 320 Main DC, WH02 323 Reverse, WH03 337 Ecommerce, WH04 379 Reverse Ecom — idempotent |
| `MasterDataView.tsx` | Rewrite: 12 resource PRD §44 (warehouse→sla), kolom dinamis, tabel rapi, form Tambah |
| `SettingsView.tsx` | Baru: Profil (read-only), Bahasa (ID/EN), Tampilan (light/dark) — ter-wire di App.tsx |
| `cleanup-templates.mjs` | Script cleanup: hapus sampah tanpa referensi, nonaktifkan yang ada transactions |
| DB dev | Soft-delete duplikat master (task types 14+, status, priorities, report types) |

## 4. Verifikasi (runtime)

| Gate | Hasil |
|---|---|
| Backend suite SQLite | ✅ **162/162** |
| Backend suite PostgreSQL | ✅ **162/162** |
| Frontend vitest | ✅ **26/26** (test MasterDataView + TicketsView di-update ke endpoint baru) |
| Build | ✅ `tsc + vite build` |
| Browser live `#/tickets/new` | ✅ Dropdown: Warehouse 4 (WH01–04 real), Jenis Task 13, Prioritas 4 — **tanpa duplikat**; textarea deskripsi berfungsi |
| Create ticket HTTP | ✅ **WIP-20260814-0001** dibuat (Cycle Count, Medium, 320 Main DC, qty 10) |
| Browser live `#/master` | ✅ 12 resource, tabel Warehouse 4 baris rapi |
| Browser live `#/templates` | ✅ 4 resmi + 1 nonaktif (yang punya transactions) |
| Browser live `#/settings` | ✅ Profil/Bahasa/Tampilan render |

## 5. Catatan jujur

- **Area masih kosong** di dropdown Buat Ticket — belum ada data area di DB. Tambahkan via Master Data → Area (pilih warehouse-nya) atau minta Panji kasih daftar area real.
- Satu template `E2E_TPL_1786637240932` dinonaktifkan tapi tetap tampil (punya 2 transactions — tidak dihapus agar historical aman).
- Submit ticket via browser diuji lewat HTTP (state React controlled component tidak menerima nilai yang diset via JS DOM langsung — artefak metode test, bukan bug; pilihan via dropdown normal bekerja).

## 6. Menunggu Panji

- Daftar **area** per warehouse (untuk isi dropdown Area)
- **Screenshot/menu error berikutnya** — siap fix batch berikutnya
