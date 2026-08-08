/**
 * Single database connection accessor.
 *
 * This is the ONLY module that imports the driver.
 * Repositories import `getDb()` from here; nothing above the repository
 * layer may touch it.
 *
 * Schema DDL still lives in src/db.js (unchanged in TASK 001 — no migration).
 */
import db from '../db.js';

export function getDb() {
  return db;
}

/**
 * Run a function inside a transaction.
 * better-sqlite3 transactions are synchronous by design.
 */
export function transaction(fn) {
  return db.transaction(fn);
}

/** ISO-8601 UTC timestamp — dialect neutral, replaces SQL datetime('now'). */
export function nowIso() {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

export default { getDb, transaction, nowIso };
