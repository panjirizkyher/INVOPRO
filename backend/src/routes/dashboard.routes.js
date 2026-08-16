import { Router } from 'express';
import ctrl from '../controllers/dashboard.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';

const router = Router();

// Dashboard operasional — ringkasan lengkap (Panji, ala Lovable).
// Tanpa requirePerm khusus: semua user login bisa lihat ringkasan;
// data sensitif (leaderboard) sudah difilter di layer lain.
router.get('/operational', authenticate, ctrl.operational);

export default router;
