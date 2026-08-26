/**
 * Express application assembly.
 * Replaces the broken app.ts / server.ts pair (they imported
 * routes/, middleware/ and config/ directories that never existed).
 */
import express, { Router } from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';

import config from './config/index.js';
import logger from './utils/logger.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';

import authRoutes from './routes/auth.routes.js';
import ticketRoutes from './routes/ticket.routes.js';
import productivityRoutes from './routes/productivity.routes.js';
import kpiRoutes from './routes/kpi.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import chatRoutes from './routes/chat.routes.js';
import masterRoutes from './routes/master.routes.js';
import importRoutes from './routes/import.routes.js';
import exportRoutes from './routes/export.routes.js';
import templateRoutes from './routes/template.routes.js';
import userRoutes from './routes/user.routes.js';
import reportRoutes from './routes/report.routes.js';
import dailyInventoryRoutes from './routes/dailyInventory.routes.js';
import settingsRoutes from './routes/settings.routes.js';
import adminRoutes from './routes/admin.routes.js';

/**
 * Build the layered API.
 *
 * @param {{ withAliases?: boolean, withCatchAll?: boolean }} opts
 *   - withAliases: also mount at /api/auth and /api/tickets (legacy paths).
 *                  Disabled when mounted inside the monolith server.js so the
 *                  old endpoints keep working (no breaking change).
 *   - withCatchAll: install 404 + error handlers. Disabled when mounted as a
 *                  sub-app, otherwise it would swallow the parent's routes.
 *
 * Returns an express Router so it can be mounted with app.use() under any
 * prefix (e.g. /api/v1). When mounted standalone (tests / future), it also
 * attaches itself as an app because createApp is built on top of a Router
 * and the parent `app` is just the Express instance.
 */
export function createApp({ withAliases = true, withCatchAll = true } = {}) {
  const router = Router();

  // CORS + json + limiter are expected to be provided by the mounting app
  // already (server.js does this). We still add them when standalone.
  if (withCatchAll) {
    router.use(
      cors({
        origin(origin, cb) {
          if (!origin) return cb(null, true);
          if (config.cors.origins.includes(origin)) return cb(null, true);
          if (!config.isProduction && config.cors.origins.includes('*')) return cb(null, true);
          return cb(null, false);
        },
        credentials: true,
      })
    );
    router.use(express.json({ limit: '1mb' }));
    const globalLimiter = rateLimit({
      windowMs: config.rateLimit.windowMs,
      max: config.rateLimit.max,
      standardHeaders: true,
      legacyHeaders: false,
      skip: () => config.isTest,
    });
    router.use('/api/', globalLimiter);
  }

  // v1 (layered)
  const v1 = Router();
  v1.get('/health', (_req, res) =>
    res.json({ success: true, data: { status: 'ok' } })
  );
  v1.use('/auth', authRoutes);
  v1.use('/tickets', ticketRoutes);
  v1.use('/productivity', productivityRoutes);
  v1.use('/kpi', kpiRoutes);
  v1.use('/dashboard', dashboardRoutes);
  v1.use('/chat', chatRoutes);
  v1.use('/master-data', masterRoutes);
  v1.use('/import', importRoutes);
  v1.use('/export', exportRoutes);
  v1.use('/templates', templateRoutes);
  v1.use('/users', userRoutes);
  v1.use('/reports', reportRoutes);
  v1.use('/reports', dailyInventoryRoutes);
  v1.use('/settings', settingsRoutes);
  v1.use('/admin', adminRoutes);
  router.use('/api/v1', v1);

  if (withAliases) {
    router.use('/api/auth', authRoutes);
    router.use('/api/tickets', ticketRoutes);
  }

  if (withCatchAll) {
    router.use(notFoundHandler);
    router.use(errorHandler);
  }

  logger.info('Layered API initialised', { env: config.env });
  return router;
}

export default createApp;
