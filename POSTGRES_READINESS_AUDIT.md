# POSTGRES_READINESS_AUDIT.md

**Scope:** WIPMS backend + frontend readiness to run on PostgreSQL at ~1000 concurrent users, deployed to the Windows 2019 VPS.
**Mode:** READ-ONLY AUDIT. No code changed, no commit made. This document is the deliverable.
**Date:** 2026-08-09
**Repo:** `C:/Users/USER/wipms` (backend + frontend)

---

## 1. Overall Readiness

| Area | Status | Readiness |
|------|--------|-----------|
| PostgreSQL DDL (schema) | `migrations/001-init-pg.sql` exists (31 tables, BIGSERIAL, NOW()) | ✅ 90% |
| DB abstraction layer (`src/db/adapter.js`) | Exists, sqlite+pg drivers, `?`→`$n`, 4/4 tests pass | ✅ 100% (design) |
| Repository → adapter wiring (005G part 2) | **NOT DONE** — repos still use sync `db.prepare()` | ❌ 0% |
| `server.js` route handlers | Use sync `db.prepare()` + `datetime('now')` + `julianday` + `strftime` | ❌ 0% |
| `seed.js` | Uses `INSERT OR IGNORE` + direct `db` import | ⚠️ 30% |
| Concurrency safety (1000 users) | Single sync writer; race conditions in ticket_no, imports | ❌ blocking |
| Frontend API base URL | Hardcoded `localhost:4000` fallback behind `VITE_API_BASE` | ⚠️ 70% |
| Server hardening (helmet/compression/timeout/graceful shutdown) | Absent | ⚠️ needs work |
| VPS PostgreSQL service | Installed but **not running** (Win perms issue) | ❌ blocked (separate task) |

**Overall readiness: ~45%.** The *infrastructure* (DDL + adapter) is ready; the *application layer* (repositories, server routes, seed) is still 100% SQLite-synchronous and must be ported before PostgreSQL can be used.

---

## 2. ✅ Ready (no change needed)

- **`src/db/adapter.js`** — async interface (`get`/`all`/`run`/`insert`/`query`) with SQLite + PG impls. PG impl translates `?` → `$n`, supports transactions via `BEGIN/COMMIT/ROLLBACK`. 4/4 adapter tests pass. This is the clean seam to port through.
- **`src/config/database.js`** — already exposes `nowIso()` (dialect-neutral timestamp) and `transaction()`. Repos that switched to the adapter would call these.
- **`migrations/001-init-pg.sql`** — 31-table Postgres schema with `BIGSERIAL` PKs, `DOUBLE PRECISION` for REAL, `NOW()` defaults, all FKs + `ON DELETE CASCADE`. Structural check passed earlier (balanced parens, BIGSERIAL+NOW present, `AUTOINCREMENT` only in comment).
- **`nowIso()` adoption** — already used in `audit.repository`, `import.repository`, `masterdata.repository`, `productivity.repository`, `ticket.repository`, `seed.js`, all 4 import modules, `import.service`, `ticket.service`. Good: new timestamp writes should NOT use SQL `datetime('now')`.

---

## 3. ❌ Blocking (must fix before PG can serve traffic)

### 3.1 Repositories still 100% synchronous (`db.prepare()`)
All 8 repositories + `auth.js` + `server.js` import the **sync** `getDb()` and call `.prepare().get()/.all()/.run()` returning rows synchronously. PostgreSQL (via `pg`) is **async** — these calls will not work against PG.

Affected files (sync `prepare()` call counts):
- `src/repositories/ticket.repository.js` (18)
- `src/repositories/productivity.repository.js` (17)
- `src/repositories/masterdata.repository.js` (15)
- `src/services/kpi.service.js` (13)
- `src/repositories/kpi.repository.js` (10)
- `src/services/import/cycle-count.module.js` (7)
- `src/repositories/import.repository.js` (7)
- `src/repositories/user.repository.js` (6)
- `src/repositories/export.repository.js` (5)
- `src/repositories/audit.repository.js` (5)
- `src/services/import/bin.module.js` (4)
- `src/services/import/daily-report.module.js` (3)
- `src/services/import/item.module.js` (2)
- `src/auth.js` (2)
- `src/services/productivity.service.js` (1)

