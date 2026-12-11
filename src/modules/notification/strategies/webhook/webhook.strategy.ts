import crypto from "node:crypto";
import { env } from "../../../../config/env";
import { logger } from "../../../../shared/logger/logger";
import { PermanentProviderError, TransientProviderError } from "../../../../shared/errors/app-errors";
import type { ChannelStrategy } from "../channel.strategy";
import type { DeliveryResult, NotificationJobMessage, RenderedTemplate } from "../../types/notification.types";

function sign(payload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

export class WebhookStrategy implements ChannelStrategy {
  readonly channel = "WEBHOOK" as const;
  readonly providerName = "http-webhook";

  async send(job: NotificationJobMessage, rendered: RenderedTemplate): Promise<DeliveryResult> {
    const url = typeof job.payload["webhookUrl"] === "string" ? (job.payload["webhookUrl"] as string) : undefined;
    if (!url) {
      throw new PermanentProviderError("Webhook payload missing 'webhookUrl'", this.providerName, { notificationId: job.notificationId });
    }

    const bodyObj = {
      notificationId: job.notificationId,
      eventId: job.eventId,
      userId: job.userId,
      notificationType: job.notificationType,
      subject: rendered.subject ?? null,
      message: rendered.body,
      data: job.payload,
      timestamp: new Date().toISOString(),
    };
    const body = JSON.stringify(bodyObj);

    const headers: Record<string, string> = {
      "content-type": "application/json",
      "x-notification-id": job.notificationId,
      "x-event-id": job.eventId,
      "x-idempotency-key": job.idempotencyKey,
    };
    if (env.WEBHOOK_SIGNING_SECRET) {
      headers["x-notification-signature"] = `sha256=${sign(body, env.WEBHOOK_SIGNING_SECRET)}`;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), env.WEBHOOK_TIMEOUT_MS);
    try {
      const res = await fetch(url, { method: "POST", headers, body, signal: controller.signal });
      const text = await res.text();
      let parsed: unknown = text;
      try { parsed = JSON.parse(text); } catch { /* ignore */ }

      if (res.status >= 500 || res.status === 429 || res.status === 408) {
        throw new TransientProviderError(`Webhook endpoint error ${res.status}`, this.providerName, { status: res.status, body: parsed, url });
      }
      if (!res.ok) {
        throw new PermanentProviderError(`Webhook endpoint rejected ${res.status}`, this.providerName, { status: res.status, body: parsed, url });
      }

      logger.info("Webhook delivered", { notificationId: job.notificationId, eventId: job.eventId, userId: job.userId, channel: job.channel, url });
      return { success: true, provider: this.providerName, response: { status: res.status, body: parsed } };
    } catch (err) {
      if (err instanceof TransientProviderError || err instanceof PermanentProviderError) throw err;
      const message = err instanceof Error ? err.message : String(err);
      if (err instanceof Error && err.name === "AbortError") {
        throw new TransientProviderError(`Webhook timeout: ${message}`, this.providerName, { url }, err);
      }
      throw new TransientProviderError(`Webhook request failed: ${message}`, this.providerName, { url }, err);
    } finally {
      clearTimeout(timeout);
    }
  }
}
