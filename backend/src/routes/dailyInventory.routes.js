import { Router } from 'express';
import ctrl from '../controllers/dailyInventory.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePerm } from '../middleware/rbac.middleware.js';
import multer from 'multer';

const router = Router();
router.use(authenticate);

// Daily Report Inventory (Panji): upload matrix report -> dashboard rangkuman
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

router.get('/daily-inventory', requirePerm('report:view'), ctrl.dashboard);
router.get('/daily-inventory/uploads', requirePerm('report:view'), ctrl.uploads);
router.post('/daily-inventory/upload', requirePerm('report:view'), upload.single('file'), ctrl.upload);

export default router;