**Fix:** Re-point each `getDb()` to the adapter and `await` the async methods (`db.get/ db.all/ db.run/ db.insert`). This is 005G part 2.

### 3.2 `lastInsertRowid` is SQLite-only
Used in 6 places to read the inserted PK:
- `import.repository.js:10`, `kpi.repository.js:40`, `masterdata.repository.js:119`, `productivity.repository.js:99,156`, `ticket.repository.js:90,199`.

PG has no `lastInsertRowid`. **Fix:** use `INSERT ... RETURNING id` (preferred) or `currval('seq')`. The adapter's `insert()` should return the generated id.

### 3.3 `server.js` uses SQLite-only SQL functions
- `datetime('now')` — lines 77, 87, 102, 119 (`updated_at=datetime('now')`, `start_time=datetime('now')`).
- `julianday(finish_time)-julianday(...)` — line 87 (processing_seconds calculation).
- `strftime('%Y-%m', datetime(created_at,'+7 hours'))` — line 225 (month grouping).

PG equivalents:
- `datetime('now')` → `NOW()` or `CURRENT_TIMESTAMP` (or `nowIso()` helper already available).
- `julianday(a)-julianday(b)` → `EXTRACT(EPOCH FROM (a-b))` (already hinted by the existing `CAST(...*86400 AS INT)`).
- `strftime('%Y-%m', ...)` → `TO_CHAR(date, 'YYYY-MM')`.

`server.js` also calls `db.prepare()` **directly** (imports `db` from `./db.js`, not via `config/database.js`) — lines 22, 29, 43, 58, 64, 67, 73, 74, 77, 87, 102, 119, 225. These must be ported to async + PG syntax.

### 3.4 `seed.js` uses `INSERT OR IGNORE` + direct `db` import
- `seed.js` imports `db` directly from `./db.js` (line 2), not via the adapter.
- 7× `INSERT OR IGNORE INTO ...` (lines 64, 69, 72, 77, 83, 87, 89). PG equivalent: `INSERT ... ON CONFLICT DO NOTHING` (needs a unique/conflict target).

**Fix:** route seed through the adapter; rewrite `INSERT OR IGNORE` → `ON CONFLICT (unique_col) DO NOTHING`.

### 3.5 No connection pool for 1000 users
Currently better-sqlite3 = single synchronous connection, serializes ALL writes on the Node event loop. At 1000 concurrent users this **blocks the whole server**. PG via `pg.Pool` gives a pool (configure `max` ~ 20–50). This is exactly why 005G exists.

---

## 4. ⚠️ Needs modification (non-blocking but required)

### 4.1 Concurrency race conditions (logic, not dialect)
- **`server.js` ticket number generator** (line 43): `SELECT COUNT(*) FROM tickets WHERE ticket_no LIKE 'TKT-YYYYMM-%'` then `INSERT`. Under concurrent claims two requests can compute the same next number → duplicate `ticket_no`. **Fix:** `SELECT ... FOR UPDATE` inside a transaction, or a PG sequence `nextval('ticket_no_seq')`.
- **Import modules** (`bin/cycle-count/daily-report/item`): each does `SELECT id ... WHERE code=?` then `INSERT` if absent (read-modify-write). Concurrent imports of the same code can double-insert. **Fix:** unique constraints + `ON CONFLICT DO NOTHING/UPDATE`, or wrap each row in a transaction.
- **Dashboard/KPI read queries**: heavy `JOIN` + aggregate SELECTs (`export.repository.js` lines 144–210, `kpi.service.js`). Fine on PG but need **indexes** on join/FK columns + `period_date`/`created_at`. Add to `001-init-pg.sql` or a follow-up migration.

### 4.2 Server hardening (Express)
- `server.js`: `cors()` is wide open (no origin allow-list) — tighten for production domain.
- `express.json({ limit: '10mb' })` at top + `1mb` inside `app.js` router — Excel import files may exceed; raise / stream.
- **Missing:** `helmet`, `compression`, request `timeout`, `trust proxy` (needed behind Cloudflare/reverse proxy), **graceful shutdown** (`SIGTERM`/`SIGINT` → close pool). Add before production.

