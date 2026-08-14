/**
 * Single database connection accessor.
 *
 * This is the ONLY module that imports the driver.
 * Repositories import `getDb()` from here; nothing above the repository
 * layer may touch it.
 *
 * The returned object is the DB ADAPTER (src/db/adapter.js) — a thin async
 * wrapper exposing `get/all/run/insert/transaction` uniformly over SQLite
 * (default for dev/test) and PostgreSQL (production / 1000-user). Repositories
 * must NOT call `db.prepare(...)`; they use the adapter methods so the driver
 * can be switched via DB_DRIVER without touching query strings.
 *
 * 005G part 2: getDb() now returns the adapter instance (which wraps the
 * connection owned by ../db.js — schema is created there). Previously this
 * module returned the RAW better-sqlite3 handle, which lacked the adapter's
 * async methods and broke every repository.
 */
import './../db.js'; // side-effect: creates schema on the configured DB_PATH
import { getDb as adapterGetDb, transaction as adapterTransaction, nowIso as adapterNowIso, closeDb } from '../db/adapter.js';

export function getDb() {
  return adapterGetDb();
}

/**
 * Run a function inside a transaction (driver-agnostic, async).
 */
export function transaction(fn) {
  return adapterTransaction(fn);
}

/** ISO-8601 UTC timestamp — dialect neutral, replaces SQL datetime('now'). */
export function nowIso() {
  return adapterNowIso();
}

export { closeDb };

export default { getDb, transaction, nowIso, closeDb };
