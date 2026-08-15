/**
 * Generic migration runner — applies all migrations/00N-*.sql to the ACTIVE
 * driver (sqlite for test/dev, pg for production). Idempotent.
 * Usage: node src/db/apply-migrations.js
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb, getDriver } from './adapter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const db = getDb();
const driver = getDriver();
const dir = path.join(__dirname, '..', '..', 'migrations');
const files = fs.readdirSync(dir).filter((f) => /^0+\d+.*\.sql$/.test(f)).sort();
// 001-init-pg.sql is PG-specific; SQLite schema is built by db.js. Skip on sqlite.
const targetFiles = driver === 'sqlite' ? files.filter((f) => f !== '001-init-pg.sql') : files;

function stripComments(sql) {
  return sql
    .split('\n')
    .map((l) => (l.includes('--') ? l.slice(0, l.indexOf('--')) : l))
    .join('\n');
}

let total = 0;
for (const f of targetFiles) {
  const raw = stripComments(fs.readFileSync(path.join(dir, f), 'utf8'));
  const stmts = raw.split(/;\s*$/m).map((s) => s.trim()).filter((s) => s.length > 0);
  for (const st of stmts) {
    if (/^create\s+type/i.test(st) && driver === 'sqlite') continue; // PG-only enum
    // SQLite ALTER TABLE ADD COLUMN has no IF NOT EXISTS syntax
    let runStmt = (driver === 'sqlite' && /^alter\s+table/i.test(st))
      ? st.replace(/IF NOT EXISTS/gi, '')
      : st;
    // PG serial/bigserial not valid in SQLite
    if (driver === 'sqlite') runStmt = runStmt.replace(/SERIAL PRIMARY KEY/gi, 'INTEGER PRIMARY KEY').replace(/BIGSERIAL PRIMARY KEY/gi, 'INTEGER PRIMARY KEY').replace(/\bBIGINT\b/gi, 'INTEGER').replace(/TIMESTAMPTZ\b/gi, 'TEXT').replace(/DEFAULT now\(\)/gi, "DEFAULT (datetime('now'))");
    try {
      await db.run(runStmt);
      total += 1;
    } catch (e) {
      const msg = String(e.message || '');
      if (/duplicate column|already exists|relation .* already exists|table .* already exists/i.test(msg)) continue;
      console.error('[migrate] FAIL stmt:', st.slice(0, 90));
      throw e;
    }
  }
  console.log(`[migrate] ${f}: ${stmts.length} stmts`);
}
console.log(`[migrate] applied ${total} statements across ${targetFiles.length} file(s) OK`);
process.exit(0);