### 4.3 Frontend API base URL
`frontend/src/lib/api.ts:7-9`: `API_BASE = import.meta.env.VITE_API_BASE || 'http://localhost:4000/api/v1'`. Production build must set `VITE_API_BASE` to the deployed backend URL (e.g. via Cloudflare Tunnel / domain). Fallback is localhost — safe only for dev.

### 4.4 `kpi.repository.js` `ON CONFLICT`
Line 54: `ON CONFLICT(user_id, period_type, period_key, metric) DO UPDATE SET ...` — **already PG-compatible** (syntax valid in both). Still relies on `lastInsertRowid` at line 40 → fix per 3.2.

---

## 5. PostgreSQL Architecture Recommendation

**Keep the existing `src/db/adapter.js` seam.** Do NOT rewrite the application layer to talk `pg` directly — port each repository to the adapter's async methods. This keeps SQLite (dev/test) and PG (prod) both working and keeps the 152 existing tests green.

**Driver:** `pg` (already a dependency from 005G part 1). Use `pg.Pool` with `max` sized to RAM (2 GB VPS → `max: 20`, with overflow). Set `DB_DRIVER=pg` + `DB_PG_*` env in production.

**Required per-repo change pattern:**
```js
// BEFORE (sync, SQLite)
const row = getDb().prepare('INSERT INTO x (a) VALUES (?)').run(v);
return getDb().prepare('SELECT * FROM x WHERE id=?').get(row.lastInsertRowid);

// AFTER (async, adapter)
const info = await db.insert('INSERT INTO x (a) VALUES (?) RETURNING id', [v]);
return await db.get('SELECT * FROM x WHERE id=$1', [info.id]);
```
Adapter already translates `?` → `$n`, so SQL can stay `?`-based; only add `RETURNING id` and switch to `await`.

**Files that MUST change for PG:**
1. All 8 repositories (`src/repositories/*.repository.js`)
2. `src/server.js` (route handlers — port to async + PG date funcs)
3. `src/auth.js` (2 prepares)
4. `src/seed.js` (INSERT OR IGNORE → ON CONFLICT; route via adapter)
5. `src/services/kpi.service.js` (13 prepares)
6. `src/services/productivity.service.js` (1)
7. `src/services/import/*.module.js` (4 files)
8. `src/services/import.service.js`, `ticket.service.js` (nowIso already used — minimal)
9. Add indexes to `migrations/001-init-pg.sql` (or `002-indexes-pg.sql`).

---

## 6. Complexity & Risk Estimates (per change)

| Change | Complexity | Risk | Notes |
|--------|-----------|------|-------|
| Port 8 repositories to adapter + `RETURNING` | Med | High | Mechanical but many call sites; each needs `await` + async signature propagation up the stack |
| Port `server.js` routes (incl. `julianday`/`strftime`) | Med | High | Ticket logic + date math; verify `processing_seconds` formula |
| Port `seed.js` (`INSERT OR IGNORE` → `ON CONFLICT`) | Low | Med | Needs unique targets per table |
| Port `auth.js` | Low | Low | 2 calls |
| Port import modules + service | Med | Med | Race-condition fixes included |
| Add PG indexes | Low | Low | New migration file |
| Server hardening (helmet/compression/timeout/graceful) | Low | Low | Additive |
| Frontend `VITE_API_BASE` | Trivial | Low | Build-time env |
| Connection pool sizing | Low | Med | Tune after load test |

---

## 7. Concurrency Risk for 1000 Users

- **Current (SQLite sync):** ❌ Will not survive. Every write serializes on the event loop; 1000 users → queue pile-up, request timeouts, unresponsive API.
- **After PG port:** ✅ Pooled async writes. Risks that remain are **logic races** (ticket_no, import double-insert) — must be fixed with transactions/sequences/unique constraints (see 4.1).
- **Dashboard/KPI load:** Read-heavy; PG handles easily with indexes. Cache if needed later.
- **Memory (2 GB VPS):** PG ~250–400 MB + Node ~150 MB + OS ~600 MB = tight but viable. Set `pg` `max` conservatively (15–20) and `shared_buffers` ~512 MB.

