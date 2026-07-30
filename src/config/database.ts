import { PrismaClient } from '@prisma/client';

/**
 * Singleton PrismaClient instance.
 * Reused across the application to share connection pool.
 */
export const prisma = new PrismaClient({
  log: process.env.NODE_ENV === 'development' ? ['query', 'error', 'warn'] : ['error'],
});

/**
 * Graceful shutdown helper — disconnects Prisma on process exit.
 */
export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
  console.log('🔌 Database disconnected');
}
