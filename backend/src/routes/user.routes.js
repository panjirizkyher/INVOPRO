import { Router } from 'express';
import ctrl from '../controllers/user.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePerm } from '../middleware/rbac.middleware.js';

const router = Router();
router.use(authenticate);
router.get('/', requirePerm('user:manage'), ctrl.list);
router.get('/roles', requirePerm('user:manage'), ctrl.listRoles);
router.get('/:id', requirePerm('user:manage'), ctrl.getOne);
router.post('/', requirePerm('user:manage'), ctrl.create);
router.put('/:id', requirePerm('user:manage'), ctrl.update);
router.put('/:id/role', requirePerm('user:manage'), ctrl.setRole);
export default router;
