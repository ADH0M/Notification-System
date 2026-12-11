import { prisma } from "../../../config/prisma";
import type { DomainEvent } from "../types/notification.types";

export const eventRepository = {
  async createOrGet(event: DomainEvent) {
    const existing = await prisma.notificationEvent.findUnique({
      where: { externalEventId: event.eventId },
    });
    if (existing) return { event: existing, created: false as const };

    const created = await prisma.notificationEvent.create({
      data: {
        externalEventId: event.eventId,
        eventType: event.eventType,
        source: event.source,
        payload: event.data as object,
        occurredAt: new Date(event.occurredAt),
        status: "RECEIVED",
      },
    });
    return { event: created, created: true as const };
  },

  async markDispatched(id: string) {
    return prisma.notificationEvent.update({
      where: { id },
      data: { status: "DISPATCHED", dispatchedAt: new Date() },
    });
  },

  async markFailed(id: string, error: string) {
    return prisma.notificationEvent.update({
      where: { id },
      data: { status: "FAILED", error },
    });
  },

  async findByExternalId(externalEventId: string) {
    return prisma.notificationEvent.findUnique({ where: { externalEventId } });
  },
};
