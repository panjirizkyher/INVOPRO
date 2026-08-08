/**
 * Uniform response envelope (API_DESIGN.md §1).
 */

export function ok(res, data, meta) {
  const body = { success: true, data };
  if (meta) body.meta = meta;
  return res.json(body);
}

export function created(res, data) {
  return res.status(201).json({ success: true, data });
}

export function fail(res, status, code, message, details = null) {
  return res.status(status).json({
    success: false,
    error: { code, message, details },
  });
}

/** Pagination meta builder */
export function pageMeta(page, perPage, total) {
  return {
    page,
    per_page: perPage,
    total,
    total_pages: perPage > 0 ? Math.ceil(total / perPage) : 0,
  };
}

/** Wrap async controllers so rejections reach the error middleware. */
export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}
