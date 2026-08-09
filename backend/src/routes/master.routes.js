import { Router } from 'express';
import ctrl from '../controllers/master.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePerm } from '../middleware/rbac.middleware.js';

const router = Router();
router.use(authenticate);

// resource -> permission prefix (matches 005B granular codes)
const PREFIX = {
  warehouse: 'master:warehouse', area: 'master:area', zone: 'master:zone', rack: 'master:rack',
  bin: 'master:bin', item: 'master:item', task_type: 'master:task_type', priority: 'master:priority',
  status: 'master:status', report_type: 'master:report_type', department: 'master:department', sla: 'master:sla',
};

// dynamic param middleware: resolve perm prefix for this resource
router.param('resource', (req, _res, next, resource) => {
  const prefix = PREFIX[resource];
  if (!prefix) return next(new Error('UNKNOWN_RESOURCE'));
  req._masterPrefix = prefix;
  next();
});

const view = (req, _res, next) => requirePerm(`${req._masterPrefix}:view`)(req, _res, next);
const cre = (req, _res, next) => requirePerm(`${req._masterPrefix}:create`)(req, _res, next);
const upd = (req, _res, next) => requirePerm(`${req._masterPrefix}:update`)(req, _res, next);
const del = (req, _res, next) => requirePerm(`${req._masterPrefix}:delete`)(req, _res, next);

router.get('/:resource', view, ctrl.list);
router.get('/:resource/:id', view, ctrl.getOne);
router.post('/:resource', cre, ctrl.create);
router.patch('/:resource/:id', upd, ctrl.update);
router.patch('/:resource/:id/status', del, ctrl.setActive); // deactivate == :delete perm (granular)

export default router;
