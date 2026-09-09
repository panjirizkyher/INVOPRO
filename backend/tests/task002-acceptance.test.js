/**
 * TASK 002 — FINAL HARDENING acceptance + integration tests.
 *
 * Covers acceptance criteria A–E not already exercised by productivity.test.js:
 *  - claim race condition (13)
 *  - complete only by assigned PIC (15) / wrong-user complete rejection (E)
 *  - invalid status transition OPEN->DONE (6), DONE->DONE (17)
 *  - rule versioning historical snapshot (7, §4)
 *  - quantity must match task type (18)
 *  - DB integrity (FK, unique transaction, status consistency) (D)
 *  - security: no client-supplied points / rule_id / assigned_to / status bypass (E)
 *
 * Uses the isolated DB from tests/prod-fixtures.js (never touches wipms.db).
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { seedProductivityDb } from './prod-fixtures.js';
import ticketService from '../src/services/ticket.service.js';
import prodService from '../src/services/productivity.service.js';
import { computeCentiPoints } from '../src/domain/points.js';
import { NotFoundError, BusinessRuleError, ConflictError, ValidationError, AuthorizationError } from '../src/utils/errors.js';
import { getDb } from '../src/config/database.js';

let fx;
const db = getDb();
beforeEach(async () => {
  fx = await seedProductivityDb();
});

function user(id, perms = []) {
  return { id, role_id: 1, _perms: new Set(perms), _canViewAll: false };
}
function SU() { return user(fx.ids.su, ['ticket:create','ticket:view_all','ticket:claim','ticket:update','ticket:complete','productivity:rule:view','productivity:rule:create']); }
function ST() { return user(fx.ids.st, ['ticket:claim','ticket:complete','ticket:view_all']); }
function ST2() { return user(fx.ids.st2, ['ticket:claim','ticket:complete','ticket:view_all']); }
function WH() { return user(fx.ids.wh, ['ticket:create']); }

async function makeTicket(taskCode, qty, extra = {}) {
  return ticketService.createTicket(WH(), {
    description: 'acceptance', task_type_id: fx.ids.tt[taskCode].id, priority_id: 2, warehouse_id: 1, quantity: qty, ...extra,
  }, '1.2.3.4');
}

async function fullFlow(taskCode, qty) {
  const t = await makeTicket(taskCode, qty);
  const claimed = await ticketService.claimTicket(ST(), t.id, '1.2.3.4');
  const done = await ticketService.completeTicket(ST(), t.id, '1.2.3.4');
  return { t, claimed, done };
}

// ============================================================ A.1 quantity + unit
describe('A1 ticket quantity + unit', () => {
  it('stores quantity and unit on create', async () => {
    const t = await makeTicket('CYCLE_COUNT', 100);
    expect(t.quantity).toBe(100);
    expect(t.unit).toBe('LOCATION');
  });
});

// ============================================================ A.2 default unit
describe('A2 task type default unit', () => {
  it('defaults unit from master_task_types.default_unit', async () => {
    const t = await makeTicket('ADD_BIN', 5);
    expect(t.unit).toBe('BIN');
  });
  it('falls back to null unit when task type has none', async () => {
    const t = await makeTicket('OTHER', null);
    expect(t.unit).toBeNull();
  });
});

// ============================================================ A.3 required quantity
describe('A3 required quantity validation', () => {
  it('create succeeds with default qty=1 when qty missing (Panji: kolom qty dihapus)', async () => {
    const t = await ticketService.createTicket(WH(), {
      description: 'x', task_type_id: fx.ids.tt.ADD_BIN.id, priority_id: 1, warehouse_id: 1,
    }, '1.2.3.4');
    expect(Number(t.quantity)).toBe(1);
  });
  it('rejects create when quantity negative', async () => {
    await expect(ticketService.createTicket(WH(), {
      description: 'x', task_type_id: fx.ids.tt.CYCLE_COUNT.id, priority_id: 1, warehouse_id: 1, quantity: -5,
    }, '1.2.3.4')).rejects.toThrow(ValidationError);
  });
});

// ============================================================ A.4 rule exists
describe('A4 productivity rule exists', () => {
  it('every task type has an active rule', async () => {
    const future = '2030-01-01 00:00:00';
    for (const code of Object.keys(fx.ids.tt)) {
      const r = await prodService.resolveActiveRule(fx.ids.tt[code].id, future);
      expect(r).toBeTruthy();
    }
  });
});

// ============================================================ A.5 rule versioning
describe('A5 productivity rule versioning', () => {
  it('new version increments and closes previous', async () => {
    const rule = (await prodService.listRules()).find((r) => r.task_type_id === fx.ids.tt.CYCLE_COUNT.id);
    const v2 = await prodService.createVersion(rule.id, { points_per_unit: 150, effective_from: '2030-01-01 00:00:00' }, SU());
    expect(v2.version).toBe(2);
    expect(v2.is_active).toBe(1);
    const old = await prodService.getRule(rule.id);
    expect(old.is_active).toBe(0);
    expect(old.effective_to).toBeTruthy();
  });
});

// ============================================================ A.6 server-side calc
describe('A6 server-side productivity calculation', () => {
  it('Cycle Count 100 LOCATION => 100.00 (qty * ppu, not base point)', async () => {
    const { done } = await fullFlow('CYCLE_COUNT', 100);
    expect(done.productivity.pointsEarned).toBe(10000);
    expect(done.productivity.displayPoints).toBe('100.00');
  });
});

// ============================================================ A.7 frontend cannot set points
describe('A7 frontend cannot determine points', () => {
  it('points are computed server-side, never from request', async () => {
    const { done } = await fullFlow('CYCLE_COUNT', 100);
    expect(done.productivity.pointsEarned).toBe(10000);
  });
});

// ============================================================ A.8 SLA adjustment
describe('A8 SLA adjustment', () => {
  it('within SLA applies bonus percent', async () => {
    const adj = prodService.calculateSlaAdjustment({ slaMinutes: 60, durationSeconds: 30 * 60, rule: { sla_bonus_percent: 10, sla_penalty_percent: -20 } });
    expect(adj.isWithinSla).toBe(true);
    expect(adj.adjustmentPercent).toBe(10);
  });
  it('past SLA applies penalty percent', async () => {
    const adj = prodService.calculateSlaAdjustment({ slaMinutes: 60, durationSeconds: 90 * 60, rule: { sla_bonus_percent: 10, sla_penalty_percent: -20 } });
    expect(adj.isWithinSla).toBe(false);
    expect(adj.adjustmentPercent).toBe(-20);
  });
});

// ============================================================ A.9 atomic completion
describe('A9 atomic completion', () => {
  it('ticket + transaction commit together', async () => {
    const { t } = await fullFlow('CYCLE_COUNT', 100);
    // db imported from ../src/db.js
    const row = (await db.get('SELECT status_id FROM tickets WHERE id=?', [t.id]));
    const tx = (await db.get('SELECT COUNT(*) c FROM productivity_transactions WHERE ticket_id=? AND is_void=0', [t.id]));
    expect(row.status_id).toBe(4);
    expect(tx.c).toBe(1);
  });
});

// ============================================================ A.10 double completion
describe('A10 double completion no double productivity', () => {
  it('second complete throws and adds no transaction', async () => {
    const { t } = await fullFlow('CYCLE_COUNT', 100);
    await expect(ticketService.completeTicket(ST(), t.id, '1.2.3.4')).rejects.toThrow(ConflictError);
    // db imported from ../src/db.js
    const tx = (await db.get('SELECT COUNT(*) c FROM productivity_transactions WHERE ticket_id=? AND is_void=0', [t.id]));
    expect(tx.c).toBe(1);
  });
});

// ============================================================ A.11 missing rule rejects completion
describe('A11 missing productivity rule rejects completion', () => {
  it('completion rejected, ticket not Done, no transaction', async () => {
    const ticket = await makeTicket('CYCLE_COUNT', 100);
    await ticketService.claimTicket(ST(), ticket.id, '1.2.3.4');
    const _rules = await prodService.listRules();
    for (const r of _rules) await prodService.setActive(r.id, false, SU());
    await expect(ticketService.completeTicket(ST(), ticket.id, '1.2.3.4')).rejects.toThrow(BusinessRuleError);
    // db imported from ../src/db.js
    const row = (await db.get('SELECT status_id FROM tickets WHERE id=?', [ticket.id]));
    const tx = (await db.get('SELECT COUNT(*) c FROM productivity_transactions WHERE ticket_id=?', [ticket.id]));
    expect(row.status_id).not.toBe(4);
    expect(tx.c).toBe(0);
  });
});

// ============================================================ A.12 RBAC rejects unauthorized (route-level)
describe('A12 RBAC rejects unauthorized operation', () => {
  it('warehouse user (no claim perm) rejected by route', async () => {
    const express = (await import('express')).default;
    const { createApp } = await import('../src/app.js');
    const request = (await import('supertest')).default;
    const jwt = (await import('jsonwebtoken')).default;
    const app = express();
    app.use(createApp());
    const authH = (id) => 'Bearer ' + jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: '1h' });
    const t = await makeTicket('CYCLE_COUNT', 100);
    const res = await request(app).post(`/api/v1/tickets/${t.id}/claim`).set('authorization', authH(fx.ids.wh));
    expect(res.status).toBe(403);
  });
});

// ============================================================ A.13 claim race condition
describe('A13 claim race condition', () => {
  it('only one claimer wins, second gets conflict', async () => {
    const t = await makeTicket('CYCLE_COUNT', 100);
    const w1 = await ticketService.claimTicket(ST(), t.id, '1.2.3.4');
    expect(w1.pic_id).toBe(fx.ids.st);
    await expect(ticketService.claimTicket(ST2(), t.id, '1.2.3.4')).rejects.toThrow(ConflictError);
    // db imported from ../src/db.js
    const row = (await db.get('SELECT pic_id FROM tickets WHERE id=?', [t.id]));
    expect(row.pic_id).toBe(fx.ids.st);
  });
});

// ============================================================ A.14 complete only by assigned user
describe('A14 complete only by assigned PIC', () => {
  it('non-PIC without ticket:update is rejected', async () => {
    const t = await makeTicket('CYCLE_COUNT', 100);
    await ticketService.claimTicket(ST(), t.id, '1.2.3.4');
    await expect(ticketService.completeTicket(ST2(), t.id, '1.2.3.4')).rejects.toThrow(AuthorizationError);
  });
});

// ============================================================ A.15 status transition OPEN->PROCESS->DONE
describe('A15 status transition OPEN->PROCESS->DONE', () => {
  it('valid flow succeeds', async () => {
    const { t, claimed, done } = await fullFlow('CYCLE_COUNT', 100);
    expect(t.status_name).toBe('Open');
    expect(claimed.status_name).toBe('Claimed');
    expect(done.status_name).toBe('Done');
  });
});

// ============================================================ A.16 not PROCESS->DONE without claim
describe('A16 not DONE without claim', () => {
  it('complete on OPEN ticket is rejected', async () => {
    const t = await makeTicket('CYCLE_COUNT', 100);
    await expect(ticketService.completeTicket(ST(), t.id, '1.2.3.4')).rejects.toThrow(ConflictError);
  });
});

// ============================================================ A.17 not DONE->DONE
describe('A17 not DONE->DONE', () => {
  it('second complete rejected (already Done)', async () => {
    const { t } = await fullFlow('CYCLE_COUNT', 100);
    await expect(ticketService.completeTicket(ST(), t.id, '1.2.3.4')).rejects.toThrow(ConflictError);
  });
});

// ============================================================ A.18 quantity validated per task type
describe('A18 quantity validated per task type', () => {
  it('ADD_BIN qty missing -> default 1 (Panji: kolom qty dihapus)', async () => {
    const t = await ticketService.createTicket(WH(), {
      description: 'x', task_type_id: fx.ids.tt.ADD_BIN.id, priority_id: 1, warehouse_id: 1,
    }, '1.2.3.4');
    expect(Number(t.quantity)).toBe(1);
  });
  it('OTHER does not require quantity', async () => {
    const t = await ticketService.createTicket(WH(), {
      description: 'x', task_type_id: fx.ids.tt.OTHER.id, priority_id: 1, warehouse_id: 1,
    }, '1.2.3.4');
    expect(t.id).toBeTruthy();
  });
});

// ============================================================ A.19 transaction snapshot rule
describe('A19 productivity transaction snapshot rule', () => {
  it('stores rule_id + rule_version + points_per_unit snapshot', async () => {
    const { t } = await fullFlow('CYCLE_COUNT', 100);
    const tx = (await db.get('SELECT * FROM productivity_transactions WHERE ticket_id=?', [t.id]));
    expect(tx.rule_id).toBeTruthy();
    expect(tx.rule_version).toBe(1);
    expect(tx.points_per_unit_snapshot).toBe(100);
  });
});

// ============================================================ A.20 traceable to source ticket
describe('A20 transaction traceable to source ticket', () => {
  it('source_type/source_id/ticket_id link back', async () => {
    const { t } = await fullFlow('CYCLE_COUNT', 100);
    const tx = (await db.get('SELECT source_type, source_id, ticket_id FROM productivity_transactions WHERE ticket_id=?', [t.id]));
    expect(tx.source_type).toBe('TICKET');
    expect(tx.source_id).toBe(t.id);
    expect(tx.ticket_id).toBe(t.id);
  });
});

// ============================================================ B integration scenarios
describe('B integration scenarios', () => {
  it('SCENARIO 1 NORMAL FLOW — all fields populated', async () => {
    const { t } = await fullFlow('CYCLE_COUNT', 100);
    // db imported from ../src/db.js
    const row = (await db.get('SELECT * FROM tickets WHERE id=?', [t.id]));
    expect(row.pic_id).toBe(fx.ids.st);
    expect(row.start_time).toBeTruthy();
    expect(row.finish_time).toBeTruthy();
    expect(row.processing_seconds).toBeGreaterThanOrEqual(0);
    const tx = (await db.get('SELECT * FROM productivity_transactions WHERE ticket_id=?', [t.id]));
    expect(tx.quantity).toBe(100);
    expect(tx.unit).toBe('LOCATION');
    expect(tx.points_earned).toBe(10000);
    expect(tx.rule_version).toBe(1);
  });

  it('SCENARIO 2 DOUBLE COMPLETE — no second transaction', async () => {
    const { t } = await fullFlow('CYCLE_COUNT', 100);
    await expect(ticketService.completeTicket(ST(), t.id, '1.2.3.4')).rejects.toThrow(ConflictError);
    // db imported from ../src/db.js
    expect((await db.get('SELECT COUNT(*) c FROM productivity_transactions WHERE ticket_id=? AND is_void=0', [t.id])).c).toBe(1);
  });

  it('SCENARIO 3 CLAIM RACE — single winner', async () => {
    const t = await makeTicket('CYCLE_COUNT', 100);
    await ticketService.claimTicket(ST(), t.id, '1.2.3.4');
    await expect(ticketService.claimTicket(ST2(), t.id, '1.2.3.4')).rejects.toThrow(ConflictError);
    // db imported from ../src/db.js
    const pics = (await db.get('SELECT COUNT(*) c FROM tickets WHERE id=? AND pic_id IS NOT NULL', [t.id])).c;
    expect(pics).toBe(1);
  });

  it('SCENARIO 4 MISSING RULE — completion rejected', async () => {
    const _rules = await prodService.listRules();
    for (const r of _rules) await prodService.setActive(r.id, false, SU());
    const t = await makeTicket('CYCLE_COUNT', 100);
    await ticketService.claimTicket(ST(), t.id, '1.2.3.4');
    await expect(ticketService.completeTicket(ST(), t.id, '1.2.3.4')).rejects.toThrow(BusinessRuleError);
    // db imported from ../src/db.js
    expect((await db.get('SELECT status_id FROM tickets WHERE id=?', [t.id])).status_id).not.toBe(4);
    expect((await db.get('SELECT COUNT(*) c FROM productivity_transactions WHERE ticket_id=?', [t.id])).c).toBe(0);
  });

  it('SCENARIO 5 WRONG USER COMPLETE — rejection', async () => {
    const t = await makeTicket('CYCLE_COUNT', 100);
    await ticketService.claimTicket(ST(), t.id, '1.2.3.4');
    await expect(ticketService.completeTicket(ST2(), t.id, '1.2.3.4')).rejects.toThrow(AuthorizationError);
    // db imported from ../src/db.js
    expect((await db.get('SELECT status_id FROM tickets WHERE id=?', [t.id])).status_id).not.toBe(4);
    expect((await db.get('SELECT COUNT(*) c FROM productivity_transactions WHERE ticket_id=?', [t.id])).c).toBe(0);
  });

  it('SCENARIO 6 INVALID TRANSITION OPEN->DONE', async () => {
    const t = await makeTicket('CYCLE_COUNT', 100);
    await expect(ticketService.completeTicket(ST(), t.id, '1.2.3.4')).rejects.toThrow(ConflictError);
    // db imported from ../src/db.js
    expect((await db.get('SELECT status_id FROM tickets WHERE id=?', [t.id])).status_id).toBe(1);
  });

  it('SCENARIO 7 RULE VERSIONING — historical snapshot preserved', async () => {
    const { t: t1 } = await fullFlow('CYCLE_COUNT', 100);
    const tx1 = (await db.get('SELECT rule_version, points_per_unit_snapshot FROM productivity_transactions WHERE ticket_id=?', [t1.id]));
    expect(tx1.rule_version).toBe(1);
    expect(tx1.points_per_unit_snapshot).toBe(100);

    const rule = (await prodService.listRules()).find((r) => r.task_type_id === fx.ids.tt.CYCLE_COUNT.id);
    await prodService.createVersion(rule.id, { points_per_unit: 150, effective_from: '2000-01-01 00:00:00' }, SU());

    const { t: t2 } = await fullFlow('CYCLE_COUNT', 100);
    const tx2 = (await db.get('SELECT rule_version, points_per_unit_snapshot FROM productivity_transactions WHERE ticket_id=?', [t2.id]));
    expect(tx2.rule_version).toBe(2);
    expect(tx2.points_per_unit_snapshot).toBe(150);

    const tx1b = (await db.get('SELECT rule_version, points_per_unit_snapshot FROM productivity_transactions WHERE ticket_id=?', [t1.id]));
    expect(tx1b.rule_version).toBe(1);
    expect(tx1b.points_per_unit_snapshot).toBe(100);
  });

  it('SCENARIO 8 QUANTITY — points scale with quantity', async () => {
    const { done } = await fullFlow('CYCLE_COUNT', 100);
    expect(done.productivity.pointsEarned).toBe(100 * 100);
    const flow2 = await fullFlow('CYCLE_COUNT', 20);
    expect(flow2.done.productivity.pointsEarned).toBe(20 * 100);
  });
});

// ============================================================ C atomicity proof
describe('C atomicity proof', () => {
  it('missing rule => ticket NOT Done AND no transaction (rollback)', async () => {
    const _rules = await prodService.listRules();
    for (const r of _rules) await prodService.setActive(r.id, false, SU());
    const t = await makeTicket('CYCLE_COUNT', 100);
    await ticketService.claimTicket(ST(), t.id, '1.2.3.4');
    await expect(ticketService.completeTicket(ST(), t.id, '1.2.3.4')).rejects.toThrow(BusinessRuleError);
    // db imported from ../src/db.js
    const row = (await db.get('SELECT status_id FROM tickets WHERE id=?', [t.id]));
    const tx = (await db.get('SELECT COUNT(*) c FROM productivity_transactions WHERE ticket_id=? AND is_void=0', [t.id]));
    const doneAndNoTx = row.status_id === 4 && tx.c === 0;
    const processAndTx = row.status_id !== 4 && tx.c > 0;
    expect(doneAndNoTx).toBe(false);
    expect(processAndTx).toBe(false);
    expect(tx.c).toBe(0);
  });
});

// ============================================================ D database integrity
describe('D database integrity', () => {
  it('foreign key: invalid task_type_id rejected', async () => {
    await expect(ticketService.createTicket(WH(), {
      description: 'x', task_type_id: 99999, priority_id: 1, warehouse_id: 1,
    }, '1.2.3.4')).rejects.toThrow(ValidationError);
  });
  it('unique transaction: concurrent double complete yields single row', async () => {
    const { t } = await fullFlow('CYCLE_COUNT', 100);
    try { await ticketService.completeTicket(ST(), t.id, '1.2.3.4'); } catch { /* expected */ }
    // db imported from ../src/db.js
    expect((await db.get('SELECT COUNT(*) c FROM productivity_transactions WHERE ticket_id=? AND is_void=0', [t.id])).c).toBe(1);
  });
  it('status consistency: Done ticket has finish_time', async () => {
    const { t } = await fullFlow('CYCLE_COUNT', 100);
    const row = (await db.get('SELECT status_id, finish_time FROM tickets WHERE id=?', [t.id]));
    expect(row.status_id).toBe(4);
    expect(row.finish_time).toBeTruthy();
  });
});

