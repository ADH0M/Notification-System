import { prisma } from "../../../config/prisma";
import type { ChannelName } from "../types/notification.types";

export const templateRepository = {
  async findActiveTemplate(key: string, channel: ChannelName, locale = "en") {
    return prisma.notificationTemplate.findFirst({
      where: { key, channel, locale, enabled: true },
      orderBy: { version: "desc" },
    });
  },
};
