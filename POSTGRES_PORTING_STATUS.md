# POSTGRES_PORTING_STATUS.md

**Task:** 005G Part 2 — port WIPMS application layer from synchronous SQLite `db.prepare()` to the async DB adapter (`src/db/adapter.js`), PostgreSQL-ready, SQLite stays default test driver.
**Status:** APPLICATION LAYER PORTED & FULL SUITE GREEN (152/152). **PostgreSQL LIVE VERIFIED** on VPS (Ubuntu 22.04 + PG 15 + Node 20). SQLite remains default/test driver.
**VPS PostgreSQL:** VERIFIED LIVE — migrate (39 statements) + seed (6 roles / 6 users / 108 perms) + HTTP smoke (login→create→claim→complete→productivity_transactions inserted into real PG). No mock used.

---

## A. Files ported to async adapter (production source)

| File | Change |
|------|--------|
| `src/repositories/masterdata.repository.js` | async + `RETURNING id` |
| `src/repositories/ticket.repository.js` | async + `RETURNING id` |
| `src/repositories/productivity.repository.js` | async + `RETURNING id` (handles PG `23505` unique) |
| `src/repositories/kpi.repository.js` | async + `RETURNING id` |
| `src/repositories/user.repository.js` | async |
| `src/repositories/audit.repository.js` | async |
| `src/repositories/import.repository.js` | async |
| `src/repositories/export.repository.js` | async |
| `src/services/kpi.service.js` | async; removed `strftime()`/`date()` (period computed in JS); `computeForUser`/`computeTeam`/`rankPeriod` now `await resolveKpiRule`/`resolveTarget` |
| `src/services/productivity.service.js` | async; removed `date('now')`/`strftime()`; **timezone fix** `wibPeriodKey`/`wibDate` parse as UTC (was double-shifting TZ) |
| `src/services/master.service.js` | async + await repo |
| `src/services/ticket.service.js` | async + `transaction()` async; claim/complete atomic; PIC check uses `await getPermissions(...).has(...)` |
| `src/services/auth.service.js` | async + await repo; `login`/`me` await `getPermissions` |
| `src/services/import.service.js` | async preview/confirm; **FIX** `preview` now `await importRepo.createJob` (was unawaited → `jobId` undefined) |
| `src/controllers/kpi.controller.js` | all service/repo calls awaited; `getUser` uses `await getPermissions(...).has(...)` |
| `src/controllers/productivity.controller.js` | all `prodService.*` awaited |
| `src/controllers/master.controller.js` | awaited |
| `src/controllers/ticket.controller.js` | awaited |
| `src/controllers/auth.controller.js` | awaited; `me` awaits service |
| `src/routes/import.routes.js` | `getDb().prepare` → `getDb().run/all` async |
| `src/server.js` | all handlers async; `datetime('now')`→`nowIso()`; `julianday` → JS; `strftime/date` → `substr`/JS |
| `src/seed.js` | async; `INSERT OR IGNORE` → idempotent insert-or-skip |
| `src/config/database.js` | `getDb()` returns the adapter; re-exports `nowIso`, `transaction` |
| `src/db/adapter.js` | SQLite path reuses SINGLE `db.js` ESM connection; `transaction` + `nowIso` exports |
| `src/middleware/rbac.middleware.js` | `getPermissions`/`requirePerm` now **async** (was sync → RBAC 500); `requirePerm` is async middleware |
| `src/middleware/auth.middleware.js` | `authenticate` now **async**; `userRepo.findById` correctly `await`ed (was unawaited → `req.user` was a Promise → all auth 500) |

## B. SQLite-specific code removed from production path

- `lastInsertRowid` → `INSERT ... RETURNING id` (adapter `insert()`)
- `datetime('now')` → `nowIso()`
- `julianday(finish)-julianday(start)` → JS Date diff
- `strftime('%Y-%m', ...)` / `date(...)` → `substr(col,1,N)` + JS date bounds
- `INSERT OR IGNORE` → idempotent insert-or-skip

## C. Static verification (grep on production source)

- `lastInsertRowid` in production executable code: **0**
- active `db.prepare(` in production code: **0**
- `INSERT OR IGNORE` executable: **0**

## D. Unit verification (REAL, not inspection)

Debug probe (seeded DB) + **full suite** confirmed the port works end-to-end:
- `ticketService.createTicket → claimTicket → completeTicket` persists a `productivity_transactions` row atomically ✓
- `config/database.js getDb()` returns the adapter (no more `.all is not a function`) ✓
- adapter uses ONE `db.js` connection (no dual-instance FK error) ✓
- **Timezone fix verified**: `wibPeriodKey('DAILY')` now returns correct WIB date on any machine TZ (was double-shifting) ✓
- **RBAC + auth regression fixed**: `getPermissions`/`requirePerm`/`authenticate` async-correct → no more 500 on every authed request ✓