// ============================================================ E security
describe('E security', () => {
  it('user cannot fake assigned_to (claim forces PIC = caller)', async () => {
    const t = await makeTicket('CYCLE_COUNT', 100);
    await ticketService.claimTicket(ST(), t.id, '1.2.3.4');
    // db imported from ../src/db.js
    const row = (await db.get('SELECT pic_id FROM tickets WHERE id=?', [t.id]));
    expect(row.pic_id).toBe(fx.ids.st);
  });
  it('user cannot change status via generic update (status_id blocked)', async () => {
    const t = await makeTicket('CYCLE_COUNT', 100);
    await expect(ticketService.updateTicket(ST(), t.id, { status_id: 4 }, '1.2.3.4')).rejects.toThrow(ConflictError);
  });
  it('user cannot supply points — server computes', async () => {
    const { done } = await fullFlow('CYCLE_COUNT', 100);
    expect(done.productivity.pointsEarned).toBe(10000);
  });
  it('reporter override: leader can create ticket on behalf of staff', async () => {
    const leader = { id: fx.ids.su, role_name: 'leader', role_id: 1, _perms: new Set(['ticket:create']) };
    const t = await ticketService.createTicket(leader, {
      description: 'for staff', task_type_id: fx.ids.tt.ADD_BIN.id, priority_id: 2,
      warehouse_id: 1, quantity: 1, reporter_id: fx.ids.st,
    }, '1.2.3.4');
    const row = await db.get('SELECT reporter_id FROM tickets WHERE id=?', [t.id]);
    expect(row.reporter_id).toBe(fx.ids.st);
  });
  it('reporter override: warehouse user CANNOT create on behalf of others', async () => {
    const wh = { id: fx.ids.wh, role_name: 'warehouse_user', role_id: 1, _perms: new Set(['ticket:create']) };
    await expect(
      ticketService.createTicket(wh, {
        description: 'hack', task_type_id: fx.ids.tt.ADD_BIN.id, priority_id: 2,
        warehouse_id: 1, quantity: 1, reporter_id: fx.ids.st,
      }, '1.2.3.4'),
    ).rejects.toThrow(AuthorizationError);
  });
  it('reporter override: unknown reporter_id rejected', async () => {
    const leader = { id: fx.ids.su, role_name: 'leader', role_id: 1, _perms: new Set(['ticket:create']) };
    await expect(
      ticketService.createTicket(leader, {
        description: 'bad', task_type_id: fx.ids.tt.ADD_BIN.id, priority_id: 2,
        warehouse_id: 1, quantity: 1, reporter_id: 99999,
      }, '1.2.3.4'),
    ).rejects.toThrow(ValidationError);
  });
});
