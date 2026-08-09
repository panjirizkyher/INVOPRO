/**
 * TASK 005B — Export authorization foundation.
 * Granular permission enforcement ONLY. Excel generation logic lands in 005D.
 * Handlers are placeholders that fail closed AFTER the permission guard.
 */
import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePerm } from '../middleware/rbac.middleware.js';
import { ok } from '../utils/response.js';

const router = Router();
router.use(authenticate);

// Placeholder: real export (filters → exceljs workbook) in 005D.
const placeholder = (req, res) =>
  ok(res, { message: 'export endpoint reserved (authorization foundation; 005D implements logic)' });

router.get('/tickets', requirePerm('export:tickets'), placeholder);
router.get('/productivity', requirePerm('export:productivity'), placeholder);
router.get('/kpi', requirePerm('export:kpi'), placeholder);
router.get('/dashboard', requirePerm('export:dashboard'), placeholder);
router.get('/daily-report', requirePerm('export:daily_report'), placeholder);
router.get('/cycle-count', requirePerm('export:cycle_count'), placeholder);
router.get('/bin', requirePerm('export:bin'), placeholder);
router.get('/item', requirePerm('export:item'), placeholder);

export default router;
