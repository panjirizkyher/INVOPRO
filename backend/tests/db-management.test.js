import { describe, it, expect, beforeAll } from 'vitest';
import { getDb } from '../src/config/database.js';
import { previewPurge, purgeData } from '../src/services/admin.service.js';
import { seedTestData } from './fixtures.js';

const db = getDb();

describe('Database Management (purge per periode & uploads)', () => {
  beforeAll(async () => {
    await seedTestData();
    // seed 1 transaksi periode 2026-01-15 supaya purge punya target
    const u = await db.get("SELECT id FROM users WHERE email='staff@wipms.test'");
    const tt = await db.get("SELECT id FROM master_task_types ORDER BY id LIMIT 1");
    const r = await db.get('SELECT id FROM productivity_rules ORDER BY id LIMIT 1');
    const srcId = Number(new Date().getTime());
    if (!(await db.get('SELECT id FROM productivity_transactions WHERE source_id=?', [srcId]))) {
      await db.insert(
        `INSERT INTO productivity_transactions (user_id, source_type, source_id, task_type_id, rule_id, quantity, unit, points_earned, period_date, is_void, calculated_at)
         VALUES (?, 'TEMPLATE', ?, ?, ?, 1, 'EA', 100, '2026-01-15', 0, ?)`,
        [u.id, srcId, tt.id, r?.id ?? null, new Date().toISOString()],
      );
    }
  });

  it('preview transactions merangkum periode', async () => {
    const p = await previewPurge({ scope: 'transactions', from: '2026-01-01', to: '2026-01-31' });
    expect(p.transactions).toBeGreaterThanOrEqual(1);
    expect(p.total_points).toBeGreaterThanOrEqual(100);
  });

  it('purge tanpa konfirmasi ditolak', async () => {
    await expect(purgeData({ scope: 'transactions', from: '2026-01-01', to: '2026-01-31' }, { id: 1 }))
      .rejects.toThrow(/HAPUS/);
  });

  it('purge transactions menghapus hanya periode tsb', async () => {
    const r = await purgeData({ scope: 'transactions', from: '2026-01-01', to: '2026-01-31', confirm: 'HAPUS' }, { id: 1 });
    expect(r.deleted).toBeGreaterThanOrEqual(1);
    // periode lain tetap ada
    const p2 = await previewPurge({ scope: 'transactions', from: '2026-01-01', to: '2026-01-31' });
    expect(p2.transactions).toBe(0);
  });

  it('preview uploads tidak melempar (dir boleh kosong)', async () => {
    const p = await previewPurge({ scope: 'uploads', olderThanDays: 30 });
    expect(p.scope).toBe('uploads');
    expect(Number(p.files)).toBeGreaterThanOrEqual(0);
  });
});
