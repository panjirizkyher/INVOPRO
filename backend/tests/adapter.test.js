/**
 * 005G — adapter unit test.
 * Verifies the async DB abstraction works on the default SQLite driver
 * (insert/get/all/run + transaction). Postgres path is exercised in CI
 * against a real PG instance; placeholder translation (toPg) is covered
 * indirectly via the pg driver's query path when DB_DRIVER=pg.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb, getDriver, closeDb } from '../src/db/adapter.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const TMP = path.join(os.tmpdir(), `wipms-adapter-${Date.now()}.db`);
process.env.DB_PATH = TMP;

describe('db adapter (sqlite default)', () => {
  beforeAll(async () => {
    const db = getDb();
    await db.run(`CREATE TABLE IF NOT EXISTS _t (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT)`);
  });
  afterAll(() => {
    closeDb();
    try { fs.unlinkSync(TMP); } catch { /* ignore */ }
  });

  it('reports sqlite driver by default', () => {
    expect(getDriver()).toBe('sqlite');
  });

  it('insert/get/all round-trips', async () => {
    const db = getDb();
    const id = await db.insert('INSERT INTO _t (name) VALUES (?)', ['alpha']);
    expect(id).toBeGreaterThan(0);
    const row = await db.get('SELECT * FROM _t WHERE id = ?', [id]);
    expect(row.name).toBe('alpha');
    const all = await db.all('SELECT * FROM _t');
    expect(Array.isArray(all)).toBe(true);
    expect(all.length).toBeGreaterThanOrEqual(1);
  });

  it('run reports changes', async () => {
    const db = getDb();
    const r = await db.run('UPDATE _t SET name = ? WHERE name = ?', ['beta', 'alpha']);
    expect(r.changes).toBeGreaterThanOrEqual(1);
    const row = await db.get('SELECT * FROM _t WHERE name = ?', ['beta']);
    expect(row).toBeTruthy();
  });

  it('transaction rolls back on error', async () => {
    const db = getDb();
    const before = (await db.all('SELECT * FROM _t')).length;
    await expect(
      db.transaction(async () => {
        await db.run('INSERT INTO _t (name) VALUES (?)', ['gamma']);
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    const after = (await db.all('SELECT * FROM _t')).length;
    expect(after).toBe(before);
  });
});
