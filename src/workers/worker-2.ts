import "dotenv/config";
import { startWorker } from "../modules/notification/workers/worker.runtime";
import { logger } from "../shared/logger/logger";

const workerId = process.env.WORKER_ID || "worker-2";

async function main() {
  const shutdown = await startWorker(workerId);

  const onSignal = async (signal: string) => {
    logger.info(`Worker received ${signal}`, { workerId });
    await shutdown();
    process.exit(0);
  };

  process.on("SIGINT", () => void onSignal("SIGINT"));
  process.on("SIGTERM", () => void onSignal("SIGTERM"));
}

main().catch((err) => {
  logger.error("Worker-2 fatal error", { workerId, error: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined });
  process.exit(1);
});
