import type { ChannelName } from "../../../shared/constants/queues";

export type { ChannelName };

export type NotificationStatus = "PENDING" | "PROCESSING" | "SENT" | "FAILED" | "RETRYING" | "DEAD";

export type DomainEventType =
  | "resource.published"
  | "user.created"
  | "post.created"
  | "photo.published"
  | "video.published"
  | string;

export interface DomainEvent<T = Record<string, unknown>> {
  eventId: string;
  eventType: DomainEventType;
  occurredAt: string;
  source: string;
  version: number;
  actorId?: string;
  data: T;
}

export interface ResourcePublishedData {
  resourceId: string;
  resourceType: "image" | "file" | "video" | "post" | string;
  url?: string;
  name?: string;
  userId: string; // owner/actor
  followerIds?: string[]; // optional pre-resolved recipients
}

export interface NotificationJobMessage {
  notificationId: string;
  eventId: string;
  idempotencyKey: string;
  userId: string;
  channel: ChannelName;
  notificationType: string;
  templateKey?: string;
  payload: Record<string, unknown>;
  attempt: number;
  maxRetries: number;
  requestedAt: string;
}

export interface DeliveryResult {
  success: boolean;
  provider: string;
  providerMessageId?: string;
  response?: unknown;
  errorCode?: string;
  errorMessage?: string;
}

export interface TemplateRenderInput {
  templateKey: string;
  channel: ChannelName;
  locale?: string;
  variables: Record<string, unknown>;
}

export interface RenderedTemplate {
  subject?: string;
  body: string;
}
