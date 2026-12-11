import { connectPrisma, disconnectPrisma } from "../../../config/prisma";
import { connectRedis, disconnectRedis } from "../../../config/redis";
import { assertTopology, closeRabbitMQ, connectRabbitMQ, createConsumerChannel, getPublishChannel } from "../../../config/rabbitmq";
import { logger } from "../../../shared/logger/logger";
import { startEventConsumer } from "../consumers/event.consumer";
import { startChannelConsumer } from "../consumers/notification.consumer";
import type { ChannelName } from "../../../shared/constants/queues";

const CHANNELS: ChannelName[] = ["EMAIL", "SMS", "WEBHOOK"];

export async function startWorker(workerId: string): Promise<() => Promise<void>> {
  logger.info("Worker starting", { workerId });

  await connectPrisma();
  logger.info("Prisma connected", { workerId });

  await connectRedis();
  logger.info("Redis connected", { workerId });

  await connectRabbitMQ();
  const publishCh = await getPublishChannel();
  await assertTopology(publishCh);
  logger.info("RabbitMQ topology asserted", { workerId });

  // One consumer channel per concern to keep prefetch/acks isolated.
  const eventChannel = await createConsumerChannel();
  await startEventConsumer(eventChannel, workerId);

  const channelConsumers = [] as Array<{ name: ChannelName; close: () => Promise<void> }>;
  for (const name of CHANNELS) {
    const ch = await createConsumerChannel();
    await startChannelConsumer(ch, name, workerId);
    channelConsumers.push({
      name,
      close: async () => {
        try { await ch.close(); } catch { /* ignore */ }
      },
    });
  }

  logger.info("Worker started", { workerId, channels: CHANNELS });

  let shuttingDown = false;
  return async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info("Worker shutting down", { workerId });
    try { await eventChannel.close(); } catch { /* ignore */ }
    for (const c of channelConsumers) await c.close();
    await closeRabbitMQ();
    await disconnectRedis();
    await disconnectPrisma();
    logger.info("Worker stopped", { workerId });
  };
}
