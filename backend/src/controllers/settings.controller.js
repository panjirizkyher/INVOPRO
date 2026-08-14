/**
 * Settings controller — thin.
 */
import { ok, asyncHandler } from '../utils/response.js';
import settingsService from '../services/settings.service.js';

export const get = asyncHandler(async (req, res) => {
  ok(res, await settingsService.getAllSettings());
});

export const update = asyncHandler(async (req, res) => {
  ok(res, await settingsService.updateSettings(req.body, req.user));
});

export default { get, update };
