/**
 * Settings routes — GET all (authenticated), PUT update (kpi:configure).
 * Covers: KPI config (daily target / bonus / penalty / hours) and
 * SLA per priority (low/medium/high/critical).
 */
import { Router } from 'express';
import ctrl from '../controllers/settings.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePerm } from '../middleware/rbac.middleware.js';

const router = Router();
router.use(authenticate);
router.get('/', ctrl.get);
router.put('/', requirePerm('kpi:configure'), ctrl.update);
export default router;
