import type { ChannelName, DeliveryResult, NotificationJobMessage, RenderedTemplate } from "../types/notification.types";

export interface ChannelStrategy {
  readonly channel: ChannelName;
  readonly providerName: string;
  send(job: NotificationJobMessage, rendered: RenderedTemplate): Promise<DeliveryResult>;
}
