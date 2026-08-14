import { Router } from 'express';
import ctrl from '../controllers/template.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePerm } from '../middleware/rbac.middleware.js';
import upload from '../middleware/upload.middleware.js';

const router = Router();
router.use(authenticate);

router.get('/', requirePerm('template:view'), ctrl.list);
router.get('/:id', validateId, requirePerm('template:view'), ctrl.getOne);
router.post('/', requirePerm('template:create'), ctrl.create);
router.put('/:id', validateId, requirePerm('template:update'), ctrl.update);
router.put('/:id/active', validateId, requirePerm('template:activate'), ctrl.setActive);
router.put('/:id/mappings', validateId, requirePerm('template:update'), ctrl.setMappings);
router.put('/:id/validations', validateId, requirePerm('template:update'), ctrl.setValidations);
router.post('/:id/process', validateId, requirePerm('template:process'),
  upload.single('file'), ctrl.process);
router.post('/:id/preview', validateId, requirePerm('template:process'),
  upload.single('file'), ctrl.preview);

function validateId(req, res, next) {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ success: false, error: 'Invalid id' });
  next();
}

export default router;
