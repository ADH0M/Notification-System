import { z } from "zod";
import { ValidationError } from "../../../shared/errors/app-errors";
import type { DomainEvent, NotificationJobMessage } from "../types/notification.types";

const domainEventSchema = z.object({
  eventId: z.string().uuid(),
  eventType: z.string().min(1),
  occurredAt: z.string().datetime(),
  source: z.string().min(1),
  version: z.number().int().positive().default(1),
  actorId: z.string().optional(),
  data: z.record(z.string(), z.unknown()),
});

const notificationJobSchema = z.object({
  notificationId: z.string().uuid(),
  eventId: z.string().uuid(),
  idempotencyKey: z.string().min(1),
  userId: z.string().min(1),
  channel: z.enum(["EMAIL", "SMS", "WEBHOOK"]),
  notificationType: z.string().min(1),
  templateKey: z.string().optional(),
  payload: z.record(z.string(), z.unknown()),
  attempt: z.number().int().min(0),
  maxRetries: z.number().int().min(0),
  requestedAt: z.string().datetime(),
});

export function validateDomainEvent(input: unknown): DomainEvent {
  const result = domainEventSchema.safeParse(input);
  if (!result.success) {
    throw new ValidationError("Invalid domain event payload", result.error.issues);
  }
  return result.data as DomainEvent;
}

export function validateNotificationJob(input: unknown): NotificationJobMessage {
  const result = notificationJobSchema.safeParse(input);
  if (!result.success) {
    throw new ValidationError("Invalid notification job payload", result.error.issues);
  }
  return result.data as NotificationJobMessage;
}
