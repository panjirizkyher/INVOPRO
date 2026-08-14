/**
 * 005G — Database abstraction layer.
 *
 * Provides a single async API (`get`, `all`, `run`, `insert`, `query`) over
 * two drivers: SQLite (better-sqlite3, default for dev/test) and PostgreSQL
 * (pg.Pool, for production / 1000-user deployment).
 *
 * Repositories must call this instead of `db.prepare(...)` so the driver can
 * be switched via env (DB_DRIVER=sqlite|pg) without touching query strings.
 *
 * SQLite-specific helpers are emulated for pg:
 *  - placeholders `?` -> `$1,$2,...`
 *  - INSERT ... RETURNING id (pg) vs lastInsertRowid (sqlite)
 */

import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';
import pg from 'pg';
import config from '../config/index.js';
import dbModule from '../db.js';

// Postgres returns INT8/BIGINT (e.g. COUNT(*), SUM()) and NUMERIC as strings.
// Parse them back to JS numbers so callers get the same types as SQLite.
pg.types.setTypeParser(20, (v) => parseInt(v, 10));    // int8 / bigint
pg.types.setTypeParser(21, (v) => parseInt(v, 10));    // int2 / smallint
pg.types.setTypeParser(23, (v) => parseInt(v, 10));    // int4 / integer
pg.types.setTypeParser(1700, (v) => parseFloat(v));    // numeric / decimal

const { Pool } = pg;

let sqliteDb = null;
let pgPool = null;

function sqliteInstance() {
  if (!sqliteDb) {
    const DB_PATH = process.env.DB_PATH || path.join(process.cwd(), 'wipms.db');
    sqliteDb = new Database(DB_PATH);
    sqliteDb.pragma('journal_mode = WAL');
    sqliteDb.pragma('foreign_keys = ON');
  }
  return sqliteDb;
}

function pgInstance() {
  if (!pgPool) {
    pgPool = new Pool({
      host: config.db.pg.host,
      port: config.db.pg.port,
      user: config.db.pg.user,
      password: config.db.pg.password,
      database: config.db.pg.database,
      max: config.db.pg.max || 10,
      idleTimeoutMillis: 30000,
    });
  }
  return pgPool;
}

// Convert ? placeholders to $1,$2,... for postgres
function toPg(sql) {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

function makeSQLiteAdapter(db) {
  return {
    driver: 'sqlite',
    async query(sql, params = []) {
      const stmt = db.prepare(sql);
      const rows = stmt.all(...params);
      return { rows, rowCount: rows.length };
    },
    async get(sql, params = []) {
      return db.prepare(sql).get(...params);
    },
    async all(sql, params = []) {
      return db.prepare(sql).all(...params);
    },
    async run(sql, params = []) {
      const info = db.prepare(sql).run(...params);
      return { changes: info.changes, lastId: Number(info.lastInsertRowid) };
    },
    async insert(sql, params = []) {
      const info = db.prepare(sql).run(...params);
      return Number(info.lastInsertRowid);
    },
    async transaction(fn) {
      db.exec('BEGIN');
      try {
        const r = await fn();
        db.exec('COMMIT');
        return r;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

function makePgAdapter(pool) {
  let currentClient = null; // set during a transaction so all queries run on the same connection
  const q = (sql, params) => (currentClient || pool).query(toPg(sql), params);
  return {
    driver: 'pg',
    async query(sql, params = []) {
      const res = await q(sql, params);
      return { rows: res.rows, rowCount: res.rowCount };
    },
    async get(sql, params = []) {
      const res = await q(sql, params);
      return res.rows[0];
    },
    async all(sql, params = []) {
      const res = await q(sql, params);
      return res.rows;
    },
    async run(sql, params = []) {
      const res = await q(sql, params);
      return { changes: res.rowCount ?? 0, lastId: 0 };
    },
    async insert(sql, params = []) {
      const lowered = sql.trim().toLowerCase();
      const withReturning = /returning\s+id\s*$/.test(lowered)
        ? sql
        : `${sql.trim().replace(/;\s*$/, '')} RETURNING id`;
      const res = await q(withReturning, params);
      return Number(res.rows[0]?.id ?? 0);
    },
    async transaction(fn) {
      const client = await pool.connect();
      currentClient = client;
      try {
        await client.query('BEGIN');
        const r = await fn();
        await client.query('COMMIT');
        return r;
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        currentClient = null;
        client.release();
      }
    },
  };
}

let cached = null;

export function getDb() {
  if (cached) return cached;
  const driver = (process.env.DB_DRIVER || config.db.driver || 'sqlite').toLowerCase();
  if (driver === 'pg') {
    cached = makePgAdapter(pgInstance());
  } else {
    // Reuse the existing better-sqlite3 connection owned by db.js (it already
    // created the schema). Do NOT open a second connection.
    cached = makeSQLiteAdapter(sqliteInstanceFromDb());
  }
  return cached;
}

// Use db.js's already-initialized connection (schema + WAL + FK pragma set).
// Imported as ESM so it is the SAME instance every other module uses.
function sqliteInstanceFromDb() {
  return dbModule;
}

export function getDriver() {
  return (process.env.DB_DRIVER || config.db.driver || 'sqlite').toLowerCase();
}

/** Run a function inside a transaction (driver-agnostic, async). */
export function transaction(fn) {
  const driver = (process.env.DB_DRIVER || config.db.driver || 'sqlite').toLowerCase();
  if (driver === 'pg') {
    return makePgAdapter(pgInstance()).transaction(fn);
  }
  return makeSQLiteAdapter(sqliteInstanceFromDb()).transaction(fn);
}

/** Dialect-neutral UTC timestamp (replaces SQL datetime('now')). */
export function nowIso() {
  return new Date().toISOString().replace('T', ' ').slice(0, 19);
}

export async function closeDb() {
  if (pgPool) await pgPool.end();
  if (sqliteDb) sqliteDb.close();
  pgPool = null;
  sqliteDb = null;
  cached = null;
}

export default getDb;
