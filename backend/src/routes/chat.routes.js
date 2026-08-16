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
// Bersihkan forum (admin) — hard delete; body {days} utk hanya pesan > N hari
router.post('/general/clear', requirePerm('config:system'), ctrl.clearForum);
// Bersihkan percakapan DM utk diri sendiri (soft delete)
router.post('/:userId/clear', ctrl.clearDm);
router.get('/:userId/messages', ctrl.messages);
router.post('/:userId/messages', ctrl.send);
router.post('/:userId/read', ctrl.read);

export default router;
