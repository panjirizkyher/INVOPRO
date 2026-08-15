import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../src/config/database.js';
import * as ticketService from '../src/services/ticket.service.js';
import { seedTestData } from './fixtures.js';

const db = getDb();

describe('SLA — limit terisi & evaluasi overdue (Panji bugfix)', () => {
  let tt;
  let su;
  let cleanupId;

  beforeAll(async () => {
    await seedTestData();
    tt = await db.get("SELECT id FROM master_task_types WHERE name='Tambah BIN'");
    // fixtures tidak seed sla_config — tambahkan
    await db.run("DELETE FROM sla_config WHERE task_type_id=?", [tt.id]);
    await db.run('INSERT INTO sla_config (task_type_id, minutes, is_active) VALUES (?,30,1)', [tt.id]);
    const sc = await db.get('SELECT id FROM sla_config WHERE task_type_id=?', [tt.id]);
    cleanupId = sc.id;
    const u = await db.get("SELECT id FROM users WHERE email='super@wipms.test'");
    su = { id: u.id, role_id: u.role_id, role_name: 'super_user' };
  });

  afterAll(async () => {
    // cleanup — jangan tinggalkan FK yang memblokir reset master di test lain
    if (cleanupId) await db.run('DELETE FROM sla_config WHERE id=?', [cleanupId]).catch(() => {});
  });

  it('sla_minutes terisi dari sla_config (bukan null)', async () => {
    const t = await ticketService.createTicket(su, {
      description: 'SLA test', task_type_id: tt.id, priority_id: 2,
      warehouse_id: 1, area_id: 1, quantity: 1, unit: 'EA',
    });
    expect(t.sla_minutes).toBe(30);
  });

  it('complete 45 menit -> is_overdue=1 (melebihi SLA 30m)', async () => {
    const t = await ticketService.createTicket(su, {
      description: 'SLA overdue test', task_type_id: tt.id, priority_id: 2,
      warehouse_id: 1, area_id: 1, quantity: 1, unit: 'EA',
    });
    await ticketService.claimTicket(su, t.id);
    const past = new Date(Date.now() - 45 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19);
    await db.run('UPDATE tickets SET start_time=? WHERE id=?', [past, t.id]);
    await ticketService.completeTicket(su, t.id);
    const row = await db.get('SELECT is_overdue, processing_seconds FROM tickets WHERE id=?', [t.id]);
    expect(row.is_overdue).toBe(1);
    expect(row.processing_seconds).toBeGreaterThan(30 * 60);
  });

  it('complete 10 menit -> is_overdue=0 (dalam SLA)', async () => {
    const t = await ticketService.createTicket(su, {
      description: 'SLA ontime test', task_type_id: tt.id, priority_id: 2,
      warehouse_id: 1, area_id: 1, quantity: 1, unit: 'EA',
    });
    await ticketService.claimTicket(su, t.id);
    const past = new Date(Date.now() - 10 * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19);
    await db.run('UPDATE tickets SET start_time=? WHERE id=?', [past, t.id]);
    await ticketService.completeTicket(su, t.id);
    const row = await db.get('SELECT is_overdue FROM tickets WHERE id=?', [t.id]);
    expect(row.is_overdue).toBe(0);
  });
});
