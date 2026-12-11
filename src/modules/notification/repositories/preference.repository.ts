import { prisma } from "../../../config/prisma";
import type { ChannelName } from "../types/notification.types";

export const preferenceRepository = {
  async getUserPreference(userId: string, eventType: string, channel: ChannelName) {
    return prisma.notificationPreference.findUnique({
      where: { userId_eventType_channel: { userId, eventType, channel } },
    });
  },

  async isChannelEnabled(userId: string, eventType: string, channel: ChannelName): Promise<boolean> {
    const pref = await this.getUserPreference(userId, eventType, channel);
    // Default: enabled when no explicit preference exists
    if (!pref) return true;
    return pref.enabled;
  },
};
