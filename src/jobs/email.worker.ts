import { Worker } from 'bullmq';
import { redisConfig } from '../config/redis';
import { sendEmail } from '../utils/email';
import { logger } from '../middleware/logging.middleware';

/**
 * BullMQ Worker for processing email jobs.
 * Handles 'send-welcome-email' job type per Section 6.1.
 *
 * Retry config: 3 attempts with exponential backoff (defined in queue).
 * Failed jobs after 3 retries are kept in DLQ for admin inspection.
 */
export const emailWorker = new Worker(
  'email-queue',
  async (job) => {
    if (job.name === 'send-welcome-email') {
      const { email, name } = job.data;

      await sendEmail({
        to: email,
        subject: 'Chào mừng bạn đến với Task Management System!',
        body: `Xin chào ${name || 'bạn'}, tài khoản của bạn đã được khởi tạo thành công.`,
      });

      logger.info(`[Worker] Sent welcome email to ${email}`);
    }
  },
  {
    connection: redisConfig,
    concurrency: 5, // Process up to 5 jobs concurrently
  }
);

emailWorker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, jobName: job?.name, error: err.message }, '[Worker] Job failed');
});

emailWorker.on('completed', (job) => {
  logger.info({ jobId: job.id, jobName: job.name }, '[Worker] Job completed');
});
