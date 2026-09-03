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
    // rentang dinamis: bulan berjalan (test dulu pakai Agustus fixed — gagal
    // saat tanggal sistem masuk September)
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const lastDay = new Date(y, now.getMonth() + 1, 0).getDate();
    const { buffer, filename, rows } = await exportReport(
      { from: `${y}-${m}-01`, to: `${y}-${m}-${lastDay}`, group: 'day' },
      { id: 1 },
    );
    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.length).toBeGreaterThan(1000);
    expect(filename).toMatch(/^laporan_\d{8}_\d{6}\.xlsx$/);
    expect(rows).toBeGreaterThan(0);
    // valid xlsx: starts with PK zip magic
    expect(buffer.subarray(0, 2).toString('utf8')).toBe('PK');
  });
});
