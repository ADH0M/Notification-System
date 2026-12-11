# Notification System

Event-driven notification service (Node.js + Express + TypeScript) that consumes domain events from RabbitMQ, resolves recipients/preferences from Postgres (Prisma), and dispatches notifications through channel-specific queues/workers (Email, SMS, Webhook) with retries, DLQ, Redis caching, and rate limiting.

## Stack
- Node.js, Express.js, TypeScript (strict)
- RabbitMQ (`amqplib`) — event bus + job queues
- Redis (`ioredis`) — cache + distributed rate limiting
- Postgres + Prisma (same DB as `backend-system`)

## Architecture
See `docs/architecture.md`.

## Quick start

### 1) Infra (RabbitMQ + Redis + MailHog)
```bash
docker compose up -d
```

### 2) Configure env
```bash
cp .env.example .env
# set DATABASE_URL to the same Postgres DB used by backend-system
```

### 3) Install & generate Prisma client
```bash
pnpm install
pnpm prisma:generate
```

### 4) Apply DB migration (additive)
Use Prisma against the shared DB **carefully** (this repo contains notification models only):
```bash
pnpm prisma:migrate
```
Or apply the SQL manually:
```bash
psql "$DATABASE_URL" -f prisma/migrations/0001_init_notification_system/migration.sql
```

### 5) Run API + workers
```bash
pnpm dev            # API server (health + ingest endpoints)
pnpm dev:worker:1   # worker 1 (event ingest + email/sms/webhook consumers)
pnpm dev:worker:2   # worker 2
```

## Verify end-to-end

1. Start infra + API + workers.
2. Publish a test event to the HTTP ingest endpoint (API publishes to RabbitMQ):

```bash
curl -X POST http://localhost:4101/api/v1/events \
  -H 'content-type: application/json' \
  -d '{
    "eventId":"11111111-1111-4111-8111-111111111111",
    "eventType":"resource.published",
    "occurredAt":"2026-01-01T00:00:00.000Z",
    "source":"backend-system",
    "version":1,
    "actorId":"user-1",
    "data":{
      "resourceId":"res-1",
      "resourceType":"image",
      "url":"https://example.com/img.png",
      "userId":"user-1",
      "actorName":"Alice",
      "recipients":[{"id":"user-2","email":"bob@example.com","name":"Bob"}],
      "webhookUrl":"https://webhook.site/your-id"
    }
  }'
```

3. Check status:
```bash
curl http://localhost:4101/api/v1/notifications/stats
curl http://localhost:4101/api/v1/notifications/dead-letters
```

Email (MailHog): http://localhost:8025  
RabbitMQ UI: http://localhost:15672 (guest/guest)

## Backend integration
`backend-system` upload flow publishes `resource.published` to this service's `POST /api/v1/events` when `NOTIFICATION_SERVICE_URL` is set (see `backend-system/src/lib/notification-publisher.ts`). This keeps the main flow non-blocking and preserves existing WS behavior.

## Tests
```bash
pnpm test
pnpm typecheck
```

## Key env vars
See `.env.example`. Important: `DATABASE_URL`, `RABBITMQ_URL`, `REDIS_URL`, retry/rate-limit/worker settings, SMTP/SMS/webhook provider config.
