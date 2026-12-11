import { env } from "../../../config/env";
import { logger } from "../../../shared/logger/logger";
import { publishToDlq, publishToRetryQueue } from "../../../config/rabbitmq";
import { isTransientError, PermanentProviderError, RateLimitExceededError, ValidationError } from "../../../shared/errors/app-errors";
import { notificationRepository } from "../repositories/notification.repository";
import { attemptRepository } from "../repositories/attempt.repository";
import { rateLimiter } from "../rate-limiter/rate-limiter";
import { templateService } from "../templates/template.service";
import { EmailStrategy } from "../strategies/email/email.strategy";
import { SmsStrategy } from "../strategies/sms/sms.strategy";
import { WebhookStrategy } from "../strategies/webhook/webhook.strategy";
import type { ChannelStrategy } from "../strategies/channel.strategy";
import type { ChannelName, NotificationJobMessage } from "../types/notification.types";
import { computeBackoffDelayMs } from "../retry/backoff";

const strategies: Record<ChannelName, ChannelStrategy> = {
  EMAIL: new EmailStrategy(),
  SMS: new SmsStrategy(),
  WEBHOOK: new WebhookStrategy(),
};


function backoffDelayMs(attempt: number): number {
  return computeBackoffDelayMs({
    attempt,
    baseMs: env.NOTIFICATION_RETRY_BASE_DELAY_MS,
    maxMs: env.NOTIFICATION_RETRY_MAX_DELAY_MS,
    factor: env.NOTIFICATION_RETRY_BACKOFF,
  });
}

export type ProcessResult = "SENT" | "RETRIED" | "DEAD" | "SKIPPED";

export class NotificationDeliveryService {
  constructor(private readonly workerId: string) {}

  async process(job: NotificationJobMessage): Promise<ProcessResult> {
    const log = logger.child({
      notificationId: job.notificationId,
      eventId: job.eventId,
      userId: job.userId,
      channel: job.channel,
      workerId: this.workerId,
      retryCount: job.attempt,
    });

    const notification = await notificationRepository.findByIdempotencyKey(job.idempotencyKey);
    if (!notification) {
      log.warn("Notification record not found for job; skipping");
      return "SKIPPED";
    }

    if (notification.status === "SENT" || notification.status === "DEAD") {
      log.info("Notification already in terminal state; skipping duplicate delivery", { status: notification.status });
      return "SKIPPED";
    }

    // Idempotency guard: if last attempt for this attempt number already succeeded, skip.
    if (notification.status === "PROCESSING" && job.attempt < notification.retryCount) {
      log.info("Stale job attempt; skipping", { currentRetryCount: notification.retryCount });
      return "SKIPPED";
    }

    const claimed = await notificationRepository.claimForProcessing(notification.id);
    if (!claimed) {
      // Another worker claimed it; safe to skip (message will be acked by caller).
      log.info("Could not claim notification for processing; likely handled by another worker");
      return "SKIPPED";
    }

    const attemptNumber = job.attempt + 1;
    const strategy = strategies[job.channel];
    const attempt = await attemptRepository.create({
      notificationId: notification.id,
      attemptNumber,
      status: "PROCESSING",
      workerId: this.workerId,
      provider: strategy.providerName,
    });

    try {
      // Rate limit check (distributed, Redis). If exceeded, reschedule without losing message.
      const rl = await rateLimiter.check(job.channel, job.userId, strategy.providerName);
      if (!rl.allowed) {
        const delayMs = Math.max(1000, rl.retryAfterMs);
        const nextAttemptAt = new Date(Date.now() + delayMs);
        await notificationRepository.markRetrying(notification.id, job.attempt, nextAttemptAt, `Rate limited: ${rl.scope}`);
        await attemptRepository.complete(attempt.id, {
          status: "RETRYING",
          errorCode: "RATE_LIMITED",
          errorMessage: `Rate limited (${rl.scope}); rescheduled in ${delayMs}ms`,
        });
        await publishToRetryQueue(job.channel, { ...job, attempt: job.attempt }, delayMs);
        log.warn("Notification rate-limited; rescheduled", { scope: rl.scope, delayMs });
        return "RETRIED";
      }

      const rendered = await templateService.render({
        ...(job.templateKey ? { templateKey: job.templateKey } : {}),
        channel: job.channel,
        notificationType: job.notificationType,
        variables: job.payload,
      });

      const result = await strategy.send(job, rendered);

      await notificationRepository.markSent(notification.id, result.provider);
      await attemptRepository.complete(attempt.id, {
        status: "SENT",
        ...(result.providerMessageId ? { providerMessageId: result.providerMessageId } : {}),
        providerResponse: result.response,
      });

      log.info("Notification delivered", { provider: result.provider, providerMessageId: result.providerMessageId });
      return "SENT";
    } catch (err) {
      return this.handleFailure(job, notification.id, attempt.id, attemptNumber, err, log);
    }
  }

  private async handleFailure(
    job: NotificationJobMessage,
    notificationId: string,
    attemptId: string,
    attemptNumber: number,
    err: unknown,
    log: ReturnType<typeof logger.child>,
  ): Promise<ProcessResult> {
    const message = err instanceof Error ? err.message : String(err);
    // Permanent: bad payload / non-retryable provider response. Everything else is treated as transient and bounded by max retries.
    const permanent = err instanceof PermanentProviderError || err instanceof ValidationError;
    const maxRetries = job.maxRetries ?? env.NOTIFICATION_MAX_RETRIES;
    const canRetry = !permanent && attemptNumber <= maxRetries;

    if (canRetry) {
      const delayMs = backoffDelayMs(attemptNumber - 1);
      const nextAttemptAt = new Date(Date.now() + delayMs);
      await notificationRepository.markRetrying(notificationId, attemptNumber, nextAttemptAt, message);
      await attemptRepository.complete(attemptId, {
        status: "RETRYING",
        errorCode: err instanceof Error ? err.name : "ERROR",
        errorMessage: message,
      });
      await publishToRetryQueue(job.channel, { ...job, attempt: attemptNumber }, delayMs);
      log.warn("Notification failed; scheduled retry", { delayMs, nextAttemptAt: nextAttemptAt.toISOString(), error: message });
      return "RETRIED";
    }

    // Dead-letter / permanent failure
    const dead = true;
    await notificationRepository.markFailed(notificationId, attemptNumber, message, dead);
    await attemptRepository.complete(attemptId, {
      status: "DEAD",
      errorCode: err instanceof Error ? err.name : "ERROR",
      errorMessage: message,
    });
    await publishToDlq(job.channel, { ...job, failedAt: new Date().toISOString(), error: message, permanent }, message);
    log.error("Notification moved to DLQ/dead", { error: message, permanent, attemptNumber });
    return "DEAD";
  }
}
