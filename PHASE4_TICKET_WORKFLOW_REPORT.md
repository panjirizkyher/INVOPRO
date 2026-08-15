# PHASE — Ticket Workflow (Functional) — REPORT

**Tanggal:** 2026-08-13. Fokus: fungsi nyata alur ticket (bukan visual).

## Acceptance Gates

| Gate | Status | Bukti |
|------|--------|-------|
| Build green (`tsc --noEmit && vite build`) | ✅ | `✓ built in 4.41s` |
| Vitest 25/25 green | ✅ | `Test Files 8 passed · Tests 25 passed` |
| Endpoint yang dipakai benar-benar ada (verifikasi vs backend live) | ✅ | lihat E2E di bawah |
| Tidak ada endpoint palsu / fallback diam-diam | ✅ | tidak ada mock; image pakai `/uploads/<uuid>` nyata |
| Data 100% dari backend/API nyata | ✅ | tidak ada dummy production |

## Yang dikerjakan

### 1. Finalize test → 25/25
Test "create ticket → POST" gagal karena timing/selector; diselesaikan dengan `findByLabelText` + `getByRole('button',{name:/Buat Ticket/})`.

### 2. Backend gap fix — image 404 (diizinkan, kecil & perlu)
Lovable/Phase 4.5 melaporkan: upload jalan tapi attachment **tidak bisa ditampilkan** (tidak ada route serve).
- **Fix:** tambah `app.use('/uploads', express.static(UPLOAD_DIR))` di `src/server.js` (1 baris). File upload tersimpan sebagai UUID di folder `uploads/` (di luar web root) → sekarang bisa diakses `http://…/uploads/<uuid>.<ext>`.
- **Verifikasi:** `curl /uploads/<uuid>.png` → **HTTP 200**.

### 3. api.ts
- `commentTicket` → body `{message}` (backend `commentSchema` butuh `message`, bukan `text`).
- `ticketImageUrl(id, filePath)` → `API_BASE(/api/v1 dihapus)/uploads/<filePath>` (filePath = UUID dari `ticket_images.file_path`). Tidak lagi menunjuk ke route GET palsu.

### 4. TicketDetail.tsx (BARU — `src/components/tickets/TicketDetail.tsx`)
Render dari `GET /tickets/:id` (`{ticket, comments, history, images}`):
- Header: ticket_no, status/priority/SLA badge, PIC, reporter, SLA (menit), **timer** (processing_seconds), qty/unit, created date.
- **Workflow actions (permission-gated):**
  - `OPEN` + `ticket:claim` → tombol "Ambil Tugas" → `POST /tickets/:id/claim` (set `start_time`, status→Claimed).
  - `PROCESS` (Claimed/Process) + `ticket:complete` → tombol "Selesaikan" → `POST /tickets/:id/complete` (set `finish_time`, hitung `processing_seconds`, status→Done).
- **Comments:** list + tambah (`POST /tickets/:id/comments`, `{message}`) — gated `ticket:comment`.
- **Attachments:** grid gambar/PDF + upload (`POST /tickets/:id/images`) — gated `ticket:upload`; display via `<img src={ticketImageUrl(...)}>`.
- **Timeline:** `history` entries.
- Loading / empty / error states jujur (tidak ada mock).

### 5. Routing + navigasi
- `App.tsx`: `tickets/:id` → `<TicketDetail id onBack/>`.
- `TicketsView`: baris tabel & kartu mobile **klik → detail**; tombol "Ambil Tugas" `stopPropagation` agar tidak memicu navigasi.

### 6. i18n
Tambah `ticket.writeComment` (sudah ada `ticket.addComment` → diganti ke `writeComment` sesuai pemakaian).

## Verifikasi End-to-End vs Backend LIVE (bukti nyata, bukan unit test)

Skrip throttled (hindari rate-limiter backend) terhadap `:4000`:

```
CREATE   → 201  status=Open        ticket_no=WIP-20260813-0003
CLAIM    → 200  status=Claimed     pic=Super User, start_time=SET
COMPLETE → 200  status=Done        finish_time=SET, processing_seconds=1
COMMENT  → 201  inserted "verify comment works"
DETAIL   → 200  (ticket + comments + history + images)
UPLOAD   → 200  file_path=bb29843c-….png
/uploads/<file> → HTTP 200   ← image 404 gap RESOLVED
```

Alur penuh: **User → Create → DB → List muncul → Claim (timer mulai) → Complete (timer selesai, durasi terhitung) → Comment → Upload → Display attachment** — SEMUA via endpoint backend nyata.

## Issues / Catatan
- **Rate-limiter backend agresif** (~1 req/1–2 detik per IP). Bukan bug app, tapi saat load-test burst perlu jeda. Di browser normal (interaksi manusia) tidak akan kena.
- `GET /tickets` di lokal SQLite tidak punya tabel `statuses` seed (migrasi belum jalan di lokal), tapi backend tetap jalan karena seed status dilakukan di startup/service. Tidak menghalangi fungsi.
- Tombol "Process" eksplisit tidak dibuat: workflow `OPEN→claim→PROCESS→complete→DONE`; claim langsung ke status PROCESS (sesuai `ticket.workflow.js` — "Claimed" adalah alias PROCESS). Ini sudah benar secara domain.

## Status
BUILD ✅ · TEST 25/25 ✅ · FUNCTIONAL ✅ · VISUAL (dasar P1–P5) ✅ (sudah lo approve 90% match).

**HARD STOP — menunggu review lo sebelum lanjut ke sub-fitur berikutnya** (mis. filter/search server-side, RBAC edge cases, atau production hardening).
