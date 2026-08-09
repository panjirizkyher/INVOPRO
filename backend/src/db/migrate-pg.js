#!/usr/bin/env node
/**
 * 005G — PostgreSQL schema migration runner.
 * Applies migrations/001-init-pg.sql to the database configured via env:
 *   PGHOST, PGPORT, PGUSER, PGPASSWORD, PGDATABASE  (or a PG connection string PGURL)
 * No-op safe: uses CREATE TABLE IF NOT EXISTS so re-running is idempotent.
 *
 * Usage: node src/db/migrate-pg.js
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sql = fs.readFileSync(path.join(__dirname, '..', '..', 'migrations', '001-init-pg.sql'), 'utf8');

const pool = process.env.PGURL
  ? new Pool({ connectionString: process.env.PGURL })
  : new Pool({
      host: process.env.PGHOST || 'localhost',
      port: Number(process.env.PGPORT || 5432),
      user: process.env.PGUSER || 'wipms',
      password: process.env.PGPASSWORD || '',
      database: process.env.PGDATABASE || 'wipms',
    });

async function main() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // split on semicolons that terminate statements at line start (our DDL is one statement per block)
    const statements = sql
      .split(/;\s*$/m)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    for (const st of statements) {
      await client.query(st);
    }
    await client.query('COMMIT');
    console.log(`[migrate-pg] applied ${statements.length} statements OK`);
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('[migrate-pg] FAILED:', e.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

main();
