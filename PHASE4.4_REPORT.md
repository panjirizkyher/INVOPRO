# PHASE4.4_REPORT.md

## PHASE 4.4 — Dashboard

**Status: PASS.** Build hijau (`tsc --noEmit && vite build`), 23/23 vitest hijau (termasuk 1 test Dashboard baru yang
membuktikan data berasal dari endpoint backend NYATA, bukan lokal). 0 Supabase runtime dependency, 0 mock/dummy KPI.
Backend Phase 3 & Template Engine tidak diubah. Frontend WIPMS tetap production; `WIPMS-LOVA` reference-only.

### Acceptance (user) — hasil
- UI/UX mengikuti WIPMS-LOVA sebagai reference: `StatCard` di-port visual dari Lovable, layout grid 4-kolom,
  chart panel (bar/pie) + leaderboard table. (Reference visual, bukan logic.)
- Semua angka/chart dari WIPMS API/PostgreSQL: Dashboard memanggil `GET /kpi/summary`, `GET /kpi/leaderboard`,
  `GET /kpi/history`. React HANYA render JSON — tidak ada perhitungan poin/rate/SLA di React.
- Tidak ada mock/dummy/static KPI: test membuktikan nilai `350/1200/87.5%/95.2%` di-render verbatim dari API JSON.
- Tidak import kpi-engine Lovable / business logic Supabase (chart wrapper `ui/charts.tsx` murni presentasi recharts).
- Tidak ubah Template Engine Phase 3. Tidak ubah backend production.
- Dashboard permission-aware: leaderboard/history/chart hanya render jika `hasPerm('kpi:view_all')`.
- `npm run build` + seluruh test green (23/23).

### ⚠️ ENDPOINT GAP (dilaporkan, TIDAK diubah tanpa approval)
`src/lib/api.ts` punya method `api.kpiDashboard()` yang memanggil **`GET /api/v1/kpi/dashboard`** —
**endpoint ini TIDAK ADA di backend** (`src/routes/kpi.routes.js` hanya punya `/me`, `/users/:id`, `/team`,
`/leaderboard`, `/summary`, `/history`, `/rules`). Sebelumnya Dashboard (Phase 4.2) diam-diam memanggil endpoint
mati ini (akan 404/500 di production).

Tindakan yang diambil (minimal, tanpa ubah backend):
- `api.kpiDashboard` di-alias-kan ke **`/kpi/summary`** (endpoint NYATA yang mengembalikan agregat tim +
  top board). Dashboard sekarang menggunakan `kpiSummary()` / `kpiLeaderboard()` / `kpiHistory()` secara eksplisit.
- Tidak ada kode backend baru/diubah.

**Rekomendasi (butuh approval lo sebelum eksekusi):**
Opsi 1 — biarkan alias `/kpi/summary` (sudah jalan, no backend change).
Opsi 2 — tambah route `GET /kpi/dashboard` di backend yang menggabungkan summary+leaderboard+history dalam 1 call
(reuse `kpiService.computeTeam`/`rankPeriod`/`listResults`, tanpa schema change, tanpa ubah Template Engine).
  Ini purely convenience endpoint; tidak mengubah business logic.

### Files changed
- `src/components/Dashboard.tsx` — REWRITE: pakai `/kpi/summary`+`/kpi/leaderboard`+`/kpi/history`, StatCard grid,
  BarSeries (top performer), PieShare (distribusi poin per metric dari history), leaderboard table. Render-only.
- `src/components/ui/stat-card.tsx` — **BARU**: port visual `StatCard` dari Lovable (tanpa logic).
- `src/components/ui/charts.tsx` — **BARU**: wrapper recharts (BarSeries/LineSeries/PieShare), presentasi murni.
- `src/lib/api.ts` — `kpiDashboard` di-alias ke `/kpi/summary` (dokumentasi gap). `kpiSummary`/`kpiLeaderboard`/
  `kpiHistory` sudah ada & digunakan.
- `src/components/Dashboard.test.tsx` — REWRITE: membuktikan Dashboard memanggil endpoint NYATA
  (`/kpi/summary`, `/kpi/leaderboard`, `/kpi/history`) dan merender nilai API verbatim (no local computation).
- `src/lib/api.test.ts` — tetap hijau (13 test).

### Supabase / mock audit
- `grep supabase src` = 2 (1 comment `api.ts`, 1 label i18n `Realtime`) — 0 runtime dependency.
- Tidak ada mock/dummy data produksi. Test pakai fetch-stub (network replacement, bukan domain data).

### Issues / next
- Build warning: chunk > 500 kB (recharts). Bukan error. Bisa di-code-split nanti (Phase 4.14 hardening) — tidak
  memengaruhi acceptance.
- `lucide-react` di package.json `^1.31.0` (terlanjur di Phase 4.2); StatCard/charts pakai ikon lucide —
  install sudah resolve ke versi tersedia. Akan dikonsolidasi versinya di hardening.

### Next: PHASE 4.5 — Tickets (tunggu approval). JANGAN lanjut sebelum approval.
