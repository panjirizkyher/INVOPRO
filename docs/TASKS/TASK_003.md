# TASK 003 — KPI ENGINE

**Status:** READY FOR SIGN-OFF (final implementation + tests + API verification complete)
**Date:** 2026-08-09
**Scope:** KPI Engine per PRD + KPI_DESIGN + API_DESIGN. No architecture change beyond KPI layer.

## Precondition
TASK 002 FINAL & VERIFIED (74/74 → now part of 95/95).

## Principle (KPI_DESIGN §1)
FACT → productivity_transactions → KPI → report/dashboard.
**KPI reads ONLY `productivity_transactions`.** It never computes points from tickets.
(`src/kpi.js` legacy — which read tickets — was deleted.)

## What was built

### 1. KPI Rules (configurable + versioned) — `db.js` + `kpi.repository.js`
Table `kpi_rules` (metric-based):
`id, name, code, metric, target_value, unit, period_type, scope, ref_id,
effective_from, effective_to, is_active, version, created_by, created_at, updated_at`.
- `createRuleVersion()` inserts a NEW version and closes the previous active one
  (`effective_to` set, `is_active=0`). History never overwritten.
- Default seed rules (MONTHLY, GLOBAL): PRODUCTIVITY_POINTS=500, COMPLETION_RATE=95%,
  SLA_ACHIEVEMENT=90%, AVERAGE_COMPLETION_TIME=3600s, COMPLETED_TASKS=40, QUANTITY_COMPLETED=1000.

### 2. KPI Period (WIB / Asia-Jakarta) — `kpi.service.js`
- DB stores UTC; `period_date` is written as **WIB** at transaction time (fixed in
  `productivity.service.js` — previously UTC).
- `periodKeyFromTimestamp(ts, type)` → DAILY `YYYY-MM-DD`, WEEKLY `YYYY-WWW` (Monday-based),
  MONTHLY `YYYY-MM`, YEARLY `YYYY`.
- All queries filter on `period_date` (WIB), never server-local implicit timezone.

### 3. KPI Metrics (`computeForUser`)
- PRODUCTIVITY_POINTS = SUM(points_earned)
- TARGET_ACHIEVEMENT = actual / target × 100
- COMPLETION_RATE = completed / assigned × 100 (assigned = tickets with pic_id + period start)
- AVERAGE_COMPLETION_TIME = AVG(processing_seconds) of completed tickets
- SLA_ACHIEVEMENT = sla_met / (sla_met + sla_missed) × 100
- COMPLETED_TASKS = count of Done tickets
- QUANTITY_COMPLETED = SUM(quantity)

### 4. Per-user & 5. Team
- `computeForUser(userId, type, key)`
- `computeTeam(type, key)` — **denominators re-computed**, e.g. team completion rate =
  total_completed / total_assigned (NOT average of user completion rates).

### 6. Leaderboard — `rankPeriod(type, key, metric)`
- Default rank: PRODUCTIVITY_POINTS DESC. Metric is a parameter (pluggable).

### 7. Snapshot / History — `kpi_results`
- `recalculate(type)` rebuilds `kpi_results` from `productivity_transactions` (idempotent).
- Snapshot stores: `user_id, period_type, period_key, metric, actual_value,
  target_value_snapshot, achievement_value, rule_id, rule_version, calculated_at`.
- Changing a target later does NOT alter past snapshots (versioned target frozen at calc time).

### 8. Rebuild / Recalculate — `recalculate()`
- Re-derives all KPI from `productivity_transactions`. `kpi_results` is a cache, NOT source of truth.

### 9. API — `src/routes/kpi.routes.js` (mounted at `/api/v1/kpi`)
| Method | Endpoint | Permission |
|---|---|---|
| GET | /me | kpi:view_own |
| GET | /users/:userId | kpi:view_own (self) OR kpi:view_all (other) |
| GET | /team | kpi:view_team OR kpi:view_all |
| GET | /leaderboard | kpi:view_all |
| GET | /summary | kpi:view_all |
| GET | /history | kpi:view_all (paginated) |
| GET | /rules | kpi:configure |
| POST | /rules | kpi:configure |
| POST | /recalculate | kpi:configure |

All: auth required, permission enforced server-side (never frontend), pagination on list,
validated query, consistent error envelope `{success,error:{code,message}}`.

### 10–11. RBAC & Configuration
- Warehouse User: kpi:view_own (self only)
- Inventory Staff: kpi:view_own
- Leader/Supervisor: kpi:view_team (+ view_all for supervisor)
- Admin/Super User: kpi:view_all + kpi:configure (create/edit/activate rules, set targets & effective dates)
- Versioning: V1 target 500 (eff 2026-08-01), V2 target 600 (eff 2026-09-01) →
  August uses V1, September uses V2. Old versions closed, never overwritten.

## Verification
- KPI unit/integration tests: **21/21 PASS**
- Full regression (TASK 002 + 003): **95/95 PASS** (0 regression)
- Frontend build: **PASS**
- Live API smoke (port 4033): all endpoints + RBAC codes correct (200/403 per matrix above)

## Notes
- `kpi_scores` (legacy) removed; replaced by `kpi_results` (snapshot) + `kpi_rules` (metric).
- `server.js` dashboard + `/api/kpi/recompute` now use the new engine (`recalculate`).
- Seed bug `tt.all()` fixed in `seed.js` (was referencing undefined `tt`).