## E. Test results — ACTUAL (vitest, SQLite driver)

- **FINAL: `npm test` → 152 passed / 152 total (10 files, 0 failed).** ZERO regression gate satisfied.
- Files adapted: `kpi.test.js` (21), `productivity.test.js` (17), `productivity-by-task-type.test.js` (6), `task002-acceptance.test.js` (39), `import.test.js` (15), `export.test.js` (7), `rbac-master.test.js`, `api.test.js`, `adapter.test.js` (1), master/kpi suites.
- Real 005G regressions found and fixed during test greening:
  1. `rbac.middleware` `getPermissions`/`requirePerm` not awaiting `listPermissionCodes` → 500 on every perm check.
  2. `auth.middleware` `authenticate` not awaiting `userRepo.findById` → `req.user` was a Promise → 500 on every authed route.
  3. `kpi.service` `computeForUser`/`computeTeam`/`rankPeriod` calling async `resolveKpiRule`/`resolveTarget` synchronously → achievement always null.
  4. **Timezone bug**: `wibPeriodKey`/`periodKeyFromTimestamp` double-shifted TZ → period filters (`today`/`month`) wrong on non-UTC TZ machines.
  5. `ticket.service` PIC/permission checks used `hasPermission` (now async) synchronously → non-PIC could complete tickets.
  6. `auth.service` `login`/`me` used `getPermissions` synchronously → iterable error, login 500.
  7. `import.service` `preview` not awaiting `createJob` → `jobId` undefined → confirm 400.
  8. `export.service` `exportEntity` not awaiting `fetchDashboard`/`fetchRows` → empty export.

## F. Blocker remaining

1. **Test-suite async adaptation — RESOLVED** (all 152 tests green on SQLite).
2. **Real PostgreSQL integration — RESOLVED (live-verified).** VPS Ubuntu 22.04 + PostgreSQL 15 + Node 20. `migrate-pg.js` applied 39 DDL statements (after reordering FK creation order — master data + users must precede tickets for PG); `DB_DRIVER=pg node src/seed.js` seeded 6 roles / 6 users / 108 perms. HTTP smoke on `DB_DRIVER=pg`: `/health` ok, login returned JWT, create ticket (id=1, Open), claim (pic set), complete (Done), and `SELECT count(*) FROM productivity_transactions WHERE ticket_id=1 AND is_void=0` → **1** — proving the adapter writes to real PostgreSQL. Smoke data was cleaned afterward.
   - Migration fix applied: `migrations/001-init-pg.sql` reordered so referenced tables (warehouses, master_departments, master_task_types, etc.) are created BEFORE `users`/`tickets` that FK to them (PostgreSQL rejects forward FK references; SQLite tolerates them).
   - `src/seed.js` hardened: `db.get(...).id` → safe lookup (`suRow?.id ?? 1`) because KPI seed reads admin user before users are inserted.

## G. Next steps (NOT yet done — hardening + deploy + commit)

