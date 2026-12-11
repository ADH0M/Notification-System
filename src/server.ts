import "dotenv/config";
import http from "node:http";
import createApp from "./app";
import { env } from "./config/env";
import { connectPrisma, disconnectPrisma } from "./config/prisma";
import { connectRedis, disconnectRedis } from "./config/redis";
import { assertTopology, closeRabbitMQ, connectRabbitMQ, getPublishChannel } from "./config/rabbitmq";
import { logger } from "./shared/logger/logger";

async function main(): Promise<void> {
  await connectPrisma();
  await connectRedis();
  await connectRabbitMQ();
  const publishCh = await getPublishChannel();
  await assertTopology(publishCh);

  const app = createApp();
  const server = http.createServer(app);

  server.listen(env.PORT, env.HOST, () => {
    logger.info(`Notification API listening on http://${env.HOST}:${env.PORT}${env.API_PREFIX}`, {
      port: env.PORT,
      host: env.HOST,
      env: env.NODE_ENV,
    });
  });

  const shutdown = async (signal: string) => {
    logger.info(`${signal} received; shutting down gracefully`);
    server.close(async () => {
      await closeRabbitMQ();
      await disconnectRedis();
      await disconnectPrisma();
      logger.info("Server shutdown complete");
      process.exit(0);
    });

    setTimeout(() => {
      logger.error("Forced shutdown after timeout");
      process.exit(1);
    }, 10_000).unref();
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  logger.error("Fatal startup error", { error: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined });
  process.exit(1);
});
