export const QUEUES = {
  EVENTS_INGEST: "notification.events.ingest",
  EVENTS_DLQ: "notification.events.dlq",

  EMAIL: "notification.email.q",
  SMS: "notification.sms.q",
  WEBHOOK: "notification.webhook.q",

  EMAIL_RETRY: "notification.email.retry.q",
  SMS_RETRY: "notification.sms.retry.q",
  WEBHOOK_RETRY: "notification.webhook.retry.q",

  EMAIL_DLQ: "notification.email.dlq",
  SMS_DLQ: "notification.sms.dlq",
  WEBHOOK_DLQ: "notification.webhook.dlq",
} as const;

export const EXCHANGES = {
  EVENTS: "notification.events",
  CHANNEL: "notification.channel",
  RETRY: "notification.retry",
  DLX: "notification.dlx",
} as const;

export const ROUTING_KEYS = {
  // event ingestion
  RESOURCE_PUBLISHED: "resource.published",
  USER_CREATED: "user.created",
  EVENT_WILDCARD: "#",

  // channels
  EMAIL: "channel.email",
  SMS: "channel.sms",
  WEBHOOK: "channel.webhook",

  // retry
  EMAIL_RETRY: "retry.email",
  SMS_RETRY: "retry.sms",
  WEBHOOK_RETRY: "retry.webhook",

  // dlq
  EMAIL_DLQ: "dlq.email",
  SMS_DLQ: "dlq.sms",
  WEBHOOK_DLQ: "dlq.webhook",
  EVENTS_DLQ: "dlq.events",
} as const;

export type ChannelName = "EMAIL" | "SMS" | "WEBHOOK";

export const CHANNEL_TO_QUEUE: Record<ChannelName, string> = {
  EMAIL: QUEUES.EMAIL,
  SMS: QUEUES.SMS,
  WEBHOOK: QUEUES.WEBHOOK,
};

export const CHANNEL_TO_ROUTING_KEY: Record<ChannelName, string> = {
  EMAIL: ROUTING_KEYS.EMAIL,
  SMS: ROUTING_KEYS.SMS,
  WEBHOOK: ROUTING_KEYS.WEBHOOK,
};

export const CHANNEL_TO_RETRY_QUEUE: Record<ChannelName, string> = {
  EMAIL: QUEUES.EMAIL_RETRY,
  SMS: QUEUES.SMS_RETRY,
  WEBHOOK: QUEUES.WEBHOOK_RETRY,
};

export const CHANNEL_TO_RETRY_ROUTING_KEY: Record<ChannelName, string> = {
  EMAIL: ROUTING_KEYS.EMAIL_RETRY,
  SMS: ROUTING_KEYS.SMS_RETRY,
  WEBHOOK: ROUTING_KEYS.WEBHOOK_RETRY,
};

export const CHANNEL_TO_DLQ: Record<ChannelName, string> = {
  EMAIL: QUEUES.EMAIL_DLQ,
  SMS: QUEUES.SMS_DLQ,
  WEBHOOK: QUEUES.WEBHOOK_DLQ,
};

export const CHANNEL_TO_DLQ_ROUTING_KEY: Record<ChannelName, string> = {
  EMAIL: ROUTING_KEYS.EMAIL_DLQ,
  SMS: ROUTING_KEYS.SMS_DLQ,
  WEBHOOK: ROUTING_KEYS.WEBHOOK_DLQ,
};
