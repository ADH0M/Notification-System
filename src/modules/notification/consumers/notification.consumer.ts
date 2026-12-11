import type { Channel, ConsumeMessage } from "amqplib";
import { parseMessage } from "../../../config/rabbitmq";
import { validateNotificationJob } from "../validators/event.validator";
import { NotificationDeliveryService } from "../services/notification-delivery.service";
import { startConsumer } from "./base.consumer";
import { CHANNEL_TO_QUEUE, type ChannelName } from "../../../shared/constants/queues";
import { logger } from "../../../shared/logger/logger";

export async function startChannelConsumer(
  channel: Channel,
  channelName: ChannelName,
  workerId: string,
): Promise<void> {
  const deliveryService = new NotificationDeliveryService(workerId);
  const queue = CHANNEL_TO_QUEUE[channelName];

  await startConsumer({
    channel,
    queue,
    workerId,
    handler: async (msg: ConsumeMessage) => {
      const raw = parseMessage<unknown>(msg);
      const job = validateNotificationJob(raw);
      const log = logger.child({
        notificationId: job.notificationId,
        eventId: job.eventId,
        userId: job.userId,
        channel: job.channel,
        workerId,
        retryCount: job.attempt,
      });
      log.info("Notification job received");
      const result = await deliveryService.process(job);
      log.info("Notification job handled", { result });
    },
  });
}
