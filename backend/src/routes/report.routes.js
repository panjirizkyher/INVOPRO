/**
 * P-3 Report Center — routes.
 * GET /reports/summary  — aggregated rows + totals (groupable)
 * GET /reports/detail   — paginated ticket rows
 * Both honor the same filter set; RBAC via report:view (server-side).
 */
import { Router } from 'express';
import ctrl from '../controllers/report.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePerm } from '../middleware/rbac.middleware.js';

const router = Router();
router.use(authenticate);
router.get('/summary', requirePerm('report:view'), ctrl.summary);
router.get('/detail', requirePerm('report:view'), ctrl.detail);
export default router;
