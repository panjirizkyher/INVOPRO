import prodService from '../services/productivity.service.js';
import { ok, created, asyncHandler, pageMeta } from '../utils/response.js';
import { getPermissions } from '../middleware/rbac.middleware.js';

export const listRules = asyncHandler(async (req, res) => {
  const includeInactive = req.query.include_inactive === '1' || req.query.include_inactive === 'true';
  return ok(res, await prodService.listRules(includeInactive));
});

export const getRule = asyncHandler(async (req, res) =>
  ok(res, await prodService.getRule(Number(req.params.id)))
);

export const createRule = asyncHandler(async (req, res) =>
  created(res, await prodService.createRule(req.body, req.user))
);

export const createVersion = asyncHandler(async (req, res) =>
  created(res, await prodService.createVersion(Number(req.params.id), req.body, req.user))
);

export const activate = asyncHandler(async (req, res) =>
  ok(res, await prodService.setActive(Number(req.params.id), true, req.user))
);

export const deactivate = asyncHandler(async (req, res) =>
  ok(res, await prodService.setActive(Number(req.params.id), false, req.user))
);

export const listTransactions = asyncHandler(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const perPage = Math.min(100, Math.max(1, Number(req.query.per_page) || 50));
  // object-level scope: non-view_all users only see their own
  const scopeUserId = req.user && !req.user._canViewAll ? req.user.id : (req.query.user_id ? Number(req.query.user_id) : null);
  const result = await prodService.listTransactions({ userId: scopeUserId, page, perPage, period: req.query.period || null });
  return ok(res, result.rows, pageMeta(result.page, result.perPage, result.total));
});

export const byTaskType = asyncHandler(async (req, res) => {
  const period = req.query.period === 'today' || req.query.period === 'week' || req.query.period === 'month' ? req.query.period : null;
  // staff hanya melihat breakdown dirinya; leader/super dgn kpi:view_all melihat semua
  const perms = await getPermissions(req.user.role_id, req.user.id);
  const userId = perms.has('kpi:view_all') ? null : req.user.id;
  return ok(res, await prodService.productivityByTaskType(period, userId));
});

export const getTransaction = asyncHandler(async (req, res) =>
  ok(res, await prodService.getTransaction(Number(req.params.id)))
);

export default {
  listRules, getRule, createRule, createVersion, activate, deactivate,
  listTransactions, byTaskType, getTransaction,
};
