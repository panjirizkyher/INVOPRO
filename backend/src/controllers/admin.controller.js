/**
 * Admin controller — system-level operations (data reset for go-live).
 */
import { ok, asyncHandler } from '../utils/response.js';
import adminService from '../services/admin.service.js';

export const reset = asyncHandler(async (req, res) => {
  ok(res, await adminService.resetData(req.body || {}, req.user));
});

export default { reset };
