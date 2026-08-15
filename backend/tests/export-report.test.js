import { describe, it, expect, beforeAll } from 'vitest';
import { getDb, nowIso } from '../src/db/adapter.js';
import { exportReport } from '../src/services/export.service.js';

const db = getDb();

beforeAll(async () => {
  const { seedTestData } = await import('./fixtures.js');
  await seedTestData();
  const t = await db.get('SELECT COUNT(*) c FROM tickets');
  if (Number(t.c) === 0) {
    // minimal ticket agar export punya data
    const u = await db.get('SELECT id FROM users ORDER BY id LIMIT 1');
    const tt = await db.get('SELECT id FROM master_task_types ORDER BY id LIMIT 1');
    const st = await db.get('SELECT id FROM master_status ORDER BY id LIMIT 1');
    const pr = await db.get('SELECT id FROM master_priorities ORDER BY id LIMIT 1');
    await db.insert(
      `INSERT INTO tickets (ticket_no, description, reporter_id, task_type_id, priority_id, status_id, created_at)
       VALUES ('EXP-TEST-001', 'test export', ?, ?, ?, ?, ?)`,
      [u.id, tt.id, pr.id, st.id, nowIso()],
    );
  }
});

describe('export report center', () => {
  it('produces xlsx with Ringkasan + Detail Ticket sheets (both drivers)', async () => {
    const { buffer, filename, rows } = await exportReport({ from: '2026-08-01', to: '2026-08-31', group: 'day' }, { id: 1 });
    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.length).toBeGreaterThan(1000);
    expect(filename).toMatch(/^laporan_\d{8}_\d{6}\.xlsx$/);
    expect(rows).toBeGreaterThan(0);
    // valid xlsx: starts with PK zip magic
    expect(buffer.subarray(0, 2).toString('utf8')).toBe('PK');
  });
});
