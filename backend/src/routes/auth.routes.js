import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import config from '../config/index.js';
import ctrl from '../controllers/auth.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { validate } from '../middleware/validation.middleware.js';
import { loginSchema } from '../validators/schemas.js';

const router = Router();

// Login gets a much tighter limit than the global API limiter.
const loginLimiter = rateLimit({
  windowMs: config.rateLimit.authWindowMs,
  max: config.rateLimit.authMax,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => config.isTest,
  message: {
    success: false,
    error: {
      code: 'RATE_LIMITED',
      message: 'Terlalu banyak percobaan login. Coba lagi nanti.',
      details: null,
    },
  },
});

router.post('/login', loginLimiter, validate(loginSchema), ctrl.login);
router.post('/logout', authenticate, ctrl.logout);
router.get('/me', authenticate, ctrl.me);
// Ganti password sendiri (Panji) — user dibuat dgn password default, bisa diganti sendiri.
router.post('/change-password', authenticate, ctrl.changePassword);

export default router;
