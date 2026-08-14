/**
 * TASK 004 — Productivity by Task Type endpoint.
 * Verifies the dashboard widget reads ONLY productivity_transactions (never tickets),
 * aggregates SUM(points_earned) GROUP BY task_type, and respects period filters.
 *
 * 005G part 2: services are async — all service calls awaited.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { seedProductivityDb } from './prod-fixtures.js';
import ticketService from '../src/services/ticket.service.js';
import prodService from '../src/services/productivity.service.js';
import db from '../src/db.js';

let fx;
beforeEach(() => { fx = seedProductivityDb(); });

function user(id, perms = []) { return { id, role_id: 1, _perms: new Set(perms), _canViewAll: false }; }
function ST() { return user(fx.ids.st, ['ticket:claim', 'ticket:complete', 'ticket:view_all', 'productivity:view']); }
function WH() { return user(fx.ids.wh, ['ticket:create', 'productivity:view']); }

async function makeTicket(taskCode, qty) {
  return ticketService.createTicket(WH(), { description: 't', task_type_id: fx.ids.tt[taskCode].id, priority_id: 2, warehouse_id: 1, quantity: qty }, '1.2.3.4');
}
async function completeFlow(taskCode, qty, who = ST()) {
  const t = await makeTicket(taskCode, qty);
  await ticketService.claimTicket(who, t.id, '1.2.3.4');
  return ticketService.completeTicket(who, t.id, '1.2.3.4');
}

let _srcId = 0;
function insertTxn(userId, taskCode, points, periodDate) {
  const dbh = db;
  const rule = dbh.prepare('SELECT id FROM productivity_rules WHERE task_type_id = ? LIMIT 1').get(fx.ids.tt[taskCode].id);
  _srcId += 1;
  dbh.prepare(`INSERT INTO productivity_transactions
    (user_id, source_type, source_id, ticket_id, rule_id, rule_version, quantity, unit, points_earned, is_within_sla, is_void, period_date, calculated_at)
    VALUES (?, 'MANUAL', ?, NULL, ?, 1, 1, 'X', ?, 1, 0, ?, ?)`)
    .run(userId, _srcId, rule.id, points, periodDate, `${periodDate} 10:00:00`);
}

describe('Productivity by Task Type', () => {
  it('1. aggregates SUM(points_earned) GROUP BY task_type from productivity_transactions', async () => {
    insertTxn(fx.ids.st, 'CYCLE_COUNT', 3000, '2026-08-09');
    insertTxn(fx.ids.st, 'CYCLE_COUNT', 1000, '2026-08-09');
    insertTxn(fx.ids.st, 'MARK_OUT', 1500, '2026-08-09');
    const rows = await prodService.productivityByTaskType(null);
    const cc = rows.find((r) => r.task_type === 'Cycle Count');
    const mo = rows.find((r) => r.task_type === 'Mark Out');
    expect(cc.points).toBe(4000); // 3000 + 1000
    expect(mo.points).toBe(1500);
    // sourced from transactions, not tickets
    expect(rows.every((r) => typeof r.points === 'number')).toBe(true);
  });

  it('2. does NOT compute productivity from tickets directly', async () => {
    // create + complete a ticket (writes its own transaction) but ALSO insert a separate
    // transaction with a different point value. The widget must reflect transactions only.
    await completeFlow('CYCLE_COUNT', 100); // 10000 centi = 100 pts via rule
    insertTxn(fx.ids.st, 'CYCLE_COUNT', 7777, '2026-08-09'); // explicit separate txn
    const rows = await prodService.productivityByTaskType(null);
    const cc = rows.find((r) => r.task_type === 'Cycle Count');
    // 10000 (from completed ticket) + 7777 (explicit) = 17777, proving aggregation is from transactions
    expect(cc.points).toBe(17777);
  });

  it('3. period=today filters by WIB period_date', async () => {
    const dbh = db;
    const ins = (taskCode, pts, dateExpr) => {
      const rule = dbh.prepare('SELECT id FROM productivity_rules WHERE task_type_id = ? LIMIT 1').get(fx.ids.tt[taskCode].id);
      _srcId += 1;
      dbh.prepare(`INSERT INTO productivity_transactions (user_id,source_type,source_id,ticket_id,rule_id,rule_version,quantity,unit,points_earned,is_within_sla,is_void,period_date,calculated_at) VALUES (?, 'MANUAL', ?, NULL, ?, 1, 1, 'X', ?, 1, 0, ${dateExpr}, ${dateExpr})`)
        .run(fx.ids.st, _srcId, rule.id, pts);
    };
    ins('CYCLE_COUNT', 1000, "date('now','+7 hours')");          // today WIB
    ins('MARK_OUT', 2000, "date('now','+7 hours','-1 day')");     // yesterday
    const rows = await prodService.productivityByTaskType('today');
    const cc = rows.find((r) => r.task_type === 'Cycle Count');
    const mo = rows.find((r) => r.task_type === 'Mark Out');
    expect(cc.points).toBe(1000);
    expect(mo).toBeUndefined(); // not today
  });

  it('4. period=month filters by WIB year-month', async () => {
    const dbh = db;
    const ins = (taskCode, pts, dateExpr) => {
      const rule = dbh.prepare('SELECT id FROM productivity_rules WHERE task_type_id = ? LIMIT 1').get(fx.ids.tt[taskCode].id);
      _srcId += 1;
      dbh.prepare(`INSERT INTO productivity_transactions (user_id,source_type,source_id,ticket_id,rule_id,rule_version,quantity,unit,points_earned,is_within_sla,is_void,period_date,calculated_at) VALUES (?, 'MANUAL', ?, NULL, ?, 1, 1, 'X', ?, 1, 0, ${dateExpr}, ${dateExpr})`)
        .run(fx.ids.st, _srcId, rule.id, pts);
    };
    ins('CYCLE_COUNT', 1000, "date('now','+7 hours')");            // this month WIB
    ins('MARK_OUT', 2000, "date('now','+7 hours','-1 month')");   // last month
    const rows = await prodService.productivityByTaskType('month');
    const mo = rows.find((r) => r.task_type === 'Mark Out');
    expect(mo).toBeUndefined();
    const cc = rows.find((r) => r.task_type === 'Cycle Count');
    expect(cc.points).toBe(1000);
  });

  it('5. voided transactions are excluded', async () => {
    insertTxn(fx.ids.st, 'CYCLE_COUNT', 5000, '2026-08-09');
    const dbh = db;
    dbh.prepare("UPDATE productivity_transactions SET is_void = 1 WHERE points_earned = 5000").run();
    const rows = await prodService.productivityByTaskType(null);
    const cc = rows.find((r) => r.task_type === 'Cycle Count');
    expect(cc).toBeUndefined();
  });

  it('6. empty result when no transactions', async () => {
    const rows = await prodService.productivityByTaskType(null);
    expect(rows).toEqual([]);
  });
});
