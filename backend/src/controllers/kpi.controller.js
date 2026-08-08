/**
 * KPI controller — TASK 003. Read-only query + rule management.
 * All KPI numbers derive from productivity_transactions (via kpiService).
 */
import { asyncHandler } from '../utils/response.js';
import kpiService from '../services/kpi.service.js';
import kpiRepo from '../repositories/kpi.repository.js';
import { hasPermission } from '../middleware/rbac.middleware.js';
import { ValidationError, NotFoundError, AuthorizationError } from '../utils/errors.js';

function currentPeriod(type) {
  const now = new Date().toISOString().replace('T', ' ').slice(0, 19);
  return kpiService.periodKeyFromTimestamp(now, type);
}

// GET /api/v1/kpi/me
export const getMe = asyncHandler(async (req, res) => {
  const periodType = (req.query.period_type || 'MONTHLY').toUpperCase();
  const periodKey = req.query.period_key || currentPeriod(periodType);
  const { metrics } = kpiService.computeForUser(req.user.id, periodType, periodKey);
  res.json({ success: true, data: { period_type: periodType, period_key: periodKey, metrics } });
});

// GET /api/v1/kpi/users/:userId
export const getUser = asyncHandler(async (req, res) => {
  const userId = Number(req.params.userId);
  const viewAll = hasPermission(req.user, 'kpi:view_all');
  if (!viewAll && Number(req.user.id) !== userId) {
    throw new AuthorizationError('Tidak dapat melihat KPI user lain.', { required: ['kpi:view_all'] });
  }
  const periodType = (req.query.period_type || 'MONTHLY').toUpperCase();
  const periodKey = req.query.period_key || currentPeriod(periodType);
  const { metrics } = kpiService.computeForUser(userId, periodType, periodKey);
  res.json({ success: true, data: { user_id: userId, period_type: periodType, period_key: periodKey, metrics } });
});

// GET /api/v1/kpi/team
export const getTeam = asyncHandler(async (req, res) => {
  const periodType = (req.query.period_type || 'MONTHLY').toUpperCase();
  const periodKey = req.query.period_key || currentPeriod(periodType);
  const team = kpiService.computeTeam(periodType, periodKey);
  res.json({ success: true, data: { period_type: periodType, period_key: periodKey, ...team } });
});

// GET /api/v1/kpi/leaderboard
export const getLeaderboard = asyncHandler(async (req, res) => {
  const periodType = (req.query.period_type || 'MONTHLY').toUpperCase();
  const periodKey = req.query.period_key || currentPeriod(periodType);
  const metric = (req.query.metric || 'PRODUCTIVITY_POINTS').toUpperCase();
  const board = kpiService.rankPeriod(periodType, periodKey, metric);
  res.json({ success: true, data: { period_type: periodType, period_key: periodKey, metric, board } });
});

// GET /api/v1/kpi/summary
export const getSummary = asyncHandler(async (req, res) => {
  const periodType = (req.query.period_type || 'MONTHLY').toUpperCase();
  const periodKey = req.query.period_key || currentPeriod(periodType);
  const team = kpiService.computeTeam(periodType, periodKey);
  const board = kpiService.rankPeriod(periodType, periodKey, 'PRODUCTIVITY_POINTS');
  res.json({ success: true, data: { period_type: periodType, period_key: periodKey, team, top: board.slice(0, 5) } });
});

// GET /api/v1/kpi/history
export const getHistory = asyncHandler(async (req, res) => {
  const page = Number(req.query.page || 1);
  const perPage = Math.min(Number(req.query.per_page || 25), 100);
  const { rows, total, totalPages } = kpiRepo.listResults({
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
  const rules = kpiRepo.listRules({ activeOnly: req.query.active_only === '1' });
  res.json({ success: true, data: rules });
});

// POST /api/v1/kpi/rules
export const createRule = asyncHandler(async (req, res) => {
  const b = req.body;
  if (!b.metric || !b.target_value || !b.effective_from) {
    throw new ValidationError('metric, target_value, effective_from wajib');
  }
  const rule = kpiRepo.createRuleVersion(b, req.user.id);
  res.status(201).json({ success: true, data: rule });
});

// POST /api/v1/kpi/recalculate
export const recalculate = asyncHandler(async (req, res) => {
  const periodType = (req.body.period_type || 'MONTHLY').toUpperCase();
  const result = kpiService.recalculate(periodType);
  res.json({ success: true, data: result });
});

export default { getMe, getUser, getTeam, getLeaderboard, getSummary, getHistory, listRules, createRule, recalculate };
