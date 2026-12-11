import { prisma } from "../../../config/prisma";
import type { ChannelName, NotificationJobMessage, NotificationStatus } from "../types/notification.types";

export const notificationRepository = {
  async createNotification(input: {
    eventId: string;
    userId: string;
    notificationType: string;
    channel: ChannelName;
    idempotencyKey: string;
    payload: Record<string, unknown>;
    templateKey?: string;
    maxRetries: number;
  }) {
    return prisma.notification.create({
      data: {
        eventId: input.eventId,
        userId: input.userId,
        notificationType: input.notificationType,
        channel: input.channel,
        idempotencyKey: input.idempotencyKey,
        payload: input.payload as object,
        templateKey: input.templateKey ?? null,
        maxRetries: input.maxRetries,
        status: "PENDING",
      },
    });
  },

  async findByIdempotencyKey(idempotencyKey: string) {
    return prisma.notification.findUnique({ where: { idempotencyKey } });
  },

  async findById(id: string) {
    return prisma.notification.findUnique({
      where: { id },
      include: { attempts: { orderBy: { attemptNumber: "asc" } }, event: true },
    });
  },

  async claimForProcessing(notificationId: string): Promise<boolean> {
    const result = await prisma.notification.updateMany({
      where: {
        id: notificationId,
        status: { in: ["PENDING", "RETRYING"] },
      },
      data: { status: "PROCESSING" },
    });
    return result.count === 1;
  },

  async markSent(notificationId: string, provider?: string) {
    return prisma.notification.update({
      where: { id: notificationId },
      data: {
        status: "SENT",
        provider: provider ?? null,
        processedAt: new Date(),
        lastError: null,
        nextAttemptAt: null,
      },
    });
  },

  async markRetrying(notificationId: string, retryCount: number, nextAttemptAt: Date, lastError: string) {
    return prisma.notification.update({
      where: { id: notificationId },
      data: {
        status: "RETRYING",
        retryCount,
        nextAttemptAt,
        lastError,
      },
    });
  },

  async markFailed(notificationId: string, retryCount: number, lastError: string, dead: boolean) {
    return prisma.notification.update({
      where: { id: notificationId },
      data: {
        status: dead ? "DEAD" : "FAILED",
        retryCount,
        lastError,
        failedAt: new Date(),
        nextAttemptAt: null,
      },
    });
  },

  async listDeadLetters(limit = 50) {
    return prisma.notification.findMany({
      where: { status: "DEAD" },
      orderBy: { failedAt: "desc" },
      take: limit,
      include: { attempts: { orderBy: { attemptNumber: "desc" }, take: 1 } },
    });
  },

  async getStats() {
    const grouped = await prisma.notification.groupBy({
      by: ["status"],
      _count: { _all: true },
    });
    const counts: Record<string, number> = {};
    for (const row of grouped) {
      counts[row.status] = row._count._all;
    }
    return counts;
  },

  toJobMessage(notification: {
    id: string;
    eventId: string;
    userId: string;
    channel: ChannelName;
    notificationType: string;
    idempotencyKey: string;
    payload: unknown;
    templateKey: string | null;
    retryCount: number;
    maxRetries: number;
  }): NotificationJobMessage {
    return {
      notificationId: notification.id,
      eventId: notification.eventId,
      idempotencyKey: notification.idempotencyKey,
      userId: notification.userId,
      channel: notification.channel as ChannelName,
      notificationType: notification.notificationType,
      ...(notification.templateKey ? { templateKey: notification.templateKey } : {}),
      payload: (notification.payload ?? {}) as Record<string, unknown>,
      attempt: notification.retryCount,
      maxRetries: notification.maxRetries,
      requestedAt: new Date().toISOString(),
    };
  },
};
