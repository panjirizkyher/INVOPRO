# PHASE4.2_REPORT.md

## PHASE 4.2 — AppShell + Theme + Shared UI Components

**Status: PASS.** Build hijau (`tsc --noEmit && vite build`), 18/18 vitest hijau, 0 Supabase runtime
dependency pada komponen yang dipindahkan, tidak ada mock data, backend Phase 3 & Template Engine tidak diubah.

### Files changed
- `package.json` — tambah deps UI Lovable: `tailwindcss@4`, `@tailwindcss/vite`, `clsx`, `class-variance-authority`,
  `tailwind-merge`, `lucide-react`, `recharts`, `sonner`, `@tanstack/react-query`, + Radix UI primitives
  (dialog, dropdown-menu, label, select, tabs, avatar, separator, tooltip, scroll-area, progress, popover,
  navigation-menu, checkbox, switch, accordion, alert-dialog, collapsible, aspect-ratio, context-menu,
  hover-card, menubar, radio-group, slider, toggle, toggle-group).
- `vite.config.ts` — tambah `@tailwindcss/vite` plugin + alias `@` → `src`.
- `tsconfig.json` — `baseUrl` + `paths: { "@/*": ["src/*"] }`.
- `src/index.css` — Tailwind v4 entry + shadcn-style light/dark token variables (biar komponen Radix render).
- `src/App.tsx` — REWRITE jadi AppShell beneran: `SidebarProvider` + permission-aware `Sidebar` nav
  (pakai `useAuth().hasPerm`), `ThemeProvider`, `I18nProvider`, header dengan logout.
- `src/hooks/use-mobile.ts` — `useIsMobile` (pure, dibutuhkan sidebar; gak ada Supabase).
- `src/lib/utils.ts`, `src/lib/theme.tsx`, `src/lib/i18n.tsx` — di-copy dari Lovable (pure, no supabase).

### Components ported (presentation-only, dari `WIPMS-LOVA/src/components/ui/*`)
38 komponen UI di-copy ke `frontend/src/components/ui/` (button, card, badge, table, dialog, alert-dialog,
tabs, sidebar, sheet, dropdown-menu, select, label, input, textarea, separator, tooltip, scroll-area,
progress, popover, navigation-menu, checkbox, switch, accordion, alert, avatar, skeleton, sonner,
breadcrumb, collapsible, aspect-ratio, context-menu, hover-card, menubar, radio-group, slider, toggle,
toggle-group). **grep supabase di `components/ui` = 0.**

### Dependency changes
- Radix primitives yang TIDAK ada sebagai paket npm (badge, card, skeleton, breadcrumb, table, resizable)
  dibiarkan sebagai komponen lokal Lovable (sudah di-copy). `@radix-ui/react-resizable`, `react-resizable-panels`,
  `embla-carousel-react`, `cmdk`, `vaul`, `react-hook-form`, `input-otp` **BELUM di-install** (tidak dibutuhkan AppShell).

### NOT removed (per rule 17 — removal di PHASE 4.12)
Supabase masih ada di `WIPMS-LOVA` (reference, pristine). Di frontend WIPMS production, komponen yang
dipindahkan **bebas Supabase** (0 hit). Removal besar-besaran ditunda ke PHASE 4.12 setelah seluruh
replacement terbukti.

### UI yang sengaja DITUNDA (bukan blind-copy, rule 19)
Dihapus dari copy karena butuh dep berat / membawa logic Lovable:
- `calendar`, `carousel`, `chart`, `command`, `drawer`, `form`, `input-otp`, `resizable` (butuh embla/cmdk/vaul/RHF/input-otp/resizable-panels).
- `components/charts/*` dari Lovable — mengimpor `../kpi-engine` & `@/lib/format` (business logic Lovable).
  **DITOLAK** karena rule 9: frontend tidak boleh hitung KPI/productivity. Nanti di PHASE 4.6 charts dibuat
  pakai data WIPMS API + recharts langsung (tanpa kpi-engine Lovable).

### Tests
- `npx vitest run` → **18 passed (7 files)**. Tambah stub `window.matchMedia` di `src/test/setup.ts`
  (jsdom tidak punya matchMedia; dibutuhkan sidebar/use-mobile). Tidak ada test dihapus.
- `npm run build` → `tsc --noEmit && vite build` ✅ (dist/ 306 KB JS / 46 KB CSS).

### Acceptance checklist (point 20)
- [x] frontend build berhasil
- [x] existing tests tetap green (18/18)
- [x] AppShell visual dipindahkan (Sidebar + header + content)
- [x] sidebar/navigation permission-aware (`hasPerm`)
- [x] responsive layout (SidebarProvider + useIsMobile)
- [x] theme (ThemeProvider light/dark)
- [x] shared UI components (38 ported)
- [x] tidak ada Supabase runtime call pada component dipindahkan
- [x] tidak ada mock data
- [x] tidak ada perubahan backend Phase 3
- [x] tidak ada perubahan Template Engine
- [x] existing API client tetap digunakan (`api.ts` tidak diubah)
- [x] auth/permission architecture tidak rusak

### Issues / next
- `chart.tsx` (recharts wrapper shadcn) butuh tipe recharts versi tertentu; akan di-handle PHASE 4.6 saat
  bikin dashboard/productivity charts dari WIPMS API.
- Dep UI berat (embla/cmdk/vaul/RHF/input-otp/resizable-panels) di-install saat phase terkait membutuhkan.

### Next: PHASE 4.3 — Authentication + AuthContext + route guard (tunggu approval).
