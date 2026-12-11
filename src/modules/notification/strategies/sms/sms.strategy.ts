import { env } from "../../../../config/env";
import { logger } from "../../../../shared/logger/logger";
import { PermanentProviderError, TransientProviderError } from "../../../../shared/errors/app-errors";
import type { ChannelStrategy } from "../channel.strategy";
import type { DeliveryResult, NotificationJobMessage, RenderedTemplate } from "../../types/notification.types";

export class SmsStrategy implements ChannelStrategy {
  readonly channel = "SMS" as const;
  readonly providerName = "http-sms";

  async send(job: NotificationJobMessage, rendered: RenderedTemplate): Promise<DeliveryResult> {
    const to = typeof job.payload["phone"] === "string" ? (job.payload["phone"] as string) : undefined;
    if (!to) {
      throw new PermanentProviderError("SMS payload missing 'phone'", this.providerName, { notificationId: job.notificationId });
    }

    if (!env.SMS_PROVIDER_URL) {
      // Safe dev fallback: log and treat as sent (configurable behavior). Keeps local dev working.
      logger.warn("SMS_PROVIDER_URL not configured; simulating SMS send", {
        notificationId: job.notificationId,
        eventId: job.eventId,
        userId: job.userId,
        channel: job.channel,
        to,
      });
      return { success: true, provider: `${this.providerName}:simulated`, response: { to, simulated: true } };
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), env.WEBHOOK_TIMEOUT_MS);
    try {
      const res = await fetch(env.SMS_PROVIDER_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(env.SMS_PROVIDER_API_KEY ? { authorization: `Bearer ${env.SMS_PROVIDER_API_KEY}` } : {}),
          "x-notification-id": job.notificationId,
          "x-idempotency-key": job.idempotencyKey,
        },
        body: JSON.stringify({
          to,
          from: env.SMS_PROVIDER_SENDER,
          message: rendered.body,
          notificationId: job.notificationId,
          eventId: job.eventId,
        }),
        signal: controller.signal,
      });

      const text = await res.text();
      let body: unknown = text;
      try { body = JSON.parse(text); } catch { /* keep text */ }

      if (res.status >= 500 || res.status === 429) {
        throw new TransientProviderError(`SMS provider error ${res.status}`, this.providerName, { status: res.status, body });
      }
      if (!res.ok) {
        throw new PermanentProviderError(`SMS provider rejected ${res.status}`, this.providerName, { status: res.status, body });
      }

      logger.info("SMS sent", { notificationId: job.notificationId, eventId: job.eventId, userId: job.userId, channel: job.channel });
      return { success: true, provider: this.providerName, response: body };
    } catch (err) {
      if (err instanceof TransientProviderError || err instanceof PermanentProviderError) throw err;
      const message = err instanceof Error ? err.message : String(err);
      if (err instanceof Error && err.name === "AbortError") {
        throw new TransientProviderError(`SMS provider timeout: ${message}`, this.providerName, undefined, err);
      }
      throw new TransientProviderError(`SMS provider request failed: ${message}`, this.providerName, undefined, err);
    } finally {
      clearTimeout(timeout);
    }
  }
}
