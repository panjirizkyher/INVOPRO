/**
 * TASK 005D — Excel Export endpoints.
 * Authorization: granular export:<entity> permission (fail-closed). No master:manage
 * fallback. Read-only: fetch -> exceljs workbook -> downloadable .xlsx attachment.
 */
import { Router } from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePerm } from '../middleware/rbac.middleware.js';
import exportService from '../services/export.service.js';
import { ENTITY_PERM } from '../repositories/export.repository.js';
import { ValidationError } from '../utils/errors.js';

const router = Router();
router.use(authenticate);

// route key -> perm (mirrors seed granular codes exactly)
const PERM = ENTITY_PERM;

function parseFilters(req) {
  const f = {};
  if (req.query.from) f.from = String(req.query.from);
  if (req.query.to) f.to = String(req.query.to);
  if (req.query.warehouse_id) {
    const wid = Number(req.query.warehouse_id);
    if (!Number.isInteger(wid)) throw new ValidationError('warehouse_id harus angka.', { code: 'BAD_FILTER' });
    f.warehouse_id = wid;
  }
  return f;
}

const handler = (routeKey) => async (req, res, next) => {
  try {
    const filters = parseFilters(req);
    const result = await exportService.exportEntity(routeKey, filters, req.user);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    return res.status(200).send(Buffer.from(result.buffer));
  } catch (e) {
    return next(e);
  }
};

router.get('/tickets', requirePerm(PERM.tickets), handler('tickets'));
router.get('/productivity', requirePerm(PERM.productivity), handler('productivity'));
router.get('/kpi', requirePerm(PERM.kpi), handler('kpi'));
router.get('/dashboard', requirePerm(PERM.dashboard), handler('dashboard'));
router.get('/daily-report', requirePerm(PERM['daily-report']), handler('daily-report'));
router.get('/cycle-count', requirePerm(PERM['cycle-count']), handler('cycle-count'));
router.get('/bin', requirePerm(PERM.bin), handler('bin'));
router.get('/item', requirePerm(PERM.item), handler('item'));

// Report Center export — grouped summary + full ticket detail in one .xlsx.
// Reuses the same filters as the report UI (from/to/status/priority/warehouse/
// area/task/pic/search/group). Perm: export:tickets (report center data).
router.get('/report', requirePerm(PERM.tickets), async (req, res, next) => {
  try {
    const result = await exportService.exportReport(req.query, req.user);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${result.filename}"`);
    return res.status(200).send(Buffer.from(result.buffer));
  } catch (e) {
    return next(e);
  }
});

export default router;
