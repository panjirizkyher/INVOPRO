import { Router } from 'express';
import ctrl from '../controllers/productivity.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { hasPermission } from '../middleware/rbac.middleware.js';
import { requirePerm } from '../middleware/rbac.middleware.js';
import { validate } from '../middleware/validation.middleware.js';
import { idParamSchema, createRuleSchema } from '../validators/schemas.js';

const router = Router();
router.use(authenticate);

// transactions — any authed user may view (scoped server-side)
router.get('/transactions', requirePerm('productivity:view'), ctrl.listTransactions);
router.get('/transactions/:id', validate(idParamSchema, 'params'), requirePerm('productivity:view'), ctrl.getTransaction);

// TASK 004 dashboard: productivity aggregated by task type (reads productivity_transactions only)
router.get('/by-task-type', requirePerm('productivity:view'), ctrl.byTaskType);

// rules — view
router.get('/rules', requirePerm('productivity:rule:view'), ctrl.listRules);
router.get('/rules/:id', validate(idParamSchema, 'params'), requirePerm('productivity:rule:view'), ctrl.getRule);

// rules — manage (Super User / Admin)
router.post('/rules', requirePerm('productivity:rule:create'), validate(createRuleSchema), ctrl.createRule);
router.post('/rules/:id/version', validate(idParamSchema, 'params'), requirePerm('productivity:rule:update'), ctrl.createVersion);
router.put('/rules/:id/activate', validate(idParamSchema, 'params'), requirePerm('productivity:rule:activate'), ctrl.activate);
router.put('/rules/:id/deactivate', validate(idParamSchema, 'params'), requirePerm('productivity:rule:activate'), ctrl.deactivate);

export default router;