1. **Hardening before go-live** (still TODO): helmet, CORS allowlist (`CORS_ORIGINS`), upload 10MB (`UPLOAD_MAX_BYTES` already 10485760), ticket-no race lock, graceful shutdown + pool close, PG pool SSL/`connectionTimeoutMillis`.
2. **Deploy**: Nginx(SSL via certbot/Let's Encrypt) → Node(PM2) → PostgreSQL; point `guardianinventory.my.id` to VPS IP `38.103.171.45`.
3. **Frontend**: build React/Vite, set `VITE_API_BASE`, deploy (Netlify or same VPS).
4. **Commit** after hardening + lo approval (RULE 8).

**No commit performed** (per user instruction / audit gate).

| File | Change |
|------|--------|
| `src/repositories/masterdata.repository.js` | async + `RETURNING id` |
| `src/repositories/ticket.repository.js` | async + `RETURNING id` |
| `src/repositories/productivity.repository.js` | async + `RETURNING id` (handles PG `23505` unique) |
| `src/repositories/kpi.repository.js` | async + `RETURNING id` |
| `src/repositories/user.repository.js` | async |
| `src/repositories/audit.repository.js` | async |
| `src/repositories/import.repository.js` | async |
| `src/repositories/export.repository.js` | async |
| `src/services/kpi.service.js` | async; removed `strftime()`/`date()` (period computed in JS) |
| `src/services/productivity.service.js` | async; removed `date('now')`/`strftime()` |
| `src/services/master.service.js` | async + await repo |
| `src/services/ticket.service.js` | async + `transaction()` async; claim/complete atomic |
| `src/services/auth.service.js` | async + await repo |
| `src/services/import/ bin,item,daily-report,cycle-count .module.js` | async validate/apply |
| `src/services/import.service.js` | async preview/confirm; `db.transaction` async |
| `src/controllers/kpi.controller.js` | all service/repo calls awaited |
| `src/controllers/productivity.controller.js` | all `prodService.*` awaited |
| `src/controllers/master.controller.js` | awaited |
| `src/controllers/ticket.controller.js` | awaited |
| `src/controllers/auth.controller.js` | awaited |
| `src/routes/import.routes.js` | `getDb().prepare` → `getDb().run/all` async |
| `src/server.js` | all handlers async; `datetime('now')`→`nowIso()`; `julianday` → JS; `strftime/date` → `substr`/JS |
| `src/seed.js` | async; `INSERT OR IGNORE` → idempotent insert-or-skip |
| `src/config/database.js` | **FIX:** `getDb()` now returns the adapter (was returning raw better-sqlite3 → `.all is not a function`) |
| `src/db/adapter.js` | SQLite path now reuses the SINGLE `db.js` ESM connection (was opening a 2nd connection → dual-instance FK failures); added `transaction` + `nowIso` exports |

## B. SQLite-specific code removed from production path

- `lastInsertRowid` → `INSERT ... RETURNING id` (adapter `insert()`)
- `datetime('now')` → `nowIso()`
- `julianday(finish)-julianday(start)` → JS Date diff in `server.js` / service
- `strftime('%Y-%m', ...)` / `date(...)` → `substr(col,1,N)` + JS date bounds (driver-agnostic)
- `INSERT OR IGNORE` → idempotent insert-or-skip (catches unique violation from either driver)

Remaining `datetime('now')` occurrences are ONLY inside `src/db.js` (the SQLite **default** schema DDL, intentional) and adapter comments — not in the PG/async path.

## C. Static verification (grep on production source)

- `lastInsertRowid` in production executable code: **0** (only adapter's SQLite impl + comments)
- active `db.prepare(` in production code: **0** (only in comments)
- `INSERT OR IGNORE` executable: **0**
- `strftime(` / `julianday(` / `datetime('now')` / `date('now')` executable: **0** (only `db.js` DDL + comments)

## D. Unit verification (REAL, not inspection)

Debug probe (seeded DB) confirmed the port works end-to-end at the repository/service level:
- `ticketRepo.insert({...quantity:100, unit:'BIN'})` → returned row `id:1, quantity:100, unit:'BIN'` ✓
- `ticketService.createTicket(user, {...quantity:100})` → returned `id:1, qty:100` ✓
- `config/database.js getDb()` returns the adapter (no more `.all is not a function`) ✓
- adapter uses ONE `db.js` connection (no dual-instance FK error) ✓

## E. Test results — ACTUAL (vitest, SQLite driver)

- Initial post-port run: **131 failed / 21 passed** (of 152) — root cause: `getDb()` returned raw db; fixed.
- After `config/database.js` + adapter dual-instance fix: errors became assertion/async mismatches in test files.
- Test files call services **synchronously** (pre-port). They need `async`/`await` adaptation. A regex-assisted transform fixed ~111 call-sites but introduced syntax errors (test callbacks `it(() => { await ... })` not `async`, and `listRules().find` on a Promise). Some files currently have parse errors.
- **CURRENT REAL COUNT: suite not green** — test-suite async adaptation is the remaining blocker. (Earlier intermediate run after the getDb fix but before test edits: 59 failed / 10 passed of 69 that executed; 83 did not run due to file parse errors from the transform.)

Adapter unit test (`tests/adapter.test.js`): **passed** (1 file green).

## F. Blocker remaining

1. **Test-suite async adaptation** — every `it(...)` callback that calls a service must be `async`, and service calls `await`ed; `expect(()=>svc.x()).toThrow` → `await expect(svc.x()).rejects.toThrow`; `svc.listRules().find` → `(await svc.listRules()).find`. Affects: `kpi.test.js`, `productivity.test.js`, `productivity-by-task-type.test.js`, `task002-acceptance.test.js` (and others using service calls). Mechanical, not risky once done per-callback.
2. **No real PostgreSQL integration test** — VPS PG frozen. Cannot satisfy the "login→ticket→claim→complete→..." smoke on real PG. Verified only via SQLite driver + adapter unit test. Will require: VPS PG running → `DB_DRIVER=pg npm run seed` → `DB_DRIVER=pg npm test` (adapter.test already covers pg path against a live instance).

## G. Next steps for real PostgreSQL integration

1. Unfreeze VPS; ensure PostgreSQL service runs as unprivileged `postgres` user (Windows admin-perms block is the known blocker).
2. `createdb wipms`; `DB_DRIVER=pg node src/seed.js` (validates `migrations/001-init-pg.sql` + idempotent seed).
3. `DB_DRIVER=pg npm test` — adapter's pg path uses `?`→`$n` and `RETURNING id`; must be green against live PG.
4. Smoke: login → create ticket → claim → complete → productivity → KPI → master → import/export via HTTP against `DB_DRIVER=pg`.
5. Add `pg` connection pooling + `trust proxy` + helmet/timeout hardening before 1000-user go-live (separate hardening task).

**No commit performed.**
