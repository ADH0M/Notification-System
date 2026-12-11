import type { Channel, ConsumeMessage } from "amqplib";
import { logger } from "../../../shared/logger/logger";
import { parseMessage } from "../../../config/rabbitmq";
import { validateDomainEvent } from "../validators/event.validator";
import { notificationService } from "../services/notification.service";
import { startConsumer } from "./base.consumer";
import { QUEUES } from "../../../shared/constants/queues";

export async function startEventConsumer(channel: Channel, workerId: string): Promise<void> {
  await startConsumer({
    channel,
    queue: QUEUES.EVENTS_INGEST,
    workerId,
    handler: async (msg: ConsumeMessage) => {
      const raw = parseMessage<unknown>(msg);
      const event = validateDomainEvent(raw);
      const log = logger.child({ eventId: event.eventId, workerId, channel: "INGEST" });
      log.info("Domain event received", { eventType: event.eventType, source: event.source });
      await notificationService.handleDomainEvent(event);
      log.info("Domain event processed");
    },
  });
}
