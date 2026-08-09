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
import { Pool } from 'pg';
import config from '../config/index.js';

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
  return {
    driver: 'pg',
    async query(sql, params = []) {
      const res = await pool.query(toPg(sql), params);
      return { rows: res.rows, rowCount: res.rowCount };
    },
    async get(sql, params = []) {
      const res = await pool.query(toPg(sql), params);
      return res.rows[0];
    },
    async all(sql, params = []) {
      const res = await pool.query(toPg(sql), params);
      return res.rows;
    },
    async run(sql, params = []) {
      const res = await pool.query(toPg(sql), params);
      return { changes: res.rowCount ?? 0, lastId: 0 };
    },
    async insert(sql, params = []) {
      // ensure RETURNING id so we get the new row id (postgres)
      const lowered = sql.trim().toLowerCase();
      const withReturning = /returning\s+id\s*$/.test(lowered)
        ? sql
        : `${sql.trim().replace(/;\s*$/, '')} RETURNING id`;
      const res = await pool.query(toPg(withReturning), params);
      return Number(res.rows[0]?.id ?? 0);
    },
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const r = await fn();
        await client.query('COMMIT');
        return r;
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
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
    cached = makeSQLiteAdapter(sqliteInstance());
  }
  return cached;
}

export function getDriver() {
  return (process.env.DB_DRIVER || config.db.driver || 'sqlite').toLowerCase();
}

export async function closeDb() {
  if (pgPool) await pgPool.end();
  if (sqliteDb) sqliteDb.close();
  pgPool = null;
  sqliteDb = null;
  cached = null;
}

export default getDb;
