import { Router } from 'express';
import ctrl from '../controllers/user.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePerm } from '../middleware/rbac.middleware.js';

const router = Router();
router.use(authenticate);
router.get('/', requirePerm('user:manage'), ctrl.list);
router.get('/roles', requirePerm('user:manage'), ctrl.listRoles);
// lightweight options list for dropdowns (authenticated users only — no admin perm)
router.get('/options', ctrl.listOptions);
router.get('/:id', requirePerm('user:manage'), ctrl.getOne);
router.post('/', requirePerm('user:manage'), ctrl.create);
router.put('/:id', requirePerm('user:manage'), ctrl.update);
router.put('/:id/role', requirePerm('user:manage'), ctrl.setRole);
router.get('/:id/permissions', requirePerm('user:manage'), ctrl.getPermissions);
router.put('/:id/permissions', requirePerm('user:manage'), ctrl.setPermissions);
// Hapus user (Panji) — hanya jika tanpa riwayat data
router.delete('/:id', requirePerm('user:manage'), ctrl.remove);
export default router;
