import { describe, it, expect, beforeAll } from 'vitest';
import { getDb } from '../src/config/database.js';
import { listPermissionCodes, replaceUserPermissions } from '../src/repositories/user.repository.js';
import fixtures, { seedTestData } from './fixtures.js';

const db = getDb();

describe('Granular Permission Matrix (user_permissions)', () => {
  let uid;
  let rid;
  let pid;

  beforeAll(async () => {
    await seedTestData();
    const u = await db.get("SELECT id, role_id FROM users WHERE email='staff@wipms.test'");
    const p = await db.get("SELECT id FROM permissions WHERE code='report:export'");
    expect(u).toBeTruthy();
    expect(p).toBeTruthy();
    uid = u.id;
    rid = u.role_id;
    pid = p.id;
  });

  it('role base tanpa override', async () => {
    const codes = await listPermissionCodes(rid, uid);
    expect(codes).not.toContain('report:export');
  });

  it('grant individual menambah permission', async () => {
    await replaceUserPermissions(uid, [[pid, true]], 1);
    const codes = await listPermissionCodes(rid, uid);
    expect(codes).toContain('report:export');
  });

  it('revoke individual menghapus permission role', async () => {
    await replaceUserPermissions(uid, [[pid, false]], 1);
    const codes = await listPermissionCodes(rid, uid);
    expect(codes).not.toContain('report:export');
  });

  it('hapus override kembali ke role base', async () => {
    await db.run('DELETE FROM user_permissions WHERE user_id=?', [uid]);
    const codes = await listPermissionCodes(rid, uid);
    expect(codes).not.toContain('report:export');
  });
});
