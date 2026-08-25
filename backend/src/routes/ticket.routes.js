import { Router } from 'express';
import ctrl from '../controllers/ticket.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePerm } from '../middleware/rbac.middleware.js';
import { validate } from '../middleware/validation.middleware.js';
import {
  createTicketSchema,
  updateTicketSchema,
  idParamSchema,
  commentSchema,
  assignSchema,
} from '../validators/schemas.js';
import { uploadImage } from '../middleware/upload.middleware.js';

const router = Router();

// every route below is authenticated
router.use(authenticate);

router.get('/', requirePerm('ticket:view_own', 'ticket:view_all'), ctrl.list);

router.post('/', requirePerm('ticket:create'), validate(createTicketSchema), ctrl.create);

router.get(
  '/:id',
  validate(idParamSchema, 'params'),
  requirePerm('ticket:view_own', 'ticket:view_all'),
  ctrl.detail
);

router.put(
  '/:id',
  validate(idParamSchema, 'params'),
  requirePerm('ticket:update'),
  validate(updateTicketSchema),
  ctrl.update
);

// ---- domain actions (workflow) ----

router.post(
  '/:id/claim',
  validate(idParamSchema, 'params'),
  requirePerm('ticket:claim'),
  ctrl.claim
);

router.post(
  '/:id/assign',
  validate(idParamSchema, 'params'),
  requirePerm('ticket:assign'),
  validate(assignSchema),
  ctrl.assign
);

router.post(
  '/bulk/complete',
  requirePerm('ticket:complete'),
  ctrl.bulkComplete
);

router.post(
  '/:id/complete',
  validate(idParamSchema, 'params'),
  requirePerm('ticket:complete'),
  ctrl.complete
);

router.post(
  '/:id/comments',
  validate(idParamSchema, 'params'),
  requirePerm('ticket:comment'),
  validate(commentSchema),
  ctrl.comment
);

// image attachment upload (non-public uploads dir, UUID filename)
router.post(
  '/:id/images',
  validate(idParamSchema, 'params'),
  requirePerm('ticket:upload'),
  uploadImage.single('file'),
  ctrl.uploadImage
);

export default router;
