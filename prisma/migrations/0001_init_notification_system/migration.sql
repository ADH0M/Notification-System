-- Additive migration for notification-system.
-- Safe to apply to the existing Postgres DB used by backend-system.
-- Does NOT modify existing User/Resources tables.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

DO $$ BEGIN
  CREATE TYPE "NotificationChannel" AS ENUM ('EMAIL', 'SMS', 'WEBHOOK');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "NotificationStatus" AS ENUM ('PENDING', 'PROCESSING', 'SENT', 'FAILED', 'RETRYING', 'DEAD');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "NotificationEventStatus" AS ENUM ('RECEIVED', 'DISPATCHED', 'FAILED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "NotificationEvent" (
  "id" TEXT NOT NULL,
  "externalEventId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "status" "NotificationEventStatus" NOT NULL DEFAULT 'RECEIVED',
  "error" TEXT,
  "occurredAt" TIMESTAMP(3) NOT NULL,
  "dispatchedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NotificationEvent_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "Notification" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "notificationType" TEXT NOT NULL,
  "channel" "NotificationChannel" NOT NULL,
  "status" "NotificationStatus" NOT NULL DEFAULT 'PENDING',
  "idempotencyKey" TEXT NOT NULL,
  "payload" JSONB NOT NULL,
  "templateKey" TEXT,
  "provider" TEXT,
  "retryCount" INTEGER NOT NULL DEFAULT 0,
  "maxRetries" INTEGER NOT NULL DEFAULT 5,
  "nextAttemptAt" TIMESTAMP(3),
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3),
  "failedAt" TIMESTAMP(3),
  CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NotificationAttempt" (
  "id" TEXT NOT NULL,
  "notificationId" TEXT NOT NULL,
  "attemptNumber" INTEGER NOT NULL,
  "status" "NotificationStatus" NOT NULL,
  "workerId" TEXT,
  "provider" TEXT,
  "providerMessageId" TEXT,
  "providerResponse" JSONB,
  "errorCode" TEXT,
  "errorMessage" TEXT,
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3),
  "durationMs" INTEGER,
  CONSTRAINT "NotificationAttempt_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NotificationTemplate" (
  "id" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "channel" "NotificationChannel" NOT NULL,
  "locale" TEXT NOT NULL DEFAULT 'en',
  "subject" TEXT,
  "body" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NotificationTemplate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NotificationPreference" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "channel" "NotificationChannel" NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NotificationPreference_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NotificationConfiguration" (
  "id" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "channel" "NotificationChannel",
  "eventType" TEXT,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "config" JSONB NOT NULL,
  "description" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NotificationConfiguration_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "NotificationProviderConfiguration" (
  "id" TEXT NOT NULL,
  "channel" "NotificationChannel" NOT NULL,
  "provider" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "config" JSONB NOT NULL,
  "rateLimit" INTEGER,
  "rateWindowSec" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NotificationProviderConfiguration_pkey" PRIMARY KEY ("id")
);

-- Uniques / indexes
CREATE UNIQUE INDEX IF NOT EXISTS "NotificationEvent_externalEventId_key" ON "NotificationEvent"("externalEventId");
CREATE INDEX IF NOT EXISTS "NotificationEvent_eventType_idx" ON "NotificationEvent"("eventType");
CREATE INDEX IF NOT EXISTS "NotificationEvent_status_createdAt_idx" ON "NotificationEvent"("status", "createdAt");

CREATE UNIQUE INDEX IF NOT EXISTS "Notification_idempotencyKey_key" ON "Notification"("idempotencyKey");
CREATE UNIQUE INDEX IF NOT EXISTS "uniq_notification_job" ON "Notification"("eventId", "userId", "channel", "notificationType");
CREATE INDEX IF NOT EXISTS "Notification_status_nextAttemptAt_idx" ON "Notification"("status", "nextAttemptAt");
CREATE INDEX IF NOT EXISTS "Notification_userId_createdAt_idx" ON "Notification"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "Notification_eventId_channel_idx" ON "Notification"("eventId", "channel");
CREATE INDEX IF NOT EXISTS "Notification_channel_status_idx" ON "Notification"("channel", "status");

CREATE INDEX IF NOT EXISTS "NotificationAttempt_notificationId_attemptNumber_idx" ON "NotificationAttempt"("notificationId", "attemptNumber");
CREATE INDEX IF NOT EXISTS "NotificationAttempt_startedAt_idx" ON "NotificationAttempt"("startedAt");

CREATE UNIQUE INDEX IF NOT EXISTS "NotificationTemplate_key_channel_locale_version_key" ON "NotificationTemplate"("key", "channel", "locale", "version");
CREATE INDEX IF NOT EXISTS "NotificationTemplate_key_channel_enabled_idx" ON "NotificationTemplate"("key", "channel", "enabled");

CREATE UNIQUE INDEX IF NOT EXISTS "NotificationPreference_userId_eventType_channel_key" ON "NotificationPreference"("userId", "eventType", "channel");
CREATE INDEX IF NOT EXISTS "NotificationPreference_userId_idx" ON "NotificationPreference"("userId");

CREATE UNIQUE INDEX IF NOT EXISTS "NotificationConfiguration_key_key" ON "NotificationConfiguration"("key");
CREATE INDEX IF NOT EXISTS "NotificationConfiguration_channel_enabled_idx" ON "NotificationConfiguration"("channel", "enabled");

CREATE UNIQUE INDEX IF NOT EXISTS "NotificationProviderConfiguration_channel_provider_key" ON "NotificationProviderConfiguration"("channel", "provider");
CREATE INDEX IF NOT EXISTS "NotificationProviderConfiguration_channel_enabled_idx" ON "NotificationProviderConfiguration"("channel", "enabled");

-- FKs
DO $$ BEGIN
  ALTER TABLE "Notification" ADD CONSTRAINT "Notification_eventId_fkey"
    FOREIGN KEY ("eventId") REFERENCES "NotificationEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "NotificationAttempt" ADD CONSTRAINT "NotificationAttempt_notificationId_fkey"
    FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Optional FK to existing User table (same DB). Comment out if User table name differs.
-- DO $$ BEGIN
--   ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey"
--     FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- EXCEPTION WHEN duplicate_object THEN NULL; END $$;
