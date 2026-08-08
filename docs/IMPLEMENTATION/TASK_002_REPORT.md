# WIPMS — TASK 002 REPORT: Productivity Data Model + Quantity + Productivity Rule Engine

**Status:** COMPLETE (all 26 acceptance criteria met; STOP condition enforced)
**Date:** 2026-08-09
**Branch:** `feature/backend-foundation`
**Depends on:** TASK 001 (layered architecture) — merged before this task.

---

## 1. Summary

TASK 002 builds the **Productivity Engine** foundation that cleanly separates:

```
operational fact (ticket)  →  productivity rule  →  productivity transaction  →  (KPI in a later task)
```

Per the mandated architecture rule, the system does **not** go `ticket → KPI score`
directly. The `productivity_transactions` table is the single source of truth for
productivity results. KPI, Dashboard, Leaderboard and Daily Report engines are
explicitly **out of scope** (STOP condition).

All calculations are **server-side**; the client never decides points. Points are
stored as **integer centi-points** (1.00 point = 100) to avoid floating-point drift.

---

## 2. Database changes (`backend/src/db.js`)

### Evolved `tickets`
- `quantity REAL` — operational quantity (nullable for non-quantity task types)
- `unit TEXT` — unit resolved from task type / rule
- `is_overdue INTEGER DEFAULT 0`

### Evolved `master_task_types`
- `code TEXT`, `category TEXT`, `default_unit TEXT`, `requires_quantity INTEGER`,
  `allows_custom_name INTEGER`, `display_order INTEGER`
- Added via **idempotent** `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` (safe on existing DBs)

### New `productivity_rules`
- `id, name, task_type_id (NULL=global), unit, points_per_unit, base_points`
- `min_points, max_points, priority_multiplier (JSON), sla_bonus_percent, sla_penalty_percent`
- `effective_from, effective_to, version, is_active, created_by, created_at`
- **Versioning:** editing a live rule is forbidden — `createVersion` closes the old
  row (`effective_to`, `is_active=0`) and inserts a new `version`. Historical
  transactions keep their snapshot, so old completions never change points.

### New `productivity_transactions`
- `user_id, source_type ('TICKET'), source_id, ticket_id, task_type_id, warehouse_id,
  area_id, priority_id`
- `quantity, unit`
- `rule_id, rule_version`
- `points_per_unit_snapshot, base_points_snapshot, priority_multiplier_applied, sla_adjustment_percent`
- `points_earned (INTEGER centi), calculation_note`
- `work_started_at, work_completed_at, duration_seconds, is_within_sla, period_date`
- **Idempotency:** `UNIQUE(source_type, source_id, is_void)` — a second complete
  returns the existing transaction instead of double-counting.
- Indexes: `user_id, ticket_id, task_type_id, period_date, created_at` on transactions;
  `task_type_id, effective_from, effective_to, is_active` on rules.

All schema is **append-only / idempotent** — no destructive migration, no PostgreSQL,
no Supabase (per hard constraints).

---

## 3. New repositories

- `backend/src/repositories/productivity.repository.js`
  - `resolveRule(taskTypeId, completedAt)` — picks the rule **effective at completion
    time** (`effective_from <= completedAt < effective_to OR effective_to IS NULL`,
    `is_active=1`), with global-rule fallback.
  - `insertTransaction` — catches `SQLITE_CONSTRAINT_UNIQUE` and returns the existing row.
  - `insertRule, closeRule, setActive, listRules, findLatestRule` — version management.
  - `listTransactions, getById, sumPoints` — read/audit.

---

## 4. New services

- `backend/src/domain/points.js` — pure centi-point math (`computeCentiPoints`,
  `toDisplayPoints`, `fromDisplayPoints`). No float drift.
- `backend/src/services/productivity.service.js`
  - `resolveActiveRule` — throws `PRODUCTIVITY_RULE_NOT_FOUND` if none applies
    (completion is **rejected**, never silently 0).
  - `calculateProductivity` — `base_points + (quantity × points_per_unit)` × priority
    multiplier × SLA factor, clamped to `[min,max]`.
  - `calculateSlaAdjustment` — MET / MISSED from `duration_seconds` vs SLA target.
  - `createForTicket` — builds the fully-snapshotted transaction.
  - `createRule, createVersion, setActive` — rule management (Super User / Admin).

Controller → Service → Repository layering enforced. No SQL in services/controllers.

---

## 5. New API endpoints

All under `/api/v1/productivity`, RBAC-enforced:

| Method | Path | Permission |
|---|---|---|
| GET | `/transactions` | `productivity:view` |
| GET | `/transactions/:id` | `productivity:view` |
| GET | `/rules` | `productivity:rule:view` |
| GET | `/rules/:id` | `productivity:rule:view` |
| POST | `/rules` | `productivity:rule:create` |
| POST | `/rules/:id/version` | `productivity:rule:update` |
| PUT | `/rules/:id/activate` | `productivity:rule:activate` |
| PUT | `/rules/:id/deactivate` | `productivity:rule:activate` |

Object-level scoping: non-`view_all` users see only their own transactions (handled in
`listTransactions` via `req.user._canViewAll`).

---

## 6. Productivity calculation examples (verified by tests)

