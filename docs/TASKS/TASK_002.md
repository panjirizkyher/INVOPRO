# TASK 002 — Productivity Engine (Quantity + Rule Versioning + Transactions)

**Status:** READY FOR SIGN-OFF (final hardening complete)
**Date:** 2026-08-09
**Scope:** Finalization only. No architecture change, no DB migration, no new project, no Flutter.

---

## 1. Tujuan

Implementasikan engine produktivitas sesuai PRD §33, §42:

- Poin dihitung dari **fakta operasional** (ticket + quantity) × **aturan** (rule), bukan hardcoded.
- Aturan **berversi** (`effective_from`/`effective_to`), perubahan bobot tidak menulis ulang histori.
- Setiap penyelesaian ticket menciptakan **productivity transaction** yang menyimpan snapshot rule (traceability).
- Perhitungan **server-side** — client tidak pernah menentukan poin.
- Penyelesaian ticket **atomic**: ticket → DONE + transaction + history dalam satu transaksi; rollback bila gagal.

## 2. Implementasi

- `src/domain/points.js` — matematika centi-point (1.00 = 100 int, hindari float drift).
- `src/domain/ticket.workflow.js` — state machine OPEN→PROCESS→DONE, reject lompatan ilegal.
- `src/services/productivity.service.js` — resolveActiveRule, calculateProductivity, createForTicket, rule versioning (createVersion), SLA adjustment.
- `src/services/ticket.service.js` — completeTicket: validate → resolve rule → **transaction** (complete + insert transaction + history) → audit + notification.
- `src/repositories/productivity.repository.js` — insertTransaction idempoten via UNIQUE(source_type, source_id, is_void).
- `src/validators/schemas.js` — createTicketSchema (quantity diketik dari request, divalidasi server-side).

## 3. Endpoint yang berubah

Tidak ada penambahan endpoint baru di TASK 002. Yang diubah perilaku:

- `POST /api/v1/tickets` — sekarang menerima & validasi `quantity`/`unit` (unit default dari master_task_types).
- `POST /api/v1/tickets/:id/complete` — sekarang memicu perhitungan produktivitas server-side + transaction atomik. Menolak bila (a) bukan PIC & tak punya `ticket:update`, (b) requires_quantity tapi qty null, (c) tak ada rule aktif.

## 4. Database changes

Tabel yang digunakan (sudah ada sejak TASK 001, tidak dimigrasi):

- `productivity_rules` — `version`, `effective_from`, `effective_to`, `is_active`, `points_per_unit`, `base_points`, `priority_multiplier`, `sla_bonus_percent`, `sla_penalty_percent`.
- `productivity_transactions` — `source_type`, `source_id`, `ticket_id`, `rule_id`, `rule_version`, `points_per_unit_snapshot`, `base_points_snapshot`, `quantity`, `unit`, `points_earned`, `calculation_note`, `is_void`.
- `tickets` — `quantity`, `unit`, `sla_minutes`, `start_time`, `finish_time`, `processing_seconds`.
- Constraint: `UNIQUE(source_type, source_id, is_void)` mencegah double transaction.

## 5. Productivity logic

```
points_earned (centi) =
  (base_points + quantity × points_per_unit)
  × priority_multiplier / 100
  × (1 + sla_adjustment_percent / 100)
lalu di-clamp ke [min_points, max_points] bila di-set.
```

Contoh: Cycle Count 100 LOCATION, ppu=100, priority MEDIUM (×1.00), SLA within (+10%):
`(0 + 100×100) × 1.00 × 1.10 = 11000 centi = 110.00 point`.

- Within SLA → bonus percent dari rule. Past SLA → penalty percent.
- Historical transaction menyimpan `rule_version` + `points_per_unit_snapshot` → perubahan rule di masa depan tidak mengubah transaksi lama.

## 6. Security rules

- Authentication wajib di semua route (`authenticate` middleware).
- Authorization backend (RBAC) via `requirePerm` + object-level check (PIC only untuk complete).
- User **tidak bisa** mengubah poin (dihitung di server), `rule_id` (dari resolveActiveRule), `assigned_to` (claim atomic, PIC = caller), atau status langsung (updateTicket menolak `status_id`).
- Quantity divalidasi server-side (requires_quantity per task type).
- Frontend hiding bukan security — semua enforced di backend.

## 7. Test scenarios

Lihat `docs/TESTING/TASK_002_TEST_REPORT.md`. Cover A1–A20 (acceptance) + B1–B8 (integration) + C (atomicity) + D (DB integrity) + E (security).

## 8. Test result

- Unit + integration: **74 passed (74)** (api 18 + productivity 17 + acceptance 39).
- Build: PASS.
- Smoke: PASS.

## 9. Known limitations

- SLA `processing_seconds` dihitung dari `start_time`/`finish_time` (UTC ISO dari server), bukan JS timer murni — konsisten across refresh.
- Race condition claim di-handle via `claimAtomic` (UPDATE … WHERE pic_id IS NULL, 0 row = kalah). SQLite single-writer: concurrency tinggi (>30 user) tetap aman secara logika tapi perlu migrasi ke Postgres (lihat ARCHITECTURE_DECISION §6 trigger).
- Global rule (task_type_id NULL) dipakai sebagai fallback bila tak ada rule spesifik task type.
