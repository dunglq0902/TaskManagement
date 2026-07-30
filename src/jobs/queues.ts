import { Queue } from 'bullmq';
import { redisConfig } from '../config/redis';

/**
 * BullMQ Queue for email-related jobs.
 * Jobs: 'send-welcome-email'
 */
export const emailQueue = new Queue('email-queue', {
  connection: redisConfig,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 1000, // 1s * 2^attempts
    },
    removeOnComplete: true,
    removeOnFail: false, // Keep failed jobs for DLQ inspection
  },
});

/**
 * BullMQ Queue for task archival cron jobs.
 */
export const archiveQueue = new Queue('archive-queue', {
  connection: redisConfig,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 2000,
    },
    removeOnComplete: true,
  },
});