| Task | Quantity | Unit | Rule ppu | Base | Priority | SLA | Points (centi) | Display |
|---|---|---|---|---|---|---|---|---|
| Add BIN | 1 | BIN | 1.00 | 0 | ×1.00 | — | 100 | 1.00 |
| Add BIN | 5 | BIN | 1.00 | 0 | ×1.00 | — | 500 | 5.00 |
| Cycle Count | 100 | LOCATION | 1.00 | 0 | ×1.00 | — | 10000 | 100.00 |
| Mark Out | 50 | ITEM | 0.50 | 0 | ×1.00 | — | 2500 | 25.00 |
| Relocation | 30 | LOCATION | 1.00 | 0 | ×1.00 | — | 3000 | 30.00 |
| Cycle Count | 100 | LOCATION | 1.00 | 0 | ×1.00 | +10% | 11000 | 110.00 |
| Cycle Count | 100 | LOCATION | 1.00 | 0 | ×1.00 | −20% | 8000 | 80.00 |

`points_earned` stored as integer centi-points; API returns `displayPoints` decimal.

---

## 7. Rule versioning implementation

- `createVersion(id, data, actor)` closes the current row (`effective_to = new
  effective_from`, `is_active = 0`) and inserts a new row with `version + 1`.
- `resolveActiveRule` always selects the version whose `effective_from <= completedAt`
  and (`effective_to IS NULL` OR `completedAt < effective_to`) and `is_active = 1`.
- A completion on 2026-08-01 uses v1; a completion on 2030-01-02 (after a v2 effective
  2030-01-01) uses v2. Historical transactions are untouched.

**TEST 6** proves: old transaction keeps v1 points, new transaction uses v2.

---

## 8. Ticket completion integration

`completeTicket` (in `ticket.service.js`) now runs **atomically** inside a DB
transaction:

1. Validate permission → existence → state (PROCESS)
2. Validate required quantity (reject if `requires_quantity` and `quantity IS NULL`)
3. Resolve active rule at `completedAt` (reject if none → `PRODUCTIVITY_RULE_NOT_FOUND`)
4. Complete ticket + insert productivity transaction + write history
5. **Rollback all** if any step fails (verified by TEST 14)

Frontend `points` field is ignored — server computes everything.

---

## 9. Idempotency implementation

`UNIQUE(source_type, source_id, is_void)` on `productivity_transactions`. A second
`POST /tickets/:id/complete` returns the existing transaction (no new row). Live E2E
confirmed: first complete → 200 + transaction; second complete → 409 `ALREADY_IN_STATE`,
**no double point**.

---

## 10. SLA implementation

`calculateSlaAdjustment` compares `duration_seconds` to the task type's SLA target
(PRD §29: LOW 4h / MEDIUM 2h / HIGH 1h / CRITICAL 30m). Within SLA → `sla_bonus_percent`
(e.g. +10%); past → `sla_penalty_percent` (e.g. −20%). The factor is stored on the
transaction as `sla_adjustment_percent`. **No KPI SLA** is produced (out of scope).

---

## 11. Security validation

- All points computed **server-side**; client `points` field ignored (TEST 11).
- RBAC enforced at route level via `requirePerm` (DB-backed, permission not role-name).
- Staff without `productivity:rule:create` → **403** (TEST 15).
- Super User / Admin can manage rules → **201**.
- Error envelope never leaks SQL / stack / secrets (carried over from TASK 001).

---

## 12. Tests

- `backend/tests/productivity.test.js` — **17 tests** covering the brief's TEST 1–15
  (math, versioning, missing-rule rejection, required-qty, negative-qty, double-
  completion, fake-points-ignored, SLA bonus/penalty, atomic rollback, RBAC).
- `backend/tests/fixtures.js` extended to seed task-type metadata + default rules so
  TASK 001 regression tests still pass.

**Result: `npx vitest run` → 35 passed (18 TASK 001 + 17 TASK 002).**

Live E2E against production `wipms.db` (port 4200) additionally confirmed: create with
quantity, claim, complete → 100.00 points, double-complete → 409, required-qty missing
→ 400, negative-qty → 400, staff create rule → 403, Super User version → 201 v2.

---

## 13. Test results

```
Test Files  2 passed (2)
Tests       35 passed (35)
```

---

## 14. Existing functionality verification

- TASK 001 layered API (auth, tickets CRUD, claim, complete, history, audit) — **still green**.
- Legacy `/api/*` monolith routes — untouched (no breaking change).
- Existing tickets with no quantity are **not** retro-fitted with fake productivity
  (backward-compatible: no fabricated numbers).

---

## 15. Known issues / follow-ups

1. **Frontend** only covers `CreateTicket` quantity+unit (minimal per §21). A
   productivity transaction viewer / dashboard is a later task.
2. **Daily Report** source type is reserved (`source_type` nullable-ready) but the
   Daily Report engine is not built yet (per §15, future sources: Ticket, Daily Report,
   Cycle Count, Stock Opname, Mark Out all feed `productivity_transactions`).
3. **`/api/dashboard` 404** (pre-existing duplicate route in `server.js`, line 181) —
   out of TASK 002 scope; carry to a backend bugfix task.
4. **Gemini API key** still present in git history (commit `f43c6c9`); rotate manually.

---

## 16. Next recommended task

**TASK 003 — Backend bugfix pass** (atomic claim already done in TASK 001; remaining:
SLA config per priority, duplicate `/api/dashboard` route, GET `/api/tickets/:id`,
write integration tests) — **or** proceed to the **KPI Engine** (TASK 00X) which
consumes `productivity_transactions` as its source of truth.

Per the STOP condition, **no KPI Engine, Dashboard, Leaderboard, Daily Report,
Excel export, Supabase migration, or PostgreSQL work was started.**
