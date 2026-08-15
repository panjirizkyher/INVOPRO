import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getDb } from '../src/config/database.js';
import * as ticketService from '../src/services/ticket.service.js';
import settingsRepo from '../src/repositories/settings.repository.js';
import { seedTestData } from './fixtures.js';

const db = getDb();

describe('SLA — mode mulai dihitung: created & claimed (Panji)', () => {
  let tt;
  let su;
  let cleanupId;

  beforeAll(async () => {
    await seedTestData();
    tt = await db.get("SELECT id FROM master_task_types WHERE name='Tambah BIN'");
    await db.run("DELETE FROM sla_config WHERE task_type_id=?", [tt.id]);
    await db.run('INSERT INTO sla_config (task_type_id, minutes, is_active) VALUES (?,30,1)', [tt.id]);
    cleanupId = (await db.get('SELECT id FROM sla_config WHERE task_type_id=?', [tt.id])).id;
    const u = await db.get("SELECT id FROM users WHERE email='super@wipms.test'");
    su = { id: u.id, role_id: u.role_id, role_name: 'super_user' };
  });

  afterAll(async () => {
    if (cleanupId) await db.run('DELETE FROM sla_config WHERE id=?', [cleanupId]).catch(() => {});
    await settingsRepo.setMany([['sla.start_mode', 'created']], 1).catch(() => {});
  });

  const setStartMode = (m) => settingsRepo.setMany([['sla.start_mode', m]], 1);
  const past = (min) => new Date(Date.now() - min * 60 * 1000).toISOString().replace('T', ' ').slice(0, 19);

  async function buildTicket(desc) {
    const t = await ticketService.createTicket(su, {
      description: desc, task_type_id: tt.id, priority_id: 2,
      warehouse_id: 1, area_id: 1, quantity: 1, unit: 'EA',
    });
    await ticketService.claimTicket(su, t.id);
    return t;
  }

  it('sla_minutes terisi dari sla_config', async () => {
    const t = await buildTicket('sla-min');
    expect(t.sla_minutes).toBe(30);
  });

  it("mode 'claimed': 45m dari claim (start_time 45m lalu) -> overdue", async () => {
    await setStartMode('claimed');
    const t = await buildTicket('sla-claimed-45');
    await db.run('UPDATE tickets SET start_time=? WHERE id=?', [past(45), t.id]);
    await ticketService.completeTicket(su, t.id);
    const row = await db.get('SELECT is_overdue FROM tickets WHERE id=?', [t.id]);
    expect(row.is_overdue).toBe(1);
  });

  it("mode 'created': ticket dibuat 45m lalu tapi baru di-claim -> overdue (tugas nganggur dihitung)", async () => {
    await setStartMode('created');
    const t = await buildTicket('sla-created-45');
    // created_at 45 menit lalu (tugas nganggur), claim baru saja
    await db.run('UPDATE tickets SET created_at=? WHERE id=?', [past(45), t.id]);
    await ticketService.completeTicket(su, t.id);
    const row = await db.get('SELECT is_overdue FROM tickets WHERE id=?', [t.id]);
    expect(row.is_overdue).toBe(1);
  });

  it("mode 'created': ticket dibuat 10m lalu, dikerjakan cepat -> tidak overdue", async () => {
    await setStartMode('created');
    const t = await buildTicket('sla-created-10');
    await db.run('UPDATE tickets SET created_at=? WHERE id=?', [past(10), t.id]);
    await ticketService.completeTicket(su, t.id);
    const row = await db.get('SELECT is_overdue FROM tickets WHERE id=?', [t.id]);
    expect(row.is_overdue).toBe(0);
  });
});
