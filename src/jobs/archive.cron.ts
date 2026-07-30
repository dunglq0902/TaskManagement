import { Worker } from 'bullmq';
import { redisConfig } from '../config/redis';
import { prisma } from '../config/database';
import { logger } from '../middleware/logging.middleware';
import { archiveQueue } from './queues';

/**
 * Schedule the archive cron job.
 * Runs daily at midnight (0 0 * * *) per Section 6.3.
 *
 * Process:
 * 1. Query tasks with status='DONE' and updatedAt older than 30 days
 * 2. Within a Prisma transaction:
 *    - Copy qualifying records to tasks_archive table
 *    - Delete original records from tasks table
 */
export async function scheduleArchiveCron(): Promise<void> {
  // Add a repeatable job that fires daily at midnight
  await archiveQueue.add(
    'archive-completed-tasks',
    {},
    {
      repeat: {
        pattern: '0 0 * * *', // Every day at midnight
      },
    }
  );

  logger.info('[Cron] Archive job scheduled: 0 0 * * *');
}

/**
 * BullMQ Worker for processing archive jobs.
 */
export const archiveWorker = new Worker(
  'archive-queue',
  async () => {
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    // Find completed tasks older than 30 days
    const tasksToArchive = await prisma.task.findMany({
      where: {
        status: 'DONE',
        updatedAt: { lte: thirtyDaysAgo },
      },
    });

    if (tasksToArchive.length === 0) {
      logger.info('[Cron] No tasks to archive');
      return;
    }

    // Execute archive within a transaction
    await prisma.$transaction(async (tx) => {
      // 1. Create archive records
      await tx.taskArchive.createMany({
        data: tasksToArchive.map((task) => ({
          originalId: task.id,
          title: task.title,
          description: task.description,
          status: task.status,
          priority: task.priority,
          userId: task.userId,
          createdAt: task.createdAt,
          updatedAt: task.updatedAt,
        })),
      });

      // 2. Delete original tasks
      await tx.task.deleteMany({
        where: {
          id: { in: tasksToArchive.map((t) => t.id) },
        },
      });
    });

    logger.info(`[Cron] Archived ${tasksToArchive.length} completed tasks`);
  },
  {
    connection: redisConfig,
    concurrency: 1, // Only one archive job at a time
  }
);

archiveWorker.on('failed', (job, err) => {
  logger.error({ jobId: job?.id, error: err.message }, '[Cron] Archive job failed');
});
