import masterService from '../services/master.service.js';
import { ok, created, asyncHandler, pageMeta } from '../utils/response.js';

const num = (v, d = 1) => Math.max(1, Number(v) || d);

export const list = asyncHandler(async (req, res) => {
  const result = await masterService.list(req.params.resource, {
    page: num(req.query.page),
    perPage: Math.min(100, num(req.query.per_page, 20)),
    search: req.query.search || '',
    sort: req.query.sort || 'id',
    order: req.query.order === 'DESC' ? 'DESC' : 'ASC',
    active: req.query.active || '',
    // passthrough FK filters (e.g. area?warehouse_id=1) — validated in repo
    warehouse_id: req.query.warehouse_id,
    area_id: req.query.area_id,
    zone_id: req.query.zone_id,
  }, req.user);
  return ok(res, result.rows, pageMeta(result.page, result.perPage, result.total));
});

export const getOne = asyncHandler(async (req, res) =>
  ok(res, await masterService.get(req.params.resource, Number(req.params.id), req.user))
);

export const create = asyncHandler(async (req, res) =>
  created(res, await masterService.create(req.params.resource, req.body, req.user))
);

export const update = asyncHandler(async (req, res) =>
  ok(res, await masterService.update(req.params.resource, Number(req.params.id), req.body, req.user))
);

export const setActive = asyncHandler(async (req, res) => {
  const active = req.body.active === true || req.body.active === 'true' || req.body.active === 1;
  return ok(res, await masterService.setActive(req.params.resource, Number(req.params.id), active, req.user));
});

export default { list, getOne, create, update, setActive };
