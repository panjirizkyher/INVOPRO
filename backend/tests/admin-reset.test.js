import { describe, it, expect, beforeAll } from 'vitest';
import { getDb } from '../src/db/adapter.js';
import adminService from '../src/services/admin.service.js';

const db = getDb();

async function countAll(...tables) {
  const out = {};
  for (const t of tables) out[t] = Number((await db.get(`SELECT COUNT(*) AS c FROM ${t}`)).c);
  return out;
}

beforeAll(async () => {
  const { seedTestData } = await import('./fixtures.js');
  await seedTestData();
});

describe('admin reset (data reset for go-live)', () => {
  it('rejects without confirm token', async () => {
    await expect(adminService.resetData({ scope: 'transactions' }, { id: 1 }))
      .rejects.toThrow(/RESET/);
  });

  it('transactions scope wipes tickets/transactions/imports but keeps master+users', async () => {
    const su = await db.get('SELECT id FROM users ORDER BY id LIMIT 1');
    await db.run('INSERT INTO tickets (ticket_no, description, reporter_id, task_type_id, priority_id, status_id) VALUES (?,?,?,?,?,?)',
      ['RESET-T-1', 'test', su.id, 1, 1, 1]);
    const before = await countAll('tickets', 'productivity_transactions', 'warehouses', 'users', 'settings');
    expect(before.tickets).toBeGreaterThan(0);

    const res = await adminService.resetData({ scope: 'transactions', confirm: 'RESET' }, { id: 1 });
    expect(res.scope).toBe('transactions');
    expect(res.wiped).toContain('tickets');

    const after = await countAll('tickets', 'productivity_transactions', 'warehouses', 'users', 'settings');
    expect(after.tickets).toBe(0);
    expect(after.productivity_transactions).toBe(0);
    // master kept
    expect(after.warehouses).toBe(before.warehouses);
    expect(after.users).toBe(before.users);
    expect(after.settings).toBe(before.settings);
  });

  it('rejects invalid scope', async () => {
    await expect(adminService.resetData({ scope: 'bogus', confirm: 'RESET' }, { id: 1 }))
      .rejects.toThrow(/Scope/);
  });
});
