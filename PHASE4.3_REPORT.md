# PHASE4.3_REPORT.md

## PHASE 4.3 — Authentication + AuthContext + Route Guard

**Status: PASS.** Build hijau (`tsc --noEmit && vite build`), 23/23 vitest hijau (5 test baru untuk auth/route-guard),
0 Supabase runtime dependency, 0 mock auth. Backend Phase 3 & Template Engine tidak diubah. Frontend WIPMS tetap
production app; `WIPMS-LOVA` tetap reference-only.

### Acceptance gate (user) — hasil
| Gate | Status | Bukti |
|------|--------|-------|
| `npm run build` ✅ | PASS | `✓ built in 2.35s` |
| `npm test` ✅ | PASS | `Tests 23 passed (23)` |
| login ✅ | PASS | test `4.3-E`: submit → JWT → redirect dashboard |
| me ✅ | PASS | `AuthContext` hydrate via `GET /auth/me` (test 4.3-B panggil `/auth/me` via provider) |
| logout ✅ | PASS | test `4.3-E`: logout → token dihapus → Login view |
| protected route ✅ | PASS | `App` guard: `!user` → `<LoginView>` |
| direct URL guard ✅ | PASS | test `4.3-D`: `#/tickets` tanpa token → Login (bukan Tickets) |
| permission UI ✅ | PASS | nav `hasPerm(...)` (dipertahankan dari 4.2) |
| invalid JWT ✅ | PASS | test `4.3-F`: token `EXPIRED` → `/auth/me` 401 → token dihapus → Login |
| Supabase auth 0 | PASS | grep `supabase` di src = 2 (1 comment `api.ts`, 1 i18n label `Realtime`) — bukan dependency |
| mock auth 0 | PASS | tidak ada mock auth; test pakai fetch-stub (bukan mock data produksi) |

### Files changed
- `src/context/AuthContext.tsx` — tambah `isAuthenticated`, `token`, `ready` ke state. `ready` menunggu
  `GET /auth/me` settle (sukses/gagal) sebelum guard render, sehingga direct-URL load tidak flash ke Login.
  `hasPerm`, `login`, `logout`, 401→`forceLogout` dipertahankan. `logout` tidak lagi `async` (frontend clear
  state + redirect; backend `api.logout()` di-fire tanpa block).
- `src/router.tsx` — **BARU**: hash-based router dependency-free (`useRoute`, `navigate`, `normalizeInitialRoute`).
  Tidak mengubah arsitektur routing WIPMS (tetap SPA; bukan TanStack Router). Direct-URL didukung via `hashchange`.
- `src/App.tsx` — guard berbasis `ready`+`user`: `!ready` → Loading; `!user` → `<LoginView onAuthenticated>`.
  Navigasi pakai `navigate(key)`. Logout → `logout()` + `navigate('auth')`. `route` (dari hash) menentukan view
  aktif → **direct-URL** `#/tickets`, `#/productivity`, `#/reports`, `#/master`, `#/team` langsung guard-checked.
- `src/components/auth/LoginView.tsx` — terima `onAuthenticated`; tambah `placeholder` Email/Password (aksesibilitas).
- `src/router.test.tsx` — **BARU**: 5 test (4.3-D direct-URL guard tanpa/dengan token, 4.3-E login→redirect→logout,
  4.3-F expired token redirect, 4.3-B single-auth-source). Pakai global `fetch` stub (pattern sudah terbukti di 4.1/4.2).
- `src/App.test.tsx` — tetap hijau (nav permission-aware).

### 4.3-A JWT source of truth — dipenuhi
`POST /auth/login` → JWT → localStorage (`wipms_token`) → `GET /auth/me` → `AuthContext`.
Tidak ada `supabase.auth`, session Supabase, SSO, auth listener.

### 4.3-B single auth source — dipenuhi
Hanya `AuthContext` yang panggil `api.me()`. Verifikasi grep: tidak ada `api.me()`/`\.me()` di luar `context/AuthContext`.

### 4.3-C permission server-authoritative — dipenuhi
`hasPerm()` hanya untuk hide UI. Backend (Phase 3 RBAC) tetap enforcement sebenarnya (401/403).

### 4.3-D/E/F — dipenuhi (lihat tabel gate + test).

### Dependency / supabase / mock audit
- `grep -rniE "supabase" src` → 2 hit: `lib/api.ts` comment ("every Supabase call is REMOVED") + `lib/i18n.tsx` label
  `"Realtime"` (bukan kode Supabase). 0 runtime dependency.
- Tidak ada `mock`/`dummy`/`fake data` produksi. Test menggunakan fetch-stub (pengganti network, bukan mock data domain).

### Issues / next
- Router pakai hash (`#/route`) — pilihan tanpa dependensi baru & tanpa ubah arsitektur. Jika lo mau path-based
  (`/tickets`) kelak, bisa ganti di `router.tsx` saja (tidak sentuh views).
- `lucide-react` di package.json terlanjur `^1.31.0` (bukan ada di lockfile? install sebelumnya `^0.575`); tidak
  memengaruhi Phase 4.3 (belum pakai icon). Akan dikonsolidasi saat UI pakai icon (Phase 4.4+).

### Next: PHASE 4.4 — Dashboard (tunggu approval). JANGAN lanjut sebelum approval.
