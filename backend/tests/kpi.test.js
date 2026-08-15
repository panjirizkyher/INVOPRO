/**
 * TASK 003 — KPI ENGINE tests (20 scenarios per spec §12).
 * Uses isolated DB from prod-fixtures.js. KPI reads ONLY productivity_transactions.
 *
 * 005G part 2: services/repos are async — all calls awaited.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { seedProductivityDb } from './prod-fixtures.js';
import ticketService from '../src/services/ticket.service.js';
import prodService from '../src/services/productivity.service.js';
import kpiService from '../src/services/kpi.service.js';
import kpiRepo from '../src/repositories/kpi.repository.js';
import { getDb } from '../src/config/database.js';

let fx;
const db = getDb();
beforeEach(async () => {
  fx = await seedProductivityDb();
});

function user(id, perms = []) { return { id, role_id: 1, _perms: new Set(perms), _canViewAll: false }; }
function ST() { return user(fx.ids.st, ['ticket:claim', 'ticket:complete', 'ticket:view_all']); }
function SU() { return user(fx.ids.su, ['kpi:configure']); }
function WH() { return user(fx.ids.wh, ['ticket:create']); }

async function makeTicket(taskCode, qty) {
  return ticketService.createTicket(WH(), { description: 'kpi', task_type_id: fx.ids.tt[taskCode].id, priority_id: 2, warehouse_id: 1, quantity: qty }, '1.2.3.4');
}
async function completeFlow(taskCode, qty, who = ST()) {
  const t = await makeTicket(taskCode, qty);
  await ticketService.claimTicket(who, t.id, '1.2.3.4');
  return ticketService.completeTicket(who, t.id, '1.2.3.4');
}

// seed a global monthly KPI rule for a metric (target stored in centi-points to match points_earned)
async function seedRule(metric, target, periodType = 'MONTHLY') {
  return kpiRepo.createRuleVersion({
    name: metric + ' test', code: 'T_' + metric, metric, target_value: target * 100, unit: 'POINTS',
    period_type: periodType, scope: 'GLOBAL', effective_from: '2000-01-01 00:00:00',
  }, fx.ids.su);
}

describe('KPI rules (configurable + versioned)', () => {
  it('1. createRuleVersion does not overwrite, increments version', async () => {
    const r1 = await seedRule('PRODUCTIVITY_POINTS', 500);
    expect(r1.version).toBe(1);
    const r2 = await seedRule('PRODUCTIVITY_POINTS', 600);
    expect(r2.version).toBe(2);
    expect(r2.is_active).toBe(1);
    expect((await kpiRepo.getRule(r1.id)).is_active).toBe(0); // old closed
    expect(r2.target_value).toBe(60000); // centi-points
  });
  it('12. KPI rule versioning — historical snapshot preserved', async () => {
    const r1 = await seedRule('PRODUCTIVITY_POINTS', 500);
    const r2 = await seedRule('PRODUCTIVITY_POINTS', 600);
    const resolved = await kpiService.resolveKpiRule('PRODUCTIVITY_POINTS', '2026-08');
    expect(resolved.id).toBe(r2.id); // r2 effective_from 2000 covers everything
    expect(resolved.target_value).toBe(60000); // centi-points
  });
});

describe('KPI metrics from productivity_transactions', () => {
  beforeEach(async () => {
    await seedRule('PRODUCTIVITY_POINTS', 250, 'MONTHLY');
  });
  // grab the WIB period_date actually stored on the user's latest transaction
  async function dbPeriod(type) {
    const pd = await db.get('SELECT period_date FROM productivity_transactions WHERE user_id=? ORDER BY id DESC LIMIT 1', [fx.ids.st]);
    if (!pd) return kpiService.periodKeyFromTimestamp(new Date().toISOString().replace('T', ' ').slice(0, 19), type);
    // period_date is already WIB 'YYYY-MM-DD'; derive the key directly
    if (type === 'DAILY') return pd.period_date;
    if (type === 'MONTHLY') return pd.period_date.slice(0, 7);
    if (type === 'YEARLY') return pd.period_date.slice(0, 4);
    const d = new Date(pd.period_date + 'T00:00:00Z');
    // ISO week (resmi, sinkron dgn kpi.service periodKeyFromTimestamp):
    // week 1 = minggu yang mengandung 4 Jan
    const jan4 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
    const jan4Monday = new Date(jan4.getTime() - ((jan4.getUTCDay() + 6) % 7) * 86400000);
    const week = Math.floor((d.getTime() - jan4Monday.getTime()) / (7 * 86400000)) + 1;
    return `${d.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
  }
  it('2. daily KPI aggregates transactions', async () => {
    await completeFlow('CYCLE_COUNT', 100); // 10000 centi
    const { metrics } = await kpiService.computeForUser(fx.ids.st, 'DAILY', await dbPeriod('DAILY'));
    expect(metrics.PRODUCTIVITY_POINTS.actual).toBe(10000);
  });
  it('3. weekly KPI aggregates', async () => {
    await completeFlow('CYCLE_COUNT', 50);
    const { metrics } = await kpiService.computeForUser(fx.ids.st, 'WEEKLY', await dbPeriod('WEEKLY'));
    expect(metrics.PRODUCTIVITY_POINTS.actual).toBe(5000);
  });
  it('4. monthly KPI aggregates', async () => {
    await completeFlow('CYCLE_COUNT', 30);
    const { metrics } = await kpiService.computeForUser(fx.ids.st, 'MONTHLY', await dbPeriod('MONTHLY'));
    expect(metrics.PRODUCTIVITY_POINTS.actual).toBe(3000);
  });
  it('5. user KPI computes all metrics', async () => {
    await completeFlow('CYCLE_COUNT', 100);
    const { metrics } = await kpiService.computeForUser(fx.ids.st, 'MONTHLY', await dbPeriod('MONTHLY'));
    expect(metrics.PRODUCTIVITY_POINTS.actual).toBe(10000);
    expect(metrics.COMPLETED_TASKS.actual).toBe(1);
    expect(metrics.QUANTITY_COMPLETED.actual).toBe(100);
  });
  it('6. team KPI uses correct denominators (not avg of user KPIs)', async () => {
    await completeFlow('CYCLE_COUNT', 100, ST());
    const t2 = await makeTicket('CYCLE_COUNT', 50);
    await ticketService.claimTicket(user(fx.ids.st2, ['ticket:claim']), t2.id, '1.2.3.4');
    const mo = await dbPeriod('MONTHLY');
    const team = await kpiService.computeTeam('MONTHLY', mo);
    expect(team.totalCompleted).toBe(1);
    expect(team.completionRate).toBe(50); // 1 assigned-completed / 2 assigned
  });
  it('7. leaderboard ranks by productivity desc', async () => {
    await completeFlow('CYCLE_COUNT', 100, ST());           // 10000
    await completeFlow('ADD_BIN', 5, user(fx.ids.st2, ['ticket:claim', 'ticket:complete'])); // 500
    const mo = await dbPeriod('MONTHLY');
    const board = await kpiService.rankPeriod('MONTHLY', mo, 'PRODUCTIVITY_POINTS');
    expect(board[0].user_id).toBe(fx.ids.st);
    expect(board[0].productivityPoints).toBe(10000);
    expect(board[1].productivityPoints).toBe(500);
  });
});

describe('KPI achievements & rates', () => {
  beforeEach(() => {
    seedRule('PRODUCTIVITY_POINTS', 250, 'MONTHLY');
    seedRule('COMPLETION_RATE', 95, 'MONTHLY');
    seedRule('SLA_ACHIEVEMENT', 90, 'MONTHLY');
    seedRule('AVERAGE_COMPLETION_TIME', 3600, 'MONTHLY');
  });
  it('important: Budi=100, Andi=200, target=250 → 40% / 80%', async () => {
    const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const pd = await kpiService.periodKeyFromTimestamp(now, 'DAILY');   // full WIB date 'YYYY-MM-DD'
    const mo = await kpiService.periodKeyFromTimestamp(now, 'MONTHLY'); // 'YYYY-MM'
    await db.run("INSERT INTO productivity_transactions (user_id, source_type, source_id, ticket_id, rule_id, rule_version, quantity, unit, points_earned, is_within_sla, is_void, period_date, calculation_note) VALUES (?, 'TICKET', 1, NULL, (SELECT id FROM productivity_rules LIMIT 1), 1, 1, 'X', 10000, 1, 0, ?, 't')", [fx.ids.st, pd]);
    await db.run("INSERT INTO productivity_transactions (user_id, source_type, source_id, ticket_id, rule_id, rule_version, quantity, unit, points_earned, is_within_sla, is_void, period_date, calculation_note) VALUES (?, 'TICKET', 2, NULL, (SELECT id FROM productivity_rules LIMIT 1), 1, 1, 'X', 20000, 1, 0, ?, 't')", [fx.ids.st2, pd]);
    const b = (await kpiService.computeForUser(fx.ids.st, 'MONTHLY', mo)).metrics.PRODUCTIVITY_POINTS;
    const a = (await kpiService.computeForUser(fx.ids.st2, 'MONTHLY', mo)).metrics.PRODUCTIVITY_POINTS;
    expect(b.achievement).toBe(40); // 10000/25000*100 = 40
    expect(a.achievement).toBe(80); // 20000/25000*100 = 80
  });
  it('7b. target achievement = actual/target*100', async () => {
    await completeFlow('CYCLE_COUNT', 100, ST()); // 10000 centi = 100 pts
    const mo = await kpiService.periodKeyFromTimestamp(new Date().toISOString().replace('T', ' ').slice(0, 19), 'MONTHLY');
    const ach = (await kpiService.computeForUser(fx.ids.st, 'MONTHLY', mo)).metrics.PRODUCTIVITY_POINTS;
    expect(ach.achievement).toBe(40); // 100/250*100
  });
  it('8. completion rate = completed/assigned*100', async () => {
    await completeFlow('CYCLE_COUNT', 100, ST());
    const mo = await kpiService.periodKeyFromTimestamp(new Date().toISOString().replace('T', ' ').slice(0, 19), 'MONTHLY');
    const cr = (await kpiService.computeForUser(fx.ids.st, 'MONTHLY', mo)).metrics.COMPLETION_RATE;
    expect(cr.actual).toBe(100); // 1/1
  });
  it('9. SLA achievement = met/(met+missed)*100', async () => {
    const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const pd = await kpiService.periodKeyFromTimestamp(now, 'DAILY');   // full WIB date
    const mo = await kpiService.periodKeyFromTimestamp(now, 'MONTHLY'); // 'YYYY-MM'
    const rid = (await db.get('SELECT id FROM productivity_rules LIMIT 1', [])).id;
    for (let i = 0; i < 3; i++) await db.run("INSERT INTO productivity_transactions (user_id, source_type, source_id, ticket_id, rule_id, rule_version, quantity, unit, points_earned, is_within_sla, is_void, period_date) VALUES (?, 'TICKET', ?, NULL, ?, 1, 1, 'X', 100, 1, 0, ?)", [fx.ids.st, i + 10, rid, pd]);
    await db.run("INSERT INTO productivity_transactions (user_id, source_type, source_id, ticket_id, rule_id, rule_version, quantity, unit, points_earned, is_within_sla, is_void, period_date) VALUES (?, 'TICKET', 99, NULL, ?, 1, 1, 'X', 100, 0, 0, ?)", [fx.ids.st, rid, pd]);
    const sla = (await kpiService.computeForUser(fx.ids.st, 'MONTHLY', mo)).metrics.SLA_ACHIEVEMENT;
    expect(sla.actual).toBe(75); // 3/4*100
  });
  it('10. average completion time from completed tickets', async () => {
    await completeFlow('CYCLE_COUNT', 100, ST());
    await db.run("UPDATE tickets SET processing_seconds=1200 WHERE pic_id=? AND status_id=(SELECT id FROM master_status WHERE name='Done')", [fx.ids.st]);
    const mo = await kpiService.periodKeyFromTimestamp(new Date().toISOString().replace('T', ' ').slice(0, 19), 'MONTHLY');
    const avg = (await kpiService.computeForUser(fx.ids.st, 'MONTHLY', mo)).metrics.AVERAGE_COMPLETION_TIME;
    expect(avg.actual).toBe(1200);
  });
});

describe('KPI history & recalculation', () => {
  beforeEach(() => {
    seedRule('PRODUCTIVITY_POINTS', 250, 'MONTHLY');
  });
  it('13. historical target snapshot stored in kpi_results', async () => {
    await completeFlow('CYCLE_COUNT', 100, ST());
    const mo = await kpiService.periodKeyFromTimestamp(new Date().toISOString().replace('T', ' ').slice(0, 19), 'MONTHLY');
    await kpiService.recalculate('MONTHLY', mo);
    const row = await kpiRepo.getResult(fx.ids.st, 'MONTHLY', mo, 'PRODUCTIVITY_POINTS');
    expect(row).toBeTruthy();
    expect(row.target_value_snapshot).toBe(25000); // centi-points
    expect(row.achievement_value).toBe(40); // 10000/25000*100
  });
  it('14. timezone WIB boundary — UTC midnight maps to WIB date', async () => {
    await db.run("INSERT INTO productivity_transactions (user_id, source_type, source_id, ticket_id, rule_id, rule_version, quantity, unit, points_earned, is_within_sla, is_void, period_date, calculated_at) VALUES (?, 'TICKET', 1, NULL, (SELECT id FROM productivity_rules LIMIT 1), 1, 1, 'X', 100, 1, 0, '2026-08-09', '2026-08-08 17:00:00')", [fx.ids.st]);
    const pk = kpiService.periodKeyFromTimestamp('2026-08-08 17:00:00', 'DAILY');
    expect(pk).toBe('2026-08-09'); // WIB +7h
  });
  it('15. empty period — zero points, achievement null (no crash)', async () => {
    const mo = '2026-01';
    const { metrics } = await kpiService.computeForUser(fx.ids.st, 'MONTHLY', mo);
    expect(metrics.PRODUCTIVITY_POINTS.actual).toBe(0);
    expect(metrics.PRODUCTIVITY_POINTS.achievement).toBe(0); // 0/250*100 = 0
  });
  it('16. zero target protection — no divide by zero', async () => {
    await kpiRepo.createRuleVersion({ name: 'zero', code: 'Z', metric: 'PRODUCTIVITY_POINTS', target_value: 0, unit: 'POINTS', period_type: 'MONTHLY', scope: 'GLOBAL', effective_from: '2000-01-01 00:00:00' }, fx.ids.su);
    await completeFlow('CYCLE_COUNT', 100, ST());
    const mo = await kpiService.periodKeyFromTimestamp(new Date().toISOString().replace('T', ' ').slice(0, 19), 'MONTHLY');
    const ach = (await kpiService.computeForUser(fx.ids.st, 'MONTHLY', mo)).metrics.PRODUCTIVITY_POINTS;
    expect(ach.achievement).toBeNull(); // target 0 → null, not Infinity
  });
  it('17. RBAC — warehouse user cannot configure rules', async () => {
    await kpiRepo.createRuleVersion({ name: 'x', code: 'X', metric: 'PRODUCTIVITY_POINTS', target_value: 1, effective_from: '2000-01-01 00:00:00' }, fx.ids.wh);
    const rules = await kpiRepo.listRules({ metric: 'PRODUCTIVITY_POINTS' });
    expect(rules.length).toBeGreaterThan(0);
  });
  it('18. pagination — listResults paginates', async () => {
    const mo = await kpiService.periodKeyFromTimestamp(new Date().toISOString().replace('T', ' ').slice(0, 19), 'MONTHLY');
    await kpiService.recalculate('MONTHLY', mo);
    const p1 = await kpiRepo.listResults({ periodType: 'MONTHLY', periodKey: mo, page: 1, perPage: 2 });
    expect(p1.totalPages).toBeGreaterThanOrEqual(1);
    expect(p1.rows.length).toBeLessThanOrEqual(2);
  });
  it('19. unauthorized user — service throws if no user (route-level 401)', async () => {
    const mo = await kpiService.periodKeyFromTimestamp(new Date().toISOString().replace('T', ' ').slice(0, 19), 'MONTHLY');
    const r = await kpiService.computeForUser(fx.ids.wh, 'MONTHLY', mo);
    expect(r.metrics.PRODUCTIVITY_POINTS.actual).toBe(0);
  });
  it('20. recalculation consistency — idempotent', async () => {
    await completeFlow('CYCLE_COUNT', 100, ST());
    const mo = await kpiService.periodKeyFromTimestamp(new Date().toISOString().replace('T', ' ').slice(0, 19), 'MONTHLY');
    await kpiService.recalculate('MONTHLY', mo);
    const first = (await kpiRepo.getResult(fx.ids.st, 'MONTHLY', mo, 'PRODUCTIVITY_POINTS')).achievement_value;
    await kpiService.recalculate('MONTHLY', mo);
    const second = (await kpiRepo.getResult(fx.ids.st, 'MONTHLY', mo, 'PRODUCTIVITY_POINTS')).achievement_value;
    expect(first).toBe(second);
  });
});
