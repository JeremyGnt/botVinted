import { createApp } from "./app";
import { logger } from "./logger";

const { app, worker, config } = createApp();

app.listen({ port: config.port, hostname: "0.0.0.0" });
logger.info("server_listening", { port: config.port, demoMode: config.demoMode, appUrl: config.appUrl });

function shutdown(signal: string): void {
  logger.info("server_stopping", { signal });
  worker.stop();
  void app.stop().finally(() => process.exit(0));
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
