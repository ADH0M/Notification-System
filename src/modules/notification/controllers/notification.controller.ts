import type { Request, Response, NextFunction } from "express";
import { notificationService } from "../services/notification.service";
import { notificationRepository } from "../repositories/notification.repository";
import { validateDomainEvent } from "../validators/event.validator";
import { publishEvent } from "../../../config/rabbitmq";
import { EXCHANGES, ROUTING_KEYS } from "../../../shared/constants/queues";

export const notificationController = {
  async ingestEvent(req: Request, res: Response, next: NextFunction) {
    try {
      const event = validateDomainEvent(req.body);
      // Publish to RabbitMQ for async processing (preferred path)
      await publishEvent(event, event.eventType || ROUTING_KEYS.RESOURCE_PUBLISHED);
      res.status(202).json({ success: true, message: "Event accepted", eventId: event.eventId });
    } catch (err) {
      next(err);
    }
  },

  async processEventSync(req: Request, res: Response, next: NextFunction) {
    try {
      const event = validateDomainEvent(req.body);
      const result = await notificationService.handleDomainEvent(event);
      res.status(200).json({ success: true, ...result });
    } catch (err) {
      next(err);
    }
  },

  async getNotification(req: Request, res: Response, next: NextFunction) {
    try {
      const id = String(req.params.id);
      const notification = await notificationRepository.findById(id);
      if (!notification) {
        res.status(404).json({ success: false, message: "Notification not found" });
        return;
      }
      res.json({ success: true, data: notification });
    } catch (err) {
      next(err);
    }
  },

  async listDeadLetters(req: Request, res: Response, next: NextFunction) {
    try {
      const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 50)));
      const items = await notificationRepository.listDeadLetters(limit);
      res.json({ success: true, data: items });
    } catch (err) {
      next(err);
    }
  },

  async stats(_req: Request, res: Response, next: NextFunction) {
    try {
      const stats = await notificationRepository.getStats();
      res.json({ success: true, data: stats });
    } catch (err) {
      next(err);
    }
  },
};
