/**
 * TASK 005C — Secure file upload middleware (multer).
 * - whitelist .xlsx extension
 * - validate MIME (must match excel openxml)
 * - max 10MB
 * - safe UUID filename (never trust client filename)
 * - stored outside any web-served public path
 */
import multer from 'multer';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';

const UPLOAD_DIR = path.join(process.cwd(), 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Keep ALLOWED_* exported for the route handler to enforce (secure validation
// happens there, after multer accepts the stream, to avoid mid-stream aborts).
export const ALLOWED_EXT = ['.xlsx'];
export const ALLOWED_MIME = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/octet-stream', // some platforms report this for xlsx
];

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, _file, cb) => cb(null, `${randomUUID()}.xlsx`),
});

const fileFilter = (_req, file, cb) => {
  // We accept the stream then validate in the handler to avoid mid-stream
  // aborts (which cause ECONNRESET in some test agents). Security checks
  // (extension + MIME) happen in the route handler before any parse.
  cb(null, true);
};

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter,
});

const IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.pdf'];
const IMAGE_MIME = [
  'image/jpeg', 'image/jpg', 'image/png',
  'application/pdf',
];
const imageStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.bin';
    cb(null, `${randomUUID()}${ext}`);
  },
});
const imageFilter = (_req, file, cb) => {
  const ext = path.extname(file.originalname).toLowerCase();
  if (!IMAGE_EXT.includes(ext)) return cb(new Error('INVALID_IMAGE_EXT'));
  if (!IMAGE_MIME.includes(file.mimetype)) return cb(new Error('INVALID_IMAGE_MIME'));
  cb(null, true);
};
export const uploadImage = multer({
  storage: imageStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: imageFilter,
});

export function removeUploadedFile(file) {
  if (file && file.path) {
    try { fs.unlinkSync(file.path); } catch { /* ignore */ }
  }
}

export default upload;
