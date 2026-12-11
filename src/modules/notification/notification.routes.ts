import { Router } from "express";
import { notificationController } from "./controllers/notification.controller";

export const notificationRouter: Router = Router();

// Ingest event (async via RabbitMQ)
notificationRouter.post("/events", notificationController.ingestEvent);
// Sync processing (useful for tests/debug)
notificationRouter.post("/events/process", notificationController.processEventSync);
// Inspect
notificationRouter.get("/notifications/stats", notificationController.stats);
notificationRouter.get("/notifications/dead-letters", notificationController.listDeadLetters);
notificationRouter.get("/notifications/:id", notificationController.getNotification);
