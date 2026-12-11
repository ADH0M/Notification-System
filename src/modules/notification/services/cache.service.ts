import { getRedis } from "../../../config/redis";
import { env } from "../../../config/env";
import { logger } from "../../../shared/logger/logger";

const PREFIX = "notif:";

export const cacheService = {
  async get<T>(key: string): Promise<T | null> {
    try {
      const redis = getRedis();
      const raw = await redis.get(PREFIX + key);
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch (err) {
      logger.warn("Cache get failed; falling back to source", {
        error: err instanceof Error ? err.message : String(err),
        cacheKey: key,
      });
      return null;
    }
  },

  async set<T>(key: string, value: T, ttlSec = env.NOTIFICATION_CACHE_TTL_SEC): Promise<void> {
    try {
      const redis = getRedis();
      await redis.set(PREFIX + key, JSON.stringify(value), "EX", ttlSec);
    } catch (err) {
      logger.warn("Cache set failed", {
        error: err instanceof Error ? err.message : String(err),
        cacheKey: key,
      });
    }
  },

  async del(key: string): Promise<void> {
    try {
      const redis = getRedis();
      await redis.del(PREFIX + key);
    } catch (err) {
      logger.warn("Cache delete failed", {
        error: err instanceof Error ? err.message : String(err),
        cacheKey: key,
      });
    }
  },

  async getOrSet<T>(key: string, loader: () => Promise<T>, ttlSec = env.NOTIFICATION_CACHE_TTL_SEC): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) return cached;
    const value = await loader();
    // cache only non-null/undefined values
    if (value !== null && value !== undefined) {
      await this.set(key, value, ttlSec);
    }
    return value;
  },

  keys: {
    preference: (userId: string, eventType: string, channel: string) => `pref:${userId}:${eventType}:${channel}`,
    template: (key: string, channel: string, locale: string) => `tpl:${key}:${channel}:${locale}`,
    config: (key: string) => `config:${key}`,
    user: (userId: string) => `user:${userId}`,
  },
};
