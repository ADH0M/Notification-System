import express, { type Application, type NextFunction, type Request, type Response } from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env";
import { notificationRouter } from "./modules/notification/notification.routes";
import { healthController } from "./modules/notification/controllers/health.controller";
import { AppError } from "./shared/errors/app-errors";
import { logger } from "./shared/logger/logger";

export default function createApp(): Application {
  const app = express();

  app.use(helmet());
  app.use(cors());
  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: false }));
  if (env.NODE_ENV === "development") {
    app.use(morgan("dev"));
  }

  app.get("/health", healthController.health);
  app.get("/health/ready", healthController.ready);

  app.use(env.API_PREFIX, notificationRouter);

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ success: false, message: "Not found" });
  });

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      logger.warn("Request error", { code: err.code, message: err.message, details: err.details });
      res.status(err.statusCode).json({
        success: false,
        error: { code: err.code, message: err.message, details: err.details },
      });
      return;
    }

    const message = err instanceof Error ? err.message : "Internal server error";
    logger.error("Unhandled error", { error: message, stack: err instanceof Error ? err.stack : undefined });
    res.status(500).json({ success: false, error: { code: "INTERNAL_ERROR", message } });
  });

  return app;
}
