import { redis } from '../config/redis';

/**
 * Invalidate all cached task list keys for a specific user.
 *
 * Strategy: Uses a Redis Set `user_cache_keys:<userId>` to track all cache keys
 * belonging to a user. This avoids using the KEYS command which blocks Redis.
 *
 * Per Section 5.2 of the design document.
 */
export async function invalidateUserTaskCache(userId: string): Promise<void> {
  const setKey = `user_cache_keys:${userId}`;
  const keys = await redis.smembers(setKey);

  if (keys.length > 0) {
    await redis.del(...keys);
  }

  await redis.del(setKey);
}
