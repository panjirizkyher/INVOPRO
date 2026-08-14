/**
 * P-3 Report Center — controller (thin).
 */
import { ok, asyncHandler } from '../utils/response.js';
import reportService from '../services/report.service.js';

export const summary = asyncHandler(async (req, res) => {
  const data = await reportService.getSummary(req.query);
  ok(res, data);
});

export const detail = asyncHandler(async (req, res) => {
  const { limit, offset } = req.query;
  const data = await reportService.getDetail(req.query, { limit, offset });
  ok(res, data);
});

export default { summary, detail };
