import nodemailer from "nodemailer";
import { env } from "../../../../config/env";
import { logger } from "../../../../shared/logger/logger";
import { PermanentProviderError, TransientProviderError } from "../../../../shared/errors/app-errors";
import type { ChannelStrategy } from "../channel.strategy";
import type { DeliveryResult, NotificationJobMessage, RenderedTemplate } from "../../types/notification.types";

export class EmailStrategy implements ChannelStrategy {
  readonly channel = "EMAIL" as const;
  readonly providerName = "smtp";
  private transporter: nodemailer.Transporter | null = null;

  private getTransporter(): nodemailer.Transporter {
    if (this.transporter) return this.transporter;
    this.transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      ...(env.SMTP_USER
        ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASS } }
        : {}),
    });
    return this.transporter;
  }

  async send(job: NotificationJobMessage, rendered: RenderedTemplate): Promise<DeliveryResult> {
    const to = typeof job.payload["email"] === "string" ? (job.payload["email"] as string) : undefined;
    if (!to) {
      throw new PermanentProviderError("Email payload missing 'email' address", this.providerName, { notificationId: job.notificationId });
    }

    try {
      const info = await this.getTransporter().sendMail({
        from: env.SMTP_FROM,
        to,
        subject: rendered.subject ?? `Notification: ${job.notificationType}`,
        text: rendered.body,
        headers: {
          "X-Notification-Id": job.notificationId,
          "X-Event-Id": job.eventId,
          "X-Idempotency-Key": job.idempotencyKey,
        },
      });

      logger.info("Email sent", { notificationId: job.notificationId, eventId: job.eventId, userId: job.userId, channel: job.channel, providerMessageId: info.messageId });
      return {
        success: true,
        provider: this.providerName,
        providerMessageId: info.messageId,
        response: { accepted: info.accepted, rejected: info.rejected },
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // SMTP transient indicators
      if (/ECONN|ETIMEDOUT|timeout|temporar|4\d\d/i.test(message)) {
        throw new TransientProviderError(`SMTP send failed: ${message}`, this.providerName, { to }, err);
      }
      throw new PermanentProviderError(`SMTP send failed: ${message}`, this.providerName, { to }, err);
    }
  }
}
