/**
 * Centralized error handler. Last middleware in the chain.
 * Never leaks SQL text, stack traces, or secrets to the client.
 */
import { AppError } from '../utils/errors.js';
import logger from '../utils/logger.js';
import config from '../config/index.js';

export function notFoundHandler(req, res) {
  return res.status(404).json({
    success: false,
    error: {
      code: 'ROUTE_NOT_FOUND',
      message: 'Endpoint tidak ditemukan.',
      details: null,
    },
  });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  // Multer errors (file too large, unexpected field, etc.) are client-side
  // contract violations → 400, never 500.
  const isMulter = err?.name === 'MulterError';
  const isApp = err instanceof AppError;
  const status = isMulter ? 400 : isApp ? err.status : 500;
  const code = isMulter ? 'UPLOAD_ERROR' : isApp ? err.code : 'INTERNAL_ERROR';

  // Unexpected errors get a generic message — the real one only goes to logs.
  const message = isMulter
    ? 'File tidak valid atau melebihi batas ukuran (maks 10MB).'
    : isApp
      ? err.message
      : 'Terjadi kesalahan pada server. Silakan coba lagi.';

  const logMeta = {
    code,
    status,
    path: req.originalUrl,
    method: req.method,
    userId: req.user?.id ?? null,
  };

  if (status >= 500) {
    logger.error(err.message, { ...logMeta, stack: err.stack, cause: err.cause?.message });
  } else {
    logger.warn(err.message, logMeta);
  }

  const body = {
    success: false,
    error: {
      code,
      message,
      details: isApp ? err.details ?? null : null,
    },
  };

  // Stack only in non-production, and only for unexpected errors.
  if (!config.isProduction && !isApp) {
    body.error.debug = err.message;
  }

  return res.status(status).json(body);
}

export default { errorHandler, notFoundHandler };
