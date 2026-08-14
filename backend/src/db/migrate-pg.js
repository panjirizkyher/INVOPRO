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
const migrationsDir = path.join(__dirname, '..', '..', 'migrations');

// Apply all 00N-*.sql in lexical order (idempotent: CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS)
const files = fs
  .readdirSync(migrationsDir)
  .filter((f) => /^0+\d+.*\.sql$/.test(f))
  .sort();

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
    let total = 0;
    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      const statements = sql
        .split(/;\s*$/m)
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      for (const st of statements) {
        await client.query(st);
      }
      total += statements.length;
      console.log(`[migrate-pg] ${file}: ${statements.length} statements`);
    }
    await client.query('COMMIT');
    console.log(`[migrate-pg] applied ${total} statements across ${files.length} file(s) OK`);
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
