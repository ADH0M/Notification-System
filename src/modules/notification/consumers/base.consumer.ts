import type { Channel, ConsumeMessage } from "amqplib";
import { logger } from "../../../shared/logger/logger";

export type MessageHandler = (msg: ConsumeMessage, channel: Channel) => Promise<void>;

export async function startConsumer(opts: {
  channel: Channel;
  queue: string;
  workerId: string;
  handler: MessageHandler;
}): Promise<void> {
  const { channel, queue, workerId, handler } = opts;
  await channel.consume(
    queue,
    async (msg) => {
      if (!msg) return;
      try {
        await handler(msg, channel);
        channel.ack(msg);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        logger.error("Consumer handler failed; nacking to DLX", {
          workerId,
          queue,
          error: message,
        });
        // nack without requeue -> goes to DLX/DLQ as configured on queue args
        channel.nack(msg, false, false);
      }
    },
    { noAck: false },
  );
  logger.info("Consumer started", { workerId, queue });
}
