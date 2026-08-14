/**
 * TASK 005C — Excel Import endpoints.
 * Flow enforced: upload -> validate file (multer) -> preview (NO commit) -> confirm (atomic).
 * Authorization: granular import:<module> permission (fail-closed).
 */
import { Router } from 'express';
import path from 'node:path';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePerm } from '../middleware/rbac.middleware.js';
import upload, { removeUploadedFile, ALLOWED_EXT, ALLOWED_MIME } from '../middleware/upload.middleware.js';
import importService from '../services/import.service.js';
import importRepo from '../repositories/import.repository.js';
import { getDb } from '../config/database.js';
import { asyncHandler, ok, created } from '../utils/response.js';
import { ValidationError } from '../utils/errors.js';

const router = Router();
router.use(authenticate);

const PERM = { bin: 'import:bin', item: 'import:item', 'daily-report': 'import:daily_report', 'cycle-count': 'import:cycle_count' };
const TYPE = { bin: 'bin', item: 'item', 'daily-report': 'daily_report', 'cycle-count': 'cycle_count' };

// Upload + PREVIEW (does NOT commit any business data)
// multer is route-level middleware (canonical pattern; avoids nested-callback hangs).
router.post(
  '/:module',
  requirePerm(PERM.bin, PERM.item, PERM['daily-report'], PERM['cycle-count']),
  upload.single('file'),
  (req, res, next) => {
    if (!req.file) return next(new ValidationError('File wajib diupload.', { code: 'NO_FILE' }));
    const mod = req.params.module;
    if (!PERM[mod]) return next(new ValidationError(`Modul import tidak dikenal: ${mod}`, { code: 'UNKNOWN_MODULE' }));
    // SECURITY: validate extension + MIME before parsing (avoids mid-stream abort)
    const ext = path.extname(req.file.originalname).toLowerCase();
    if (!ALLOWED_EXT.includes(ext)) {
      removeUploadedFile(req.file);
      return next(new ValidationError('Hanya file .xlsx yang diizinkan.', { code: 'BAD_EXTENSION' }));
    }
    if (!ALLOWED_MIME.includes(req.file.mimetype)) {
      removeUploadedFile(req.file);
      return next(new ValidationError('Tipe file tidak valid.', { code: 'BAD_MIME' }));
    }
    importService.preview(mod, req.file.path, req.user)
      .then((preview) => {
        // persist secure server-side path for later confirm
        return getDb().run('UPDATE import_jobs SET filename = ? WHERE id = ?', [req.file.path, preview.jobId])
          .then(() => ok(res, { jobId: preview.jobId, total: preview.total, valid: preview.valid, invalid: preview.invalid, errors: preview.errors }));
      })
      .catch((e) => { removeUploadedFile(req.file); next(e); });
  },
);

// CONFIRM (atomic commit)
router.post('/:module/confirm', requirePerm(PERM.bin, PERM.item, PERM['daily-report'], PERM['cycle-count']), asyncHandler(async (req, res) => {
  const mod = req.params.module;
  if (!PERM[mod]) throw new ValidationError(`Modul import tidak dikenal: ${mod}`, { code: 'UNKNOWN_MODULE' });
  const { jobId } = req.body;
  if (!jobId) throw new ValidationError('jobId wajib diisi.', { code: 'NO_JOB' });
  const result = await importService.confirm(Number(jobId), req.user);
  return created(res, result);
}));

// Import history
router.get('/:module/jobs', requirePerm(PERM.bin, PERM.item, PERM['daily-report'], PERM['cycle-count']), asyncHandler(async (req, res) => {
  const mod = req.params.module;
  if (!PERM[mod]) throw new ValidationError(`Modul import tidak dikenal: ${mod}`, { code: 'UNKNOWN_MODULE' });
  const jobs = await getDb().all('SELECT * FROM import_jobs WHERE import_type = ? ORDER BY created_at DESC LIMIT 50', [TYPE[mod]]);
  return ok(res, jobs);
}));

export default router;
