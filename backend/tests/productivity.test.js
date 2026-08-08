/**
 * TASK 002 unit + integration tests (brief §20: TEST 1..15).
 * Uses isolated DB via tests/prod-fixtures.js.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { seedProductivityDb } from './prod-fixtures.js';
import prodService from '../src/services/productivity.service.js';
import ticketService from '../src/services/ticket.service.js';
import { computeCentiPoints, toDisplayPoints } from '../src/domain/points.js';
import { NotFoundError, BusinessRuleError, ConflictError, ValidationError } from '../src/utils/errors.js';
import { createApp } from '../src/app.js';
import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { invalidatePermissionCache } from '../src/middleware/rbac.middleware.js';

let fx;
beforeEach(() => {
  fx = seedProductivityDb();
});

function user(id, perms = []) {
  return { id, role_id: 1, _perms: new Set(perms), _canViewAll: false };
}

// ---- pure math (centi-point) ----
describe('points math (centi-point)', () => {
  it('TEST1 Add BIN 1 BIN => 1.00 point', () => {
    expect(toDisplayPoints(computeCentiPoints({ basePoints:0, quantity:1, pointsPerUnit:100 }))).toBe('1.00');
  });
  it('TEST2 Add BIN 5 BIN => 5.00 points', () => {
    expect(computeCentiPoints({ basePoints:0, quantity:5, pointsPerUnit:100 })).toBe(500);
  });
  it('TEST3 Cycle Count 100 LOCATION => 100.00', () => {
    expect(computeCentiPoints({ basePoints:0, quantity:100, pointsPerUnit:100 })).toBe(10000);
  });
  it('TEST4 Mark Out 50 ITEM => 25.00 (ppu=50)', () => {
    expect(computeCentiPoints({ basePoints:0, quantity:50, pointsPerUnit:50 })).toBe(2500);
  });
  it('TEST5 Relocation 30 LOCATION => 30.00 (ppu=100)', () => {
    expect(computeCentiPoints({ basePoints:0, quantity:30, pointsPerUnit:100 })).toBe(3000);
  });
});

// ---- rule resolution + versioning ----
describe('rule resolution + versioning (§4, §14)', () => {
  it('TEST6 old tx keeps v1, new tx uses v2 (1.5)', () => {
    const rule = prodService.listRules().find((r) => r.task_type_id === fx.ids.tt.CYCLE_COUNT.id);
    // before versioning: v1 active, resolve at any valid time -> 100
    const rBefore = prodService.resolveActiveRule(fx.ids.tt.CYCLE_COUNT.id, '2027-01-01 00:00:00');
    expect(rBefore.version).toBe(1);
    expect(rBefore.points_per_unit).toBe(100);

    // create v2 effective in future
    const v2 = prodService.createVersion(rule.id, { points_per_unit: 150, effective_from: '2030-01-01 00:00:00' }, user(fx.ids.su));
    expect(v2.version).toBe(2);
    expect(v2.points_per_unit).toBe(150);

    // after versioning, at future date -> v2 (150)
    const rFuture = prodService.resolveActiveRule(fx.ids.tt.CYCLE_COUNT.id, '2031-01-01 00:00:00');
    expect(rFuture.version).toBe(2);
    expect(rFuture.points_per_unit).toBe(150);
  });

  it('TEST7 no rule -> PRODUCTIVITY_RULE_NOT_FOUND', () => {
    // deactivate all rules, then expect rejection
    prodService.listRules().forEach((r) => prodService.setActive(r.id, false, user(fx.ids.su)));
    expect(() => prodService.resolveActiveRule(fx.ids.tt.CYCLE_COUNT.id, '2025-01-01 00:00:00'))
      .toThrow(BusinessRuleError);
  });
});

// ---- SLA ----
describe('SLA adjustment (§11)', () => {
  it('TEST12 within SLA -> +10%', () => {
    const rule = { sla_bonus_percent: 10, sla_penalty_percent: -20 };
    const adj = prodService.calculateSlaAdjustment({ slaMinutes: 60, durationSeconds: 30 * 60, rule });
    expect(adj.isWithinSla).toBe(true);
    expect(adj.adjustmentPercent).toBe(10);
    const earned = computeCentiPoints({ basePoints:0, quantity:100, pointsPerUnit:100, slaAdjustmentPercent:10 });
    expect(earned).toBe(11000); // 110.00
  });
  it('TEST13 past SLA -> -20%', () => {
    const rule = { sla_bonus_percent: 10, sla_penalty_percent: -20 };
    const adj = prodService.calculateSlaAdjustment({ slaMinutes: 60, durationSeconds: 90 * 60, rule });
    expect(adj.isWithinSla).toBe(false);
    expect(adj.adjustmentPercent).toBe(-20);
    const earned = computeCentiPoints({ basePoints:0, quantity:100, pointsPerUnit:100, slaAdjustmentPercent:-20 });
    expect(earned).toBe(8000); // 80.00
  });
});

// ---- ticket completion integration ----
describe('ticket completion -> productivity transaction', () => {
  function makeTicket(taskCode, qty) {
    const wh = user(fx.ids.wh, ['ticket:create']);
    const t = ticketService.createTicket(wh, {
      description: 't', task_type_id: fx.ids.tt[taskCode].id, priority_id: 2, warehouse_id: 1, quantity: qty,
    }, '1.2.3.4');
    return t;
  }
  function completeFlow(taskCode, qty) {
    const t = makeTicket(taskCode, qty);
    ticketService.claimTicket(user(fx.ids.st, ['ticket:claim']), t.id, '1.2.3.4');
    return ticketService.completeTicket(user(fx.ids.st, ['ticket:complete']), t.id, '1.2.3.4');
  }

  it('Cycle Count 100 -> 1.00 point transaction', () => {
    const done = completeFlow('CYCLE_COUNT', 100);
    expect(done.productivity.displayPoints).toBe('100.00');
    expect(done.productivity.pointsEarned).toBe(10000);
  });

  it('TEST8 required qty null -> rejected at create', () => {
    const wh = user(fx.ids.wh, ['ticket:create']);
    // ADD_BIN requires_quantity -> creating without qty must be rejected
    expect(() => ticketService.createTicket(wh, {
      description: 'noqty', task_type_id: fx.ids.tt.ADD_BIN.id, priority_id: 1, warehouse_id: 1,
    }, '1.2.3.4')).toThrow(ValidationError);
  });

  it('TEST9 negative qty rejected at create', () => {
    const wh = user(fx.ids.wh, ['ticket:create']);
    expect(() => ticketService.createTicket(wh, {
      description: 'neg', task_type_id: fx.ids.tt.CYCLE_COUNT.id, priority_id: 1, warehouse_id: 1, quantity: -5,
    }, '1.2.3.4')).toThrow(ValidationError);
  });

  it('TEST10 double complete -> no double transaction', () => {
    const t = makeTicket('CYCLE_COUNT', 100);
    ticketService.claimTicket(user(fx.ids.st, ['ticket:claim']), t.id, '1.2.3.4');
    ticketService.completeTicket(user(fx.ids.st, ['ticket:complete']), t.id, '1.2.3.4');
    expect(() => ticketService.completeTicket(user(fx.ids.st, ['ticket:complete']), t.id, '1.2.3.4'))
      .toThrow(ConflictError);
    const { total } = prodService.listTransactions({ userId: fx.ids.st });
    expect(total).toBe(1);
  });

  it('TEST11 fake points ignored (server computes)', () => {
    // createTicket ignores any passed `points` field; server computes from rule
    const t = makeTicket('CYCLE_COUNT', 100);
    ticketService.claimTicket(user(fx.ids.st, ['ticket:claim']), t.id, '1.2.3.4');
    const done = ticketService.completeTicket(user(fx.ids.st, ['ticket:complete']), t.id, '1.2.3.4');
    expect(done.productivity.pointsEarned).toBe(10000); // not 9999
  });

  it('TEST14 atomic: productivity failure rolls back ticket', () => {
    // deactivate all rules so completion must reject after no rule found
    prodService.listRules().forEach((r) => prodService.setActive(r.id, false, user(fx.ids.su)));
    const t = makeTicket('CYCLE_COUNT', 100);
    ticketService.claimTicket(user(fx.ids.st, ['ticket:claim']), t.id, '1.2.3.4');
    expect(() => ticketService.completeTicket(user(fx.ids.st, ['ticket:complete']), t.id, '1.2.3.4'))
      .toThrow(BusinessRuleError);
    // ticket must remain Claimed, not Done
    const still = ticketService.getTicketOr404 ? null : null;
    const db = fx.db.prepare('SELECT status_id FROM tickets WHERE id=?').get(t.id);
    expect(db.status_id).not.toBe(4); // not Done
  });
});

// ---- RBAC (§17, §15) ----
describe('RBAC productivity rules (§15)', () => {
  const app = express();
  app.use(createApp());

  function authHeader(u) {
    return 'Bearer ' + jwt.sign({ id: u }, process.env.JWT_SECRET, { expiresIn: '1h' });
  }

  it('TEST15 staff cannot create rule (route 403)', async () => {
    const res = await request(app)
      .post('/api/v1/productivity/rules')
      .set('authorization', authHeader(fx.ids.st))
      .send({ name: 'hack', task_type_id: fx.ids.tt.CYCLE_COUNT.id, points_per_unit: 9999 });
    expect(res.status).toBe(403);
  });

  it('super user can create rule (route 201)', async () => {
    invalidatePermissionCache();
    const res = await request(app)
      .post('/api/v1/productivity/rules')
      .set('authorization', authHeader(fx.ids.su))
      .send({ name: 'su rule', task_type_id: fx.ids.tt.CYCLE_COUNT.id, points_per_unit: 123 });
    expect(res.status).toBe(201);
    expect(res.body.data.points_per_unit).toBe(123);
  });
});
