import { createApp } from "./app";
import { logger } from "./logger";

const { app, worker, provider, config } = createApp();

app.listen({ port: config.port, hostname: "0.0.0.0" });
logger.info("server_listening", { port: config.port, demoMode: config.demoMode, appUrl: config.appUrl });

let shuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info("server_stopping", { signal });
  worker.stop();
  await Promise.allSettled([app.stop(), provider.close?.() ?? Promise.resolve()]);
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
