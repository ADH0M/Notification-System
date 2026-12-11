import { getRedis } from "../../../config/redis";
import { env } from "../../../config/env";
import { logger } from "../../../shared/logger/logger";
import type { ChannelName } from "../types/notification.types";

export type RateLimitResult = {
  allowed: boolean;
  scope: string;
  limit: number;
  remaining: number;
  retryAfterMs: number;
};

// Fixed-window counter using atomic INCR + EXPIRE.
// Returns [allowed(0/1), current, ttlMs]
const RATE_LIMIT_LUA = `
local current = redis.call('INCR', KEYS[1])
if current == 1 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
end
local ttl = redis.call('PTTL', KEYS[1])
local limit = tonumber(ARGV[2])
if current > limit then
  return {0, current, ttl}
end
return {1, current, ttl}
`;

function channelLimit(channel: ChannelName): number {
  switch (channel) {
    case "EMAIL": return env.NOTIFICATION_RATE_LIMIT_EMAIL;
    case "SMS": return env.NOTIFICATION_RATE_LIMIT_SMS;
    case "WEBHOOK": return env.NOTIFICATION_RATE_LIMIT_WEBHOOK;
  }
}

function perUserChannelLimit(channel: ChannelName): number {
  switch (channel) {
    case "EMAIL": return env.NOTIFICATION_RATE_LIMIT_PER_USER_EMAIL;
    case "SMS": return env.NOTIFICATION_RATE_LIMIT_PER_USER_SMS;
    case "WEBHOOK": return env.NOTIFICATION_RATE_LIMIT_PER_USER_WEBHOOK;
  }
}

async function checkOne(scope: string, key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  try {
    const redis = getRedis();
    const res = (await redis.eval(RATE_LIMIT_LUA, 1, key, String(windowMs), String(limit))) as [number, number, number];
    const allowed = res[0] === 1;
    const current = res[1] ?? 0;
    const ttlMs = Math.max(0, res[2] ?? windowMs);
    return {
      allowed,
      scope,
      limit,
      remaining: Math.max(0, limit - current),
      retryAfterMs: allowed ? 0 : ttlMs,
    };
  } catch (err) {
    // Fail-open for availability; log for visibility.
    logger.warn("Rate limiter Redis error; failing open", {
      scope,
      error: err instanceof Error ? err.message : String(err),
    });
    return { allowed: true, scope, limit, remaining: limit, retryAfterMs: 0 };
  }
}

export const rateLimiter = {
  async check(channel: ChannelName, userId: string, provider?: string): Promise<RateLimitResult> {
    const windowMs = env.NOTIFICATION_RATE_WINDOW_SEC * 1000;
    const windowBucket = Math.floor(Date.now() / windowMs); // stable bucket for key readability

    const checks: Array<{ scope: string; key: string; limit: number }> = [
      { scope: "global", key: `rl:global:${windowBucket}`, limit: env.NOTIFICATION_RATE_LIMIT_GLOBAL },
      { scope: `channel:${channel}`, key: `rl:channel:${channel}:${windowBucket}`, limit: channelLimit(channel) },
      { scope: `user:${channel}`, key: `rl:user:${userId}:${channel}:${windowBucket}`, limit: perUserChannelLimit(channel) },
    ];

    if (provider) {
      // Per-provider limit defaults to channel limit unless configured separately in DB later.
      checks.push({
        scope: `provider:${provider}`,
        key: `rl:provider:${provider}:${windowBucket}`,
        limit: channelLimit(channel),
      });
    }

    for (const c of checks) {
      const result = await checkOne(c.scope, c.key, c.limit, windowMs);
      if (!result.allowed) {
        logger.warn("Rate limit exceeded", { scope: result.scope, limit: result.limit, retryAfterMs: result.retryAfterMs, channel, userId });
        return result;
      }
    }

    return { allowed: true, scope: "ok", limit: 0, remaining: 0, retryAfterMs: 0 };
  },
};
