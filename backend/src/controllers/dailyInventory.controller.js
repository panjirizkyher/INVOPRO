import { ok, asyncHandler } from '../utils/response.js';
import dailyInventoryService from '../services/dailyInventory.service.js';

export const upload = asyncHandler(async (req, res) =>
  ok(res, await dailyInventoryService.uploadDailyInventory(req.file, req.user))
);

export const dashboard = asyncHandler(async (req, res) =>
  ok(res, await dailyInventoryService.getDashboard())
);

export const uploads = asyncHandler(async (req, res) =>
  ok(res, await dailyInventoryService.listUploads())
);

export default { upload, dashboard, uploads };
