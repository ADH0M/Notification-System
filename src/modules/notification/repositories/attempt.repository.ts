import { prisma } from "../../../config/prisma";
import type { ChannelName, NotificationStatus } from "../types/notification.types";

export const attemptRepository = {
  async create(input: {
    notificationId: string;
    attemptNumber: number;
    status: NotificationStatus;
    workerId?: string;
    provider?: string;
  }) {
    return prisma.notificationAttempt.create({
      data: {
        notificationId: input.notificationId,
        attemptNumber: input.attemptNumber,
        status: input.status,
        workerId: input.workerId ?? null,
        provider: input.provider ?? null,
        startedAt: new Date(),
      },
    });
  },

  async complete(
    id: string,
    input: {
      status: NotificationStatus;
      providerMessageId?: string;
      providerResponse?: unknown;
      errorCode?: string;
      errorMessage?: string;
    },
  ) {
    const endedAt = new Date();
    const existing = await prisma.notificationAttempt.findUnique({ where: { id }, select: { startedAt: true } });
    const durationMs = existing ? Math.max(0, endedAt.getTime() - existing.startedAt.getTime()) : null;
    return prisma.notificationAttempt.update({
      where: { id },
      data: {
        status: input.status,
        providerMessageId: input.providerMessageId ?? null,
        providerResponse: (input.providerResponse as object | undefined) ?? undefined,
        errorCode: input.errorCode ?? null,
        errorMessage: input.errorMessage ?? null,
        endedAt,
        durationMs,
      },
    });
  },

  async findLatestForNotification(notificationId: string) {
    return prisma.notificationAttempt.findFirst({
      where: { notificationId },
      orderBy: { attemptNumber: "desc" },
    });
  },
};
