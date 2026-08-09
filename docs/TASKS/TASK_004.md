# TASK 004 — DASHBOARD & PRODUCTIVITY MONITORING UI

**Status:** READY FOR SIGN-OFF
**Date:** 2026-08-09
**Scope:** Dashboard role-aware (permission-driven, bukan role-name) yang consume API existing + 1 endpoint baru (`/api/v1/productivity/by-task-type`). No arch change, no framework migration, no duplicate endpoint, no frontend KPI calculation.

## Files changed (frontend)
- `src/pages/Dashboard.tsx` — rewrite total: role-aware sections, loading/error/empty/403 states, period filter (Today/Week/Month default Today), manual Refresh + auto-refresh 60s (no duplicate in-flight), responsive grid (4/2/1 col), recharts (Ticket Status, Productivity Trend, By Task Type), Recent Tickets table, Top/Bottom Performer.
- `src/services/dashboard.ts` (NEW) — wraps all dashboard API calls. Returns server values only; never computes points/KPI/SLA/achievement.
- `src/App.css` — added dashboard control/state classes (`.dash-controls`, `.period-switch`, `.refresh-btn`, `.skeleton`, `.error-state`, `.empty-state`, `.status-pill`, `.leaderboard-*`, responsive).
- `vite.config.ts` / `vitest.config.ts` (NEW) — split to avoid `vitest/config` × `vite` UserConfig type conflict.
- `vitest.setup.ts` (NEW) — jsdom `ResizeObserver` stub + cleanup.
- `tests/dashboard.test.tsx` (NEW) — 13 frontend tests (render, loading, error, empty, 403, RBAC view_own/view_all, leaderboard visibility, personal KPI hidden, ticket summary, refresh, filter, no-frontend-computation).
- `package.json` — added `recharts`, `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `jsdom`; scripts `test`/`test:watch`.

## Files changed (backend)
- `src/services/productivity.service.js` — `productivityByTaskType(period)` reads ONLY `productivity_transactions` (JOIN via `productivity_rules.rule_id → master_task_types`), SUM(points_earned) GROUP BY task_type. WIB period filter (today/week/month). Also added `achievement` to every KPI metric in `computeForUser` (server-computed; frontend only displays).
- `src/controllers/productivity.controller.js` — `byTaskType` handler.
- `src/routes/productivity.routes.js` — `GET /by-task-type` (requirePerm `productivity:view`).
- `tests/productivity-by-task-type.test.js` (NEW) — 6 tests (aggregation, no-ticket-compute, period today/month, void exclusion, empty).
- `tests/kpi.test.js` — updated `TARGET_ACHIEVEMENT` references → `PRODUCTIVITY_POINTS.achievement` (metric shape changed).

## API used
- `GET /api/dashboard` — ticket stats (open/process/done/overdue/total), productivityToday/Month, avgCompletionTime, productivityTrend[7d], top/bottomPerformer. (Legacy endpoint, reused — NOT duplicated.)
- `GET /api/v1/kpi/me` (kpi:view_own) — personal KPI metrics (actual/target/achievement from server).
- `GET /api/v1/kpi/team` (kpi:view_team/view_all) — team aggregates.
- `GET /api/v1/kpi/leaderboard` (kpi:view_all) — ranked board.
- `GET /api/v1/productivity/by-task-type?period=` (productivity:view) — NEW, aggregation from productivity_transactions.
- `GET /api/v1/tickets?per_page=10` (ticket:view_*) — recent tickets (already sorted DESC by created_at).

## RBAC behavior (source of truth = GET /api/v1/auth/me perms)
- `kpi:view_own` → personal KPI section visible.
- `kpi:view_all` → team KPI + leaderboard + top/bottom performer visible.
- `productivity:view` → productivity-by-task-type chart visible.
- No KPI perms → KPI sections hidden, notice shown; ticket operational data still visible.
- Any 403 from API → "Anda tidak memiliki akses ke data ini." state (no crash, no stack trace).

## Dashboard widgets
Total Ticket, Open, Process, Done, Avg Completion, Productivity Today/Month, KPI (actual/target/achievement), Ticket Status chart, Productivity Trend (7d), By Task Type chart, Leaderboard, Top/Bottom Performer, Recent Tickets.

## Productivity / KPI calculation source
- Points: `productivity_transactions.points_earned` (server).
- KPI: `kpi.service.js` reads `productivity_transactions` only.
- Achievement %: server-computed in `computeForUser` (`metric.achievement`); frontend displays, never calculates.

## Known limitations
- `by-task-type` aggregates by task type of the rule linked to each transaction; transactions without a rule (rule_id NULL) fall under 'Lainnya'.
- Period WIB enforced server-side (`date('now','+7 hours')`); frontend never uses browser timezone as source of truth.
