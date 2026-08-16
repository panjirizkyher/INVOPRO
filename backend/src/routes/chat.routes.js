import { Router } from 'express';
import ctrl from '../controllers/chat.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePerm } from '../middleware/rbac.middleware.js';

const router = Router();

// Chat internal (Panji) — semua endpoint butuh perm chat:access.
router.use(authenticate, requirePerm('chat:access'));
router.get('/contacts', ctrl.contacts);
router.get('/conversations', ctrl.conversations);
router.get('/general/messages', ctrl.generalMessages);
router.post('/general/messages', ctrl.generalSend);
router.get('/:userId/messages', ctrl.messages);
router.post('/:userId/messages', ctrl.send);
router.post('/:userId/read', ctrl.read);

export default router;
