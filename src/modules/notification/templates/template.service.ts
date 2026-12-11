import { templateRepository } from "../repositories/template.repository";
import { cacheService } from "../services/cache.service";
import type { ChannelName, RenderedTemplate } from "../types/notification.types";

function interpolate(template: string, variables: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_, key: string) => {
    const value = variables[key];
    if (value === null || value === undefined) return "";
    if (typeof value === "string") return value;
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    return JSON.stringify(value);
  });
}

function defaultTemplate(notificationType: string, variables: Record<string, unknown>): RenderedTemplate {
  const title = notificationType.replace(/[._-]+/g, " ");
  const name = typeof variables["recipientName"] === "string" ? variables["recipientName"] : "there";
  const actor = typeof variables["actorName"] === "string" ? variables["actorName"] : "Someone";
  return {
    subject: `Notification: ${title}`,
    body: `Hi ${name},\n\n${actor} triggered a ${title} event.\n\nDetails: ${JSON.stringify(variables)}\n`,
  };
}

export const templateService = {
  async render(input: {
    templateKey?: string;
    channel: ChannelName;
    locale?: string;
    notificationType: string;
    variables: Record<string, unknown>;
  }): Promise<RenderedTemplate> {
    const locale = input.locale ?? "en";
    if (!input.templateKey) {
      return defaultTemplate(input.notificationType, input.variables);
    }

    const cacheKey = cacheService.keys.template(input.templateKey, input.channel, locale);
    const template = await cacheService.getOrSet(cacheKey, () =>
      templateRepository.findActiveTemplate(input.templateKey!, input.channel, locale),
    );

    if (!template) {
      return defaultTemplate(input.notificationType, input.variables);
    }

    return {
      ...(template.subject ? { subject: interpolate(template.subject, input.variables) } : {}),
      body: interpolate(template.body, input.variables),
    };
  },
};
