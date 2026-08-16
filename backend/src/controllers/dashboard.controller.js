import dashboardService from '../services/dashboard.service.js';
import { ok, asyncHandler } from '../utils/response.js';

export const operational = asyncHandler(async (req, res) =>
  ok(res, await dashboardService.getOperationalDashboard(req.user))
);

export default { operational };
