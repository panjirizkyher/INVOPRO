import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../src/config/database.js';
import { seedTestData } from './fixtures.js';
import bcrypt from 'bcryptjs';

const db = getDb();

describe('Change password sendiri (Panji)', () => {
  let uid;
  let origHash;

  beforeAll(async () => {
    await seedTestData();
    const u = await db.get("SELECT id, password_hash FROM users WHERE email='super@wipms.test'");
    uid = u.id;
    origHash = u.password_hash;
  });

  afterAll(async () => {
    // restore hash asli supaya test lain tidak terpengaruh
    await db.run('UPDATE users SET password_hash=? WHERE id=?', [origHash, uid]);
  });

  it('update password_hash berubah & login verifikasi', async () => {
    await db.run('UPDATE users SET password_hash=? WHERE id=?', [bcrypt.hashSync('s3cret-123', 10), uid]);
    const row = await db.get('SELECT password_hash FROM users WHERE id=?', [uid]);
    expect(bcrypt.compareSync('s3cret-123', row.password_hash)).toBe(true);
    expect(bcrypt.compareSync('password123', row.password_hash)).toBe(false);
  });
});