---

## 8. Migration Strategy

1. **Port repositories to adapter** (005G part 2) behind `DB_DRIVER` flag. Keep SQLite as default → 152 tests stay green.
2. **Add `RETURNING id`** everywhere an insert needs the new PK.
3. **Replace SQLite date funcs** in `server.js` (`datetime`→`NOW()`/`nowIso`, `julianday`→`EXTRACT(EPOCH...)`, `strftime`→`TO_CHAR`).
4. **Port `seed.js`** to adapter + `ON CONFLICT`.
5. **Add indexes** migration for FK/join/date columns.
6. **Validate DDL on VPS PG** by running `migrate-pg.js` against the live database (the real audit proof — not yet done).
7. **Set `DB_DRIVER=pg`** + PG env on VPS, start backend as NSSM service, smoke test from a fresh session.
8. **Tighten server hardening** + frontend `VITE_API_BASE` + reverse proxy/HTTPS.

---

## 9. VPS Deployment Checklist (PostgreSQL + Node)

- [ ] PostgreSQL service **running & accepting localhost:5432** (currently BLOCKED by Windows "admin perms" rule — needs unprivileged `postgres` user + data-dir ownership; separate from this audit)
- [ ] `node` installed on VPS (via scoop — not present yet)
- [ ] `migrate-pg.js` run against live PG → 31 tables created
- [ ] `wipms` db + `wipms` user with password
- [ ] Backend copied; `npm install`; `.env` with `DB_DRIVER=pg`, `DB_PG_*` (gitignored)
- [ ] Backend as **NSSM service** (persist 24/7, per `windows-vps-deploy` skill)
- [ ] Reverse proxy / Cloudflare Tunnel for HTTPS + public domain
- [ ] Frontend build with `VITE_API_BASE` = production URL; deploy to Netlify
- [ ] CORS allow-list = frontend domain
- [ ] Backup: `pg_dump` scheduled; upload storage path outside repo
- [ ] Monitoring: `pg_isready` + `/health` endpoint + NSSM service state alert
- [ ] Smoke test from a **briskly new** SSH session (not the one that started it)

---

## 10. Safest Work Order

1. ✅ (done) DDL + adapter (005G part 1)
2. ⛔ **STOP** — get VPS PostgreSQL actually running (unprivileged user fix) — prerequisite for any validation
3. Port repositories → adapter + `RETURNING` (005G part 2), keep SQLite default, run full suite (target 152+ green)
4. Fix `server.js` date functions + ticket race
5. Port `seed.js`, import modules
6. Run `migrate-pg.js` on live PG (validate DDL — first real proof)
7. Set `DB_DRIVER=pg`, smoke test on VPS
8. Server hardening + frontend `VITE_API_BASE` + reverse proxy/HTTPS
9. Load test (concurrency) before declaring 1000-user ready

---

## 11. TASK 005 Status

| Task | Status | Notes |
|------|--------|-------|
| 005A Master Data | ✅ Done | committed |
| 005B RBAC | ✅ Done | 148 tests green |
| 005C Excel Import | ✅ Done | |
| 005D Excel Export | ✅ Done | committed `219c612`, schema fixes applied |
| 005E Frontend | ✅ Done | committed `0f5a565`, 10/10 tests |
| 005F Regression | ✅ Done | 152/152 backend + 10/10 frontend |
| 005G part 1 (adapter + DDL + migrate-pg) | ✅ Done | committed `1188359`, 4/4 adapter tests |
| 005G part 2 (wire repos to adapter) | ❌ Not started | **This audit's main gap** |
| VPS PostgreSQL running | ❌ Blocked | Windows admin-perms issue (separate) |

**Conclusion:** The schema and abstraction layer are production-ready. The application layer is still SQLite-synchronous and is the single largest remaining blocker. 005D (export) is **not** a blocker — it already works against the adapter abstraction once repos are ported. Do **not** start 005D rework; finish 005G part 2 first.

---

*Audit only. No files modified, no commits. Awaiting approval before any code change.*
