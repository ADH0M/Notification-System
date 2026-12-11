import amqp, { type Channel, type ChannelModel, type ConfirmChannel, type ConsumeMessage, type Options } from "amqplib";
import { env } from "./env";
import { logger } from "../shared/logger/logger";
import {
  CHANNEL_TO_DLQ,
  CHANNEL_TO_DLQ_ROUTING_KEY,
  CHANNEL_TO_QUEUE,
  CHANNEL_TO_RETRY_QUEUE,
  CHANNEL_TO_RETRY_ROUTING_KEY,
  CHANNEL_TO_ROUTING_KEY,
  EXCHANGES,
  QUEUES,
  ROUTING_KEYS,
  type ChannelName,
} from "../shared/constants/queues";

let connection: ChannelModel | null = null;
let publishChannel: ConfirmChannel | null = null;

export type RabbitConsumer = {
  channel: Channel;
  queue: string;
};

const CHANNELS: ChannelName[] = ["EMAIL", "SMS", "WEBHOOK"];

export async function connectRabbitMQ(): Promise<ChannelModel> {
  if (connection) return connection;
  connection = await amqp.connect(env.RABBITMQ_URL);
  connection.on("error", (err: Error) => {
    logger.error("RabbitMQ connection error", { error: err.message });
  });
  connection.on("close", () => {
    logger.warn("RabbitMQ connection closed");
    connection = null;
    publishChannel = null;
  });
  logger.info("RabbitMQ connected");
  return connection;
}

export async function getPublishChannel(): Promise<ConfirmChannel> {
  if (publishChannel) return publishChannel;
  const conn = await connectRabbitMQ();
  publishChannel = await conn.createConfirmChannel();
  publishChannel.on("error", (err: Error) => {
    logger.error("RabbitMQ publish channel error", { error: err.message });
  });
  publishChannel.on("close", () => {
    logger.warn("RabbitMQ publish channel closed");
    publishChannel = null;
  });
  return publishChannel;
}

export async function createConsumerChannel(): Promise<Channel> {
  const conn = await connectRabbitMQ();
  const ch = await conn.createChannel();
  await ch.prefetch(env.RABBITMQ_PREFETCH_COUNT);
  ch.on("error", (err: Error) => {
    logger.error("RabbitMQ consumer channel error", { error: err.message });
  });
  ch.on("close", () => {
    logger.warn("RabbitMQ consumer channel closed");
  });
  return ch;
}

export async function assertTopology(ch: Channel): Promise<void> {
  // Exchanges
  await ch.assertExchange(EXCHANGES.EVENTS, "topic", { durable: true });
  await ch.assertExchange(EXCHANGES.CHANNEL, "direct", { durable: true });
  await ch.assertExchange(EXCHANGES.RETRY, "direct", { durable: true });
  await ch.assertExchange(EXCHANGES.DLX, "direct", { durable: true });

  // Event ingest queue + DLQ
  await ch.assertQueue(QUEUES.EVENTS_DLQ, { durable: true });
  await ch.bindQueue(QUEUES.EVENTS_DLQ, EXCHANGES.DLX, ROUTING_KEYS.EVENTS_DLQ);

  await ch.assertQueue(QUEUES.EVENTS_INGEST, {
    durable: true,
    arguments: {
      "x-dead-letter-exchange": EXCHANGES.DLX,
      "x-dead-letter-routing-key": ROUTING_KEYS.EVENTS_DLQ,
    },
  });
  await ch.bindQueue(QUEUES.EVENTS_INGEST, EXCHANGES.EVENTS, ROUTING_KEYS.EVENT_WILDCARD);

  // Per-channel queues
  for (const channel of CHANNELS) {
    const queue = CHANNEL_TO_QUEUE[channel];
    const routingKey = CHANNEL_TO_ROUTING_KEY[channel];
    const retryQueue = CHANNEL_TO_RETRY_QUEUE[channel];
    const retryRoutingKey = CHANNEL_TO_RETRY_ROUTING_KEY[channel];
    const dlq = CHANNEL_TO_DLQ[channel];
    const dlqRoutingKey = CHANNEL_TO_DLQ_ROUTING_KEY[channel];

    // DLQ
    await ch.assertQueue(dlq, { durable: true });
    await ch.bindQueue(dlq, EXCHANGES.DLX, dlqRoutingKey);

    // Main channel queue (failed permanent / max retries go to DLX via publish; nacked bad msgs also DLX)
    await ch.assertQueue(queue, {
      durable: true,
      arguments: {
        "x-dead-letter-exchange": EXCHANGES.DLX,
        "x-dead-letter-routing-key": dlqRoutingKey,
      },
    });
    await ch.bindQueue(queue, EXCHANGES.CHANNEL, routingKey);

    // Retry queue: messages sit here for TTL then dead-letter back to main channel queue
    await ch.assertQueue(retryQueue, {
      durable: true,
      arguments: {
        "x-dead-letter-exchange": EXCHANGES.CHANNEL,
        "x-dead-letter-routing-key": routingKey,
      },
    });
    await ch.bindQueue(retryQueue, EXCHANGES.RETRY, retryRoutingKey);
  }
}

export async function publishMessage(
  exchange: string,
  routingKey: string,
  message: unknown,
  options: Options.Publish & { delayMs?: number } = {},
): Promise<void> {
  const ch = await getPublishChannel();
  const payload = Buffer.from(JSON.stringify(message));
  const { delayMs, ...publishOptions } = options;
  const opts: Options.Publish = {
    persistent: true,
    contentType: "application/json",
    timestamp: Date.now(),
    ...publishOptions,
  };
  if (delayMs && delayMs > 0) {
    opts.expiration = String(delayMs);
  }

  await new Promise<void>((resolve, reject) => {
    ch.publish(exchange, routingKey, payload, opts, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

export async function publishToChannelQueue(
  channel: ChannelName,
  message: unknown,
  options: Options.Publish = {},
): Promise<void> {
  await publishMessage(EXCHANGES.CHANNEL, CHANNEL_TO_ROUTING_KEY[channel], message, options);
}

export async function publishToRetryQueue(
  channel: ChannelName,
  message: unknown,
  delayMs: number,
): Promise<void> {
  await publishMessage(EXCHANGES.RETRY, CHANNEL_TO_RETRY_ROUTING_KEY[channel], message, {
    delayMs,
  });
}

export async function publishToDlq(
  channel: ChannelName,
  message: unknown,
  reason: string,
): Promise<void> {
  await publishMessage(EXCHANGES.DLX, CHANNEL_TO_DLQ_ROUTING_KEY[channel], message, {
    headers: { "x-dlq-reason": reason, "x-dlq-at": new Date().toISOString() },
  });
}

export async function publishEvent(event: unknown, routingKey: string): Promise<void> {
  await publishMessage(EXCHANGES.EVENTS, routingKey, event);
}

export async function closeRabbitMQ(): Promise<void> {
  try {
    if (publishChannel) await publishChannel.close();
  } catch { /* ignore */ }
  try {
    if (connection) await connection.close();
  } catch { /* ignore */ }
  publishChannel = null;
  connection = null;
}

export async function rabbitHealthCheck(): Promise<boolean> {
  try {
    const conn = await connectRabbitMQ();
    return !!conn && !!publishChannel;
  } catch {
    return false;
  }
}

export function parseMessage<T>(msg: ConsumeMessage): T {
  return JSON.parse(msg.content.toString("utf-8")) as T;
}
