import express from 'express';
import cors from 'cors';
import { env } from './config/env';
import { disconnectDatabase } from './config/database';
import { redis } from './config/redis';
import { httpLogger, logger } from './middleware/logging.middleware';
import { globalErrorHandler } from './middleware/error.middleware';
import { metricsMiddleware, metricsHandler } from './metrics/metrics.middleware';
import authRoutes from './auth/auth.routes';
import userRoutes from './users/user.routes';
import taskRoutes from './tasks/task.routes';
import { scheduleArchiveCron } from './jobs/archive.cron';
// Import workers to start them
import './jobs/email.worker';

import path from 'path';

const app = express();

// ─── Global Middleware ──────────────────────────────────────────
app.use(cors());
app.use(express.json());
app.use(httpLogger);
app.use(metricsMiddleware);

// Serve static frontend UI assets from /public
app.use(express.static(path.resolve(process.cwd(), 'public')));

// ─── Health Check ───────────────────────────────────────────────
app.get('/health', (_req, res) => {
  res.status(200).json({
    success: true,
    data: {
      status: 'ok',
      timestamp: new Date().toISOString(),
    },
  });
});

// ─── Prometheus Metrics Endpoint ────────────────────────────────
app.get('/metrics', metricsHandler);

// ─── API Routes ─────────────────────────────────────────────────
app.use('/auth', authRoutes);
app.use('/users', userRoutes);
app.use('/tasks', taskRoutes);

// ─── Global Error Handler (must be last) ────────────────────────
app.use(globalErrorHandler);

// ─── Server Startup ─────────────────────────────────────────────
const server = app.listen(env.PORT, async () => {
  logger.info(`🚀 Server running on port ${env.PORT} [${env.NODE_ENV}]`);

  // Schedule the archive cron job
  await scheduleArchiveCron();
});

// ─── Graceful Shutdown ──────────────────────────────────────────
async function gracefulShutdown(signal: string) {
  logger.info(`${signal} received. Shutting down gracefully...`);

  server.close(async () => {
    await disconnectDatabase();
    await redis.quit();
    logger.info('Server shut down successfully');
    process.exit(0);
  });

  // Force exit after 10 seconds if graceful shutdown fails
  setTimeout(() => {
    logger.error('Forced shutdown after timeout');
    process.exit(1);
  }, 10000);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

export default app;
