/**
 * Admin routes — protected by config:system permission.
 * POST /admin/reset  body: { scope: 'transactions'|'full', confirm: 'RESET' }
 */
import { Router } from 'express';
import ctrl from '../controllers/admin.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePerm } from '../middleware/rbac.middleware.js';

const router = Router();
router.use(authenticate);
router.post('/reset', requirePerm('config:system'), ctrl.reset);
export default router;
