# INVOPRO — P-1 REPORT: Rebrand Visual WIPMS → INVOPRO

**Tanggal:** 2026-08-14
**Branch:** `feature/backend-foundation` · Commit `fcc941c`
**Status:** ✅ **DONE — login screen + brand sesuai reference Lovable**

---

## 1. Ringkasan

P-1 mengubah identitas aplikasi dari WIPMS menjadi **INVOPRO (Inventory Productivity & Operations)** sesuai PRD §71: *"yang boleh berubah hanya: nama aplikasi dari WIPMS menjadi INVOPRO, data, icon jika diperlukan, teks..."*. Login screen di-rewrite mengikuti **screenshot Lovable** yang diberikan Panji (split-screen: hero navy kiri + form kanan).

## 2. Verifikasi (runtime)

| Gate | Hasil |
|---|---|
| Vitest frontend | ✅ 25/25 (router.test di-update ke locator baru) |
| Build | ✅ `tsc --noEmit && vite build` hijau (hanya chunk-size warning, non-blocking) |
| Live browser `:5173` | ✅ Title "INVOPRO — Inventory Productivity & Operations"; login render: hero "Setiap pekerjaan tercatat. Setiap menit terukur.", button "Lanjut dengan Google", divider "ATAU", field Email/Kata Sandi, "Masuk", "Lupa kata sandi?" |
| Backend `:4000` | ✅ up, auth guard aktif (401 tanpa token) |
| Login flow | ✅ dibuktikan test 4.3-E (login → dashboard → logout) |

## 3. Perubahan

| File | Perubahan |
|---|---|
| `frontend/src/lib/i18n.tsx` | `app.name` → INVOPRO; tagline → "Inventory Productivity & Operations"; tambah `app.heroTitle`, `app.heroDesc`, `app.fullName`, `auth.invalid`, `auth.resetSoon`, `auth.googleSoon` |
| `frontend/src/components/auth/LoginView.tsx` | Rewrite split-screen ala Lovable: panel navy kiri (logo + hero title/desc + full name), kanan (Google btn + divider + form email/password + Masuk + Lupa kata sandi toggle + pesan pendaftaran ditutup). **Hapus hardcoded default `su@wipms.com`/`password123`** |
| `frontend/src/App.tsx` | Brand sidebar `WIPMS` → `{t('app.name')}` |
| `frontend/index.html` | `<title>` → "INVOPRO — Inventory Productivity & Operations" |
| `frontend/src/router.test.tsx` | Locator login: `getByPlaceholderText('Email')` + click `Masuk` |

## 4. Catatan jujur

- **Google OAuth & Forgot Password = placeholder** (klik → pesan "tersedia di rilis berikutnya"). Backend-nya masuk **P-2 Auth & Settings** (GAP-3). UI-nya sudah tampil sesuai reference; handler jujur, tidak mengaku sudah jalan.
- Layout/desain lain (sidebar navy, dashboard, header) TIDAK diubah — sudah sesuai reference dari Phase 4.x sebelumnya.
- Visual check dashboard interior: diserahkan ke Panji via browser langsung (`http://localhost:5173` — dev server + backend masih hidup).

## 5. Next (menunggu GO)

- **P-2 Auth & Settings**: Google OAuth backend, forgot password (route + email), settings CRUD (app name/logo/timezone/date format)
- **P-3 Report Center**: backend report engine + UI (gap P0 terbesar)
- **P-4 Export Engine**: spec appendix (multi-sheet, summary/detail, grouping, INVOPRO_* naming)

---
*Verifikasi nyata: vitest 25/25, build hijau, browser live. Tidak ada dummy data.*
