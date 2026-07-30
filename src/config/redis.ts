import Redis from 'ioredis';
import { env } from './env';

/**
 * Redis connection configuration for ioredis.
 * Used by both the cache layer and BullMQ workers.
 */
export const redisConfig = {
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  maxRetriesPerRequest: null, // Required by BullMQ
};

/**
 * Singleton Redis client for caching and token storage.
 */
export const redis = new Redis(redisConfig);

redis.on('connect', () => {
  console.log('✅ Redis connected');
});

redis.on('error', (err) => {
  console.error('❌ Redis connection error:', err.message);
});
