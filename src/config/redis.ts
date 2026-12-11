import Redis from "ioredis";
import { env } from "./env";
import { logger } from "../shared/logger/logger";

let redis: Redis | null = null;

export function getRedis(): Redis {
  if (!redis) {
    redis = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: true,
      retryStrategy(times: number) {
        return Math.min(times * 200, 5000);
      },
    });

    redis.on("connect", () => logger.info("Redis connected"));
    redis.on("ready", () => logger.info("Redis ready"));
    redis.on("error", (err: Error) => logger.error("Redis error", { error: err.message }));
    redis.on("close", () => logger.warn("Redis connection closed"));
    redis.on("reconnecting", () => logger.warn("Redis reconnecting"));
  }
  return redis;
}

export async function connectRedis(): Promise<Redis> {
  const client = getRedis();
  if (client.status === "wait" || client.status === "end") {
    await client.connect();
  }
  return client;
}

export async function disconnectRedis(): Promise<void> {
  if (redis) {
    await redis.quit();
    redis = null;
  }
}

export async function redisHealthCheck(): Promise<boolean> {
  try {
    const client = getRedis();
    const res = await client.ping();
    return res === "PONG";
  } catch {
    return false;
  }
}
