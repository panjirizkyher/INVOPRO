/**
 * Admin controller — system-level operations (data reset + database management).
 */
import { ok, asyncHandler } from '../utils/response.js';
import adminService from '../services/admin.service.js';

export const reset = asyncHandler(async (req, res) => {
  ok(res, await adminService.resetData(req.body || {}, req.user));
});

// Database Management — preview (tidak menghapus apa pun)
export const previewPurge = asyncHandler(async (req, res) => {
  ok(res, await adminService.previewPurge(req.query || {}));
});

// Database Management — hapus data (butuh confirm 'HAPUS')
export const purge = asyncHandler(async (req, res) => {
  ok(res, await adminService.purgeData(req.body || {}, req.user));
});

export default { reset, previewPurge, purge };
