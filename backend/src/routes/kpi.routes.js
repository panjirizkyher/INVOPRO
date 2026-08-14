import { Router } from 'express';
import ctrl from '../controllers/kpi.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePerm } from '../middleware/rbac.middleware.js';
import { validate } from '../middleware/validation.middleware.js';
import { idParamSchema } from '../validators/schemas.js';

const router = Router();
router.use(authenticate);

// read
router.get('/me', requirePerm('kpi:view_own'), ctrl.getMe);
router.get('/users/:userId', requirePerm('kpi:view_own', 'kpi:view_all'), ctrl.getUser);
router.get('/team', requirePerm('kpi:view_team', 'kpi:view_all'), ctrl.getTeam);
router.get('/leaderboard', requirePerm('kpi:view_all'), ctrl.getLeaderboard);
router.get('/summary', requirePerm('kpi:view_all'), ctrl.getSummary);
router.get('/history', requirePerm('kpi:view_all'), ctrl.getHistory);
router.get('/rules', requirePerm('kpi:configure'), ctrl.listRules);

// configure (Super User / Admin)
router.post('/rules', requirePerm('kpi:configure'), ctrl.createRule);
router.put('/rules/:id', validate(idParamSchema, 'params'), requirePerm('kpi:configure'), ctrl.updateRule);
// PUT /kpi/targets — batch KPI target configuration (PRD: setting target KPI)
router.put('/targets', requirePerm('kpi:configure'), ctrl.updateTargets);
router.post('/recalculate', requirePerm('kpi:configure'), ctrl.recalculate);

export default router;
