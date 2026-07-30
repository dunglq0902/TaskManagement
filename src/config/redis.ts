import Redis from 'ioredis';
import { env } from './env';

/**
 * Redis connection configuration for ioredis.
 * Used by both the cache layer and BullMQ workers.
 */
export const redisConfig: any = {
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  password: env.REDIS_PASSWORD || undefined,
  maxRetriesPerRequest: null, // Required by BullMQ
};

if (env.REDIS_PASSWORD || (env.REDIS_HOST && !['localhost', '127.0.0.1', 'redis'].includes(env.REDIS_HOST))) {
  redisConfig.tls = {};
}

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
