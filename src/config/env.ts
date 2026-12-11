import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4101),
  HOST: z.string().default("0.0.0.0"),
  API_PREFIX: z.string().startsWith("/").default("/api/v1"),

  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),

  RABBITMQ_URL: z.string().min(1, "RABBITMQ_URL is required"),
  RABBITMQ_EXCHANGE_EVENTS: z.string().default("notification.events"),
  RABBITMQ_PREFETCH_COUNT: z.coerce.number().int().min(1).max(500).default(10),

  REDIS_URL: z.string().min(1, "REDIS_URL is required"),

  NOTIFICATION_MAX_RETRIES: z.coerce.number().int().min(0).max(100).default(5),
  NOTIFICATION_RETRY_BASE_DELAY_MS: z.coerce.number().int().min(100).default(5000),
  NOTIFICATION_RETRY_MAX_DELAY_MS: z.coerce.number().int().min(1000).default(300000),
  NOTIFICATION_RETRY_BACKOFF: z.coerce.number().min(1).default(2),
  NOTIFICATION_WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(500).default(10),

  NOTIFICATION_RATE_WINDOW_SEC: z.coerce.number().int().min(1).default(60),
  NOTIFICATION_RATE_LIMIT_GLOBAL: z.coerce.number().int().min(1).default(1000),
  NOTIFICATION_RATE_LIMIT_PER_USER_EMAIL: z.coerce.number().int().min(1).default(20),
  NOTIFICATION_RATE_LIMIT_PER_USER_SMS: z.coerce.number().int().min(1).default(10),
  NOTIFICATION_RATE_LIMIT_PER_USER_WEBHOOK: z.coerce.number().int().min(1).default(60),
  NOTIFICATION_RATE_LIMIT_EMAIL: z.coerce.number().int().min(1).default(200),
  NOTIFICATION_RATE_LIMIT_SMS: z.coerce.number().int().min(1).default(100),
  NOTIFICATION_RATE_LIMIT_WEBHOOK: z.coerce.number().int().min(1).default(500),

  NOTIFICATION_CACHE_TTL_SEC: z.coerce.number().int().min(1).default(300),

  SMTP_HOST: z.string().default("localhost"),
  SMTP_PORT: z.coerce.number().int().default(1025),
  SMTP_SECURE: z
    .string()
    .default("false")
    .transform((v) => v === "true" || v === "1"),
  SMTP_USER: z.string().default(""),
  SMTP_PASS: z.string().default(""),
  SMTP_FROM: z.string().default("no-reply@example.com"),

  SMS_PROVIDER_URL: z.string().default(""),
  SMS_PROVIDER_API_KEY: z.string().default(""),
  SMS_PROVIDER_SENDER: z.string().default("APP"),

  WEBHOOK_TIMEOUT_MS: z.coerce.number().int().min(100).default(5000),
  WEBHOOK_SIGNING_SECRET: z.string().default(""),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment configuration:");
  for (const err of parsed.error.issues) {
    console.error(` - ${err.path.join(".")}: ${err.message}`);
  }
  process.exit(1);
}

export const env = parsed.data;
export type Env = typeof env;
