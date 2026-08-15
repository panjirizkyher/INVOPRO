/**
 * KPI controller — TASK 003. Read-only query + rule management.
 * All KPI numbers derive from productivity_transactions (via kpiService).
 */
import { asyncHandler } from '../utils/response.js';
import kpiService from '../services/kpi.service.js';
import kpiRepo from '../repositories/kpi.repository.js';
import { getPermissions } from '../middleware/rbac.middleware.js';
import { ValidationError, NotFoundError, AuthorizationError } from '../utils/errors.js';

async function currentPeriod(type) {
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
  return kpiService.periodKeyFromTimestamp(now, type);
}

// GET /api/v1/kpi/me
export const getMe = asyncHandler(async (req, res) => {
  const periodType = (req.query.period_type || 'MONTHLY').toUpperCase();
  const periodKey = req.query.period_key || (await currentPeriod(periodType));
  const { metrics } = await kpiService.computeForUser(req.user.id, periodType, periodKey);
  res.json({ success: true, data: { period_type: periodType, period_key: periodKey, metrics } });
});

// GET /api/v1/kpi/users/:userId
export const getUser = asyncHandler(async (req, res) => {
  const userId = Number(req.params.userId);
  const viewAll = (await getPermissions(req.user.role_id, req.user.id)).has('kpi:view_all');
  if (!viewAll && Number(req.user.id) !== userId) {
    throw new AuthorizationError('Tidak dapat melihat KPI user lain.', { required: ['kpi:view_all'] });
  }
  const periodType = (req.query.period_type || 'MONTHLY').toUpperCase();
  const periodKey = req.query.period_key || (await currentPeriod(periodType));
  const { metrics } = await kpiService.computeForUser(userId, periodType, periodKey);
  res.json({ success: true, data: { user_id: userId, period_type: periodType, period_key: periodKey, metrics } });
});

// GET /api/v1/kpi/team
export const getTeam = asyncHandler(async (req, res) => {
  const periodType = (req.query.period_type || 'MONTHLY').toUpperCase();
  const periodKey = req.query.period_key || (await currentPeriod(periodType));
  const team = await kpiService.computeTeam(periodType, periodKey);
  res.json({ success: true, data: { period_type: periodType, period_key: periodKey, ...team } });
});

// GET /api/v1/kpi/leaderboard
export const getLeaderboard = asyncHandler(async (req, res) => {
  const periodType = (req.query.period_type || 'MONTHLY').toUpperCase();
  const periodKey = req.query.period_key || (await currentPeriod(periodType));
  const metric = (req.query.metric || 'PRODUCTIVITY_POINTS').toUpperCase();
  const board = await kpiService.rankPeriod(periodType, periodKey, metric);
  res.json({ success: true, data: { period_type: periodType, period_key: periodKey, metric, board } });
});

// GET /api/v1/kpi/summary
export const getSummary = asyncHandler(async (req, res) => {
  const periodType = (req.query.period_type || 'MONTHLY').toUpperCase();
  const periodKey = req.query.period_key || (await currentPeriod(periodType));
  const team = await kpiService.computeTeam(periodType, periodKey);
  const board = await kpiService.rankPeriod(periodType, periodKey, 'PRODUCTIVITY_POINTS');
  res.json({ success: true, data: { period_type: periodType, period_key: periodKey, team, top: board.slice(0, 5) } });
});

// GET /api/v1/kpi/history
export const getHistory = asyncHandler(async (req, res) => {
  const page = Number(req.query.page || 1);
  const perPage = Math.min(Number(req.query.per_page || 25), 100);
  const { rows, total, totalPages } = await kpiRepo.listResults({
    userId: req.query.user_id ? Number(req.query.user_id) : undefined,
    periodType: req.query.period_type ? req.query.period_type.toUpperCase() : undefined,
    periodKey: req.query.period_key,
    metric: req.query.metric ? req.query.metric.toUpperCase() : undefined,
    page, perPage,
  });
  res.json({ success: true, data: rows, meta: { page, per_page: perPage, total, total_pages: totalPages } });
});

// GET /api/v1/kpi/rules
export const listRules = asyncHandler(async (req, res) => {
  const rules = await kpiRepo.listRules({ activeOnly: req.query.active_only === '1' });
  res.json({ success: true, data: rules });
});

// POST /api/v1/kpi/rules
export const createRule = asyncHandler(async (req, res) => {
  const b = req.body;
  if (!b.metric || !b.target_value || !b.effective_from) {
    throw new ValidationError('metric, target_value, effective_from wajib');
  }
  const rule = await kpiRepo.createRuleVersion(b, req.user.id);
  res.status(201).json({ success: true, data: rule });
});

// PUT /api/v1/kpi/rules/:id
export const updateRule = asyncHandler(async (req, res) => {
  const rule = await kpiRepo.updateRule(req.params.id, req.body, req.user.id);
  res.json({ success: true, data: rule });
});

// POST /api/v1/kpi/recalculate
export const recalculate = asyncHandler(async (req, res) => {
  const periodType = (req.body.period_type || 'MONTHLY').toUpperCase();
  const result = await kpiService.recalculate(periodType);
  res.json({ success: true, data: result });
});

// PUT /api/v1/kpi/targets — batch update KPI target values (versioned rules).
// body: { PRODUCTIVITY_POINTS: 500, COMPLETION_RATE: 95, SLA_ACHIEVEMENT: 90,
//         AVERAGE_COMPLETION_TIME: 3600, COMPLETED_TASKS: 40, QUANTITY_COMPLETED: 1000 }
export const updateTargets = asyncHandler(async (req, res) => {
  const result = await kpiService.updateTargets(req.body || {}, req.user);
  res.json({ success: true, data: result });
});

export default { getMe, getUser, getTeam, getLeaderboard, getSummary, getHistory, listRules, createRule, updateRule, recalculate, updateTargets };
