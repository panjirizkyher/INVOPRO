/**
 * Admin routes — protected by config:system permission.
 * POST /admin/reset            body: { scope: 'transactions'|'full', confirm: 'RESET' }
 * GET  /admin/db/preview       query: { scope, from, to | olderThanDays }
 * POST /admin/db/purge         body: { scope, from, to | olderThanDays, confirm: 'HAPUS' }
 */
import { Router } from 'express';
import ctrl from '../controllers/admin.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePerm } from '../middleware/rbac.middleware.js';

const router = Router();
router.use(authenticate);
router.post('/reset', requirePerm('config:system'), ctrl.reset);
router.get('/db/preview', requirePerm('config:system'), ctrl.previewPurge);
router.post('/db/purge', requirePerm('config:system'), ctrl.purge);
export default router;
