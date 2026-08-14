/**
 * P-3 Report Center — tests.
 * Covers: summary aggregation, grouping, filters (date/user/task/status),
 * detail pagination, SLA stats, points join, RBAC route.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { seedProductivityDb } from './prod-fixtures.js';
import { createApp } from '../src/app.js';
import { getDb } from '../src/config/database.js';
import reportRepo from '../src/repositories/report.repository.js';
import ticketService from '../src/services/ticket.service.js';

let fx;
const db = getDb();
beforeEach(async () => {
  fx = await seedProductivityDb();
  const hash = bcrypt.hashSync('password123', 10);
  await db.run("UPDATE users SET password_hash=? WHERE email IN ('su@wipms.com','st@wipms.com','wh@wipms.com')", [hash]);
});

function user(id, perms = []) { return { id, role_id: 1, _perms: new Set(perms), _canViewAll: false }; }
function SU() { return user(fx.ids.su, ['ticket:create','ticket:view_all','ticket:claim','ticket:complete','report:view']); }
function ST() { return user(fx.ids.st, ['ticket:claim','ticket:complete','ticket:view_all']); }

async function makeTicket(taskCode, qty = 1, { claimer, desc } = {}) {
  const t = await ticketService.createTicket(SU(), {
    description: desc || `report test ${taskCode}`,
    task_type_id: fx.ids.tt[taskCode].id,
    priority_id: 2,
    warehouse_id: 1,
    area_id: 1,
    quantity: qty,
  }, '1.2.3.4');
  if (claimer) {
    await ticketService.claimTicket(claimer, t.id, '1.2.3.4');
    await ticketService.completeTicket(claimer, t.id, '1.2.3.4');
  }
  return t;
}

describe('P-3 Report Center — repository', () => {
  it('1. summary aggregates totals (tickets, done, points)', async () => {
    const st = ST();
    await makeTicket('CYCLE_COUNT', 3, { claimer: st });
    await makeTicket('CYCLE_COUNT', 2, { claimer: st });
    await makeTicket('ADD_BIN', 1); // open, not done

    const s = await reportRepo.summary({});
    expect(s.totals.total_tickets).toBe(3);
    expect(s.totals.done_tickets).toBe(2);
    expect(s.totals.total_points).toBeGreaterThan(0); // from completed tickets
    expect(s.totals.overdue_sla).toBeGreaterThanOrEqual(0);
  });

  it('2. group=task splits by task type', async () => {
    const st = ST();
    await makeTicket('CYCLE_COUNT', 1, { claimer: st });
    await makeTicket('ADD_BIN', 1, { claimer: st });
    const s = await reportRepo.summary({ group: 'task' });
    expect(s.group).toBe('task');
    expect(s.rows.length).toBeGreaterThanOrEqual(2);
    const names = s.rows.map((r) => r.group_key);
    expect(names).toContain('Cycle Count');
    expect(names).toContain('Tambah BIN');
  });

  it('3. date filter restricts window', async () => {
    const st = ST();
    await makeTicket('CYCLE_COUNT', 1, { claimer: st });
    const sEmpty = await reportRepo.summary({ from: '2000-01-01', to: '2000-01-02' });
    expect(sEmpty.totals.total_tickets).toBe(0);
    const sAll = await reportRepo.summary({});
    expect(sAll.totals.total_tickets).toBeGreaterThanOrEqual(1);
  });

  it('4. user filter (pic_id) restricts to that PIC', async () => {
    const st = ST();
    await makeTicket('CYCLE_COUNT', 1, { claimer: st });
    const s = await reportRepo.summary({ pic_id: fx.ids.st });
    expect(s.totals.total_tickets).toBeGreaterThanOrEqual(1);
    const sOther = await reportRepo.summary({ pic_id: fx.ids.wh });
    // wh has no tickets
    expect(sOther.totals.total_tickets).toBe(0);
  });

  it('5. detail paginates and joins SLA + points', async () => {
    const st = ST();
    await makeTicket('CYCLE_COUNT', 4, { claimer: st });
    const d = await reportRepo.detail({}, { limit: 10, offset: 0 });
    expect(d.total).toBeGreaterThanOrEqual(1);
    expect(d.rows.length).toBeGreaterThanOrEqual(1);
    const row = d.rows[0];
    expect(row.ticket_no).toBeTruthy();
    expect(row.points).toBeGreaterThan(0);
    expect(['ON_TIME', 'OVERDUE', null]).toContain(row.sla_status);
  });

  it('6. unknown group falls back to day (fail-closed)', async () => {
    const s = await reportRepo.summary({ group: 'hack; DROP TABLE' });
    expect(s.group).toBe('day');
  });

  it('7. search filters by description/ticket_no', async () => {
    await makeTicket('ADD_BIN', 1, { desc: 'UNIQSEARCH sentinel' });
    const s = await reportRepo.summary({ search: 'UNIQSEARCH' });
    expect(s.totals.total_tickets).toBe(1);
  });
});

describe('P-3 Report Center — HTTP routes', () => {
  let app, tokens;
  beforeEach(async () => {
    app = express();
    app.use(createApp());
    const login = async (email) => (await request(app).post('/api/v1/auth/login').send({ email, password: 'password123' })).body?.data?.token;
    tokens = { su: await login('su@wipms.com'), st: await login('st@wipms.com') };
  });
  const A = (t) => ({ Authorization: `Bearer ${t}` });

  it('8. summary endpoint returns 200 with totals (report:view)', async () => {
    const r = await request(app).get('/api/v1/reports/summary').set(...Object.entries(A(tokens.su))[0]);
    expect(r.status).toBe(200);
    expect(r.body.success).toBe(true);
    expect(r.body.data.totals).toBeTruthy();
  });

  it('9. detail endpoint returns 200 paginated', async () => {
    const r = await request(app).get('/api/v1/reports/detail?limit=5&offset=0').set(...Object.entries(A(tokens.su))[0]);
    expect(r.status).toBe(200);
    expect(Array.isArray(r.body.data.rows)).toBe(true);
  });

  it('10. staff without report:view -> 403 (server-side RBAC)', async () => {
    const r = await request(app).get('/api/v1/reports/summary').set(...Object.entries(A(tokens.st))[0]);
    expect(r.status).toBe(403);
  });
});
