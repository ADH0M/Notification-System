import { randomUUID } from "node:crypto";
import { env } from "../../../config/env";
import { prisma } from "../../../config/prisma";
import { logger } from "../../../shared/logger/logger";
import { publishToChannelQueue } from "../../../config/rabbitmq";
import { eventRepository } from "../repositories/event.repository";
import { notificationRepository } from "../repositories/notification.repository";
import { preferenceRepository } from "../repositories/preference.repository";
import { recipientRepository, type Recipient } from "../repositories/recipient.repository";
import { cacheService } from "./cache.service";
import type { ChannelName, DomainEvent, ResourcePublishedData } from "../types/notification.types";

const ALL_CHANNELS: ChannelName[] = ["EMAIL", "SMS", "WEBHOOK"];

function buildIdempotencyKey(eventId: string, userId: string, channel: ChannelName, notificationType: string): string {
  return `${eventId}:${userId}:${channel}:${notificationType}`;
}

function templateKeyFor(eventType: string): string {
  return eventType.replace(/[^a-zA-Z0-9]+/g, "_").toLowerCase();
}

async function resolveRecipients(event: DomainEvent): Promise<Recipient[]> {
  const data = event.data as Partial<ResourcePublishedData> & { recipientIds?: string[]; recipients?: Recipient[] };

  if (Array.isArray(data.recipients) && data.recipients.length > 0) {
    return data.recipients.filter((r) => !!r?.id && !!r?.email);
  }

  if (Array.isArray(data.recipientIds) && data.recipientIds.length > 0) {
    const recipients: Recipient[] = [];
    for (const id of data.recipientIds) {
      const u = await recipientRepository.getUserById(id);
      if (u) recipients.push(u);
    }
    return recipients;
  }

  // Default for resource publication: notify followers of the actor/owner.
  const ownerId = data.userId ?? event.actorId;
  if (!ownerId) return [];
  return recipientRepository.getFollowersOfUser(ownerId);
}

function hasDestination(channel: ChannelName, recipient: Recipient, payload: Record<string, unknown>): boolean {
  if (channel === "EMAIL") return typeof payload["email"] === "string" && payload["email"].length > 0;
  if (channel === "SMS") return typeof payload["phone"] === "string" && payload["phone"].length > 0;
  if (channel === "WEBHOOK") return typeof payload["webhookUrl"] === "string" && payload["webhookUrl"].length > 0;
  return false;
}

async function isChannelEnabled(userId: string, eventType: string, channel: ChannelName): Promise<boolean> {
  const cacheKey = cacheService.keys.preference(userId, eventType, channel);
  return cacheService.getOrSet(cacheKey, () => preferenceRepository.isChannelEnabled(userId, eventType, channel));
}

export const notificationService = {
  async handleDomainEvent(event: DomainEvent): Promise<{ created: number; skipped: number; eventId: string }> {
    const { event: storedEvent, created } = await eventRepository.createOrGet(event);
    const log = logger.child({ eventId: event.eventId, eventType: event.eventType });

    if (!created && storedEvent.status === "DISPATCHED") {
      log.info("Duplicate event ignored (already dispatched)");
      return { created: 0, skipped: 0, eventId: storedEvent.id };
    }

    // If event was seen before but not fully dispatched (crash between create/publish),
    // republish any PENDING notifications with no attempts.
    if (!created && storedEvent.status !== "DISPATCHED") {
      const pending = await prisma.notification.findMany({
        where: { eventId: storedEvent.id, status: "PENDING" },
      });
      for (const n of pending) {
        const job = notificationRepository.toJobMessage({
          id: n.id,
          eventId: event.eventId,
          userId: n.userId,
          channel: n.channel as ChannelName,
          notificationType: n.notificationType,
          idempotencyKey: n.idempotencyKey,
          payload: (n.payload ?? {}) as Record<string, unknown>,
          templateKey: n.templateKey,
          retryCount: n.retryCount,
          maxRetries: n.maxRetries,
        });
        await publishToChannelQueue(n.channel as ChannelName, job, { messageId: n.id });
      }
      if (pending.length > 0) {
        await eventRepository.markDispatched(storedEvent.id);
        log.info("Republished pending notifications for previously undelivered event", { count: pending.length });
        return { created: 0, skipped: pending.length, eventId: storedEvent.id };
      }
    }

    const recipients = await resolveRecipients(event);
    if (recipients.length === 0) {
      log.warn("No recipients resolved for event");
      await eventRepository.markDispatched(storedEvent.id);
      return { created: 0, skipped: 0, eventId: storedEvent.id };
    }

    let createdCount = 0;
    let skipped = 0;

    for (const recipient of recipients) {
      for (const channel of ALL_CHANNELS) {
        const enabled = await isChannelEnabled(recipient.id, event.eventType, channel);
        if (!enabled) {
          skipped++;
          continue;
        }

        const payload: Record<string, unknown> = {
          ...event.data,
          recipientId: recipient.id,
          recipientName: recipient.name,
          email: recipient.email,
          // phone/webhookUrl may be supplied in event.data or user profile in real system
          phone: (event.data as Record<string, unknown>)["phone"] ?? undefined,
          webhookUrl: (event.data as Record<string, unknown>)["webhookUrl"] ?? undefined,
          actorId: event.actorId ?? (event.data as Record<string, unknown>)["userId"],
          eventType: event.eventType,
          occurredAt: event.occurredAt,
        };

        // For EMAIL we require email; for SMS/WEBHOOK require destination in payload.
        if (channel === "EMAIL" && !payload["email"]) { skipped++; continue; }
        if (channel === "SMS" && !hasDestination(channel, recipient, payload)) { skipped++; continue; }
        if (channel === "WEBHOOK" && !hasDestination(channel, recipient, payload)) { skipped++; continue; }

        const idempotencyKey = buildIdempotencyKey(event.eventId, recipient.id, channel, event.eventType);
        const existing = await notificationRepository.findByIdempotencyKey(idempotencyKey);
        if (existing) {
          skipped++;
          continue;
        }

        const notification = await notificationRepository.createNotification({
          eventId: storedEvent.id,
          userId: recipient.id,
          notificationType: event.eventType,
          channel,
          idempotencyKey,
          payload,
          templateKey: templateKeyFor(event.eventType),
          maxRetries: env.NOTIFICATION_MAX_RETRIES,
        });

        const job = notificationRepository.toJobMessage({
          id: notification.id,
          eventId: event.eventId, // external eventId for tracing
          userId: recipient.id,
          channel,
          notificationType: event.eventType,
          idempotencyKey,
          payload,
          templateKey: templateKeyFor(event.eventType),
          retryCount: 0,
          maxRetries: env.NOTIFICATION_MAX_RETRIES,
        });

        await publishToChannelQueue(channel, job, {
          messageId: notification.id,
          headers: { "x-notification-id": notification.id, "x-event-id": event.eventId },
        });

        createdCount++;
        log.info("Notification job enqueued", {
          notificationId: notification.id,
          userId: recipient.id,
          channel,
          retryCount: 0,
        });
      }
    }

    await eventRepository.markDispatched(storedEvent.id);
    log.info("Event dispatched", { created: createdCount, skipped });
    return { created: createdCount, skipped, eventId: storedEvent.id };
  },
};
