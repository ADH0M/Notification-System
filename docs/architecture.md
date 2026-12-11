# Notification Service Architecture

## Overview
A standalone event-driven notification service. Producers (e.g. `backend-system`) emit domain events; this service ingests events, creates notification jobs, routes them to channel-specific RabbitMQ queues, and processes them with worker instances.

## Event flow
1. Producer publishes domain event (`resource.published`, etc.) to RabbitMQ exchange `notification.events` (topic) **or** calls `POST /api/v1/events` (API forwards to RabbitMQ).
2. Ingest consumer (`notification.events.ingest`) validates payload (Zod), dedupes by `externalEventId` (DB unique), resolves recipients (followers / explicit recipients), checks preferences, creates `Notification` rows (idempotent unique key), publishes channel jobs.
3. Channel consumers (`notification.email.q`, `notification.sms.q`, `notification.webhook.q`) claim notification, apply Redis rate limits, render template, call provider, persist attempt/result.
4. Failures: transient -> retry queue with exponential backoff (TTL+DLX); permanent/max-retries -> DLQ + DB status `DEAD`.

## RabbitMQ topology (durable)
Exchanges:
- `notification.events` (topic) — domain events
- `notification.channel` (direct) — channel job routing
- `notification.retry` (direct) — delayed retry routing
- `notification.dlx` (direct) — dead letters

Queues/bindings:
- `notification.events.ingest` <- `notification.events` `#` (DLX -> events DLQ)
- `notification.email.q` <- `notification.channel` `channel.email`
- `notification.sms.q` <- `notification.channel` `channel.sms`
- `notification.webhook.q` <- `notification.channel` `channel.webhook`
- Retry queues (TTL per-message, DLX back to channel exchange):
  - `notification.email.retry.q` <- `notification.retry` `retry.email` -> DLX to `channel.email`
  - `notification.sms.retry.q` / `notification.webhook.retry.q` similar
- DLQs: `notification.email.dlq`, `notification.sms.dlq`, `notification.webhook.dlq`, `notification.events.dlq`

## Workers
- `src/workers/worker-1.ts` and `src/workers/worker-2.ts` boot the same runtime with different `WORKER_ID`.
- Each worker consumes ingest + all 3 channel queues (competing consumers; safe horizontal scaling).
- Manual ACK only after DB state is persisted. Prefetch configurable (`RABBITMQ_PREFETCH_COUNT`).

## Notification lifecycle
`PENDING -> PROCESSING -> SENT`
`PENDING/PROCESSING -> RETRYING -> PROCESSING -> ...`
`... -> DEAD` (max retries exceeded or permanent error)
`PENDING/RETRYING -> PROCESSING -> SKIPPED` (duplicate/already sent)

Each attempt is recorded in `NotificationAttempt` with workerId, provider, timing, error/response.

## Retry & DLQ
- Exponential backoff: `base * factor^attempt + jitter`, capped by `NOTIFICATION_RETRY_MAX_DELAY_MS`.
- Retry uses per-message TTL in retry queue; message dead-letters back to main channel queue (no worker blocking).
- Permanent errors (validation/4xx non-429) go directly to DLQ.
- Transient errors (timeouts, 5xx, 429, network) retry until `NOTIFICATION_MAX_RETRIES`.
- `notificationId`/`idempotencyKey` preserved across retries.

## Idempotency / reliability
- Event dedupe: `NotificationEvent.externalEventId` unique.
- Job dedupe: `Notification.idempotencyKey` unique + unique `(eventId,userId,channel,notificationType)`.
- Processing claim: optimistic `updateMany` from PENDING/RETRYING -> PROCESSING.
- At-least-once delivery with idempotency guards (not falsely claimed exactly-once). Provider calls include notification id headers for provider-side dedupe when supported.
- RabbitMQ/Redis reconnect handlers; graceful shutdown closes consumers then connections.

## Rate limiting (Redis)
- Atomic Lua fixed-window counters (`INCR` + `PEXPIRE`).
- Scopes: global, per-channel, per-user-per-channel, per-provider.
- On limit: notification is rescheduled to retry queue with delay (ack original) — no message loss, no busy loop.
- Redis error => fail-open with warning (availability over strictness).

## Caching (Redis)
- Cache-aside for preferences/templates/config (`notif:*` keys, TTL configurable).
- Redis unavailable => DB fallback.
- Invalidation: TTL-based; explicit delete on config updates (admin path).

## DB schema
Prisma models: `NotificationEvent`, `Notification`, `NotificationAttempt`, `NotificationTemplate`, `NotificationPreference`, `NotificationConfiguration`, `NotificationProviderConfiguration`.
Migration: `prisma/migrations/0001_init_notification_system/migration.sql` (additive).

## Event payload (example)
```json
{
  "eventId": "uuid",
  "eventType": "resource.published",
  "occurredAt": "2026-01-01T00:00:00.000Z",
  "source": "backend-system",
  "version": 1,
  "actorId": "user-id",
  "data": {
    "resourceId": "res-id",
    "resourceType": "image",
    "url": "https://...",
    "userId": "user-id",
    "actorName": "Alice",
    "recipients": [{"id":"u2","email":"b@example.com","name":"Bob"}],
    "webhookUrl": "https://..."
  }
}
```

## Adding a new channel
1. Add enum value in Prisma schema + migration.
2. Add queue/routing constants in `src/shared/constants/queues.ts`.
3. Add queue binding in `src/config/rabbitmq.ts` topology.
4. Implement `ChannelStrategy` in `src/modules/notification/strategies/<channel>/`.
5. Register strategy in `NotificationDeliveryService`.
6. Add env vars/rate limits.
7. Add tests.
