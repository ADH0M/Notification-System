import type { Request, Response } from "express";
import { prisma } from "../../../config/prisma";
import { redisHealthCheck } from "../../../config/redis";
import { getPublishChannel } from "../../../config/rabbitmq";

export const healthController = {
  async health(_req: Request, res: Response) {
    res.json({ status: "ok", service: "notification-system", timestamp: new Date().toISOString() });
  },

  async ready(_req: Request, res: Response) {
    const checks: Record<string, { ok: boolean; error?: string }> = {};

    try {
      await prisma.$queryRaw`SELECT 1`;
      checks.database = { ok: true };
    } catch (err) {
      checks.database = { ok: false, error: err instanceof Error ? err.message : String(err) };
    }

    try {
      checks.redis = { ok: await redisHealthCheck() };
    } catch (err) {
      checks.redis = { ok: false, error: err instanceof Error ? err.message : String(err) };
    }

    try {
      await getPublishChannel();
      checks.rabbitmq = { ok: true };
    } catch (err) {
      checks.rabbitmq = { ok: false, error: err instanceof Error ? err.message : String(err) };
    }

    const ok = Object.values(checks).every((c) => c.ok);
    res.status(ok ? 200 : 503).json({ status: ok ? "ready" : "degraded", checks, timestamp: new Date().toISOString() });
  },
};
