import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadDotEnv } from "dotenv";

const localEnv = resolve(process.cwd(), ".env");
const workspaceEnv = resolve(process.cwd(), "../../.env");
loadDotEnv({ path: existsSync(localEnv) ? localEnv : workspaceEnv, quiet: true });

export interface AppConfig {
  port: number;
  appUrl: string;
  serverUrl: string;
  demoMode: boolean;
  ownerId: string;
  ownerAccessCodeHash: string;
  supabaseUrl: string;
  supabaseSecretKey: string;
  vapidSubject: string;
  vapidPublicKey: string;
  vapidPrivateKey: string;
  pollIntervalSeconds: number;
  providerTimeoutSeconds: number;
  schedulerTickSeconds: number;
}

function integer(name: string, fallback: number): number {
  const parsed = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadConfig(): AppConfig {
  const demoMode = process.env.DEMO_MODE !== "false";
  const liveCatalog = (process.env.CATALOG_PROVIDER ?? "mock").toLocaleLowerCase() !== "mock";
  const pollIntervalSeconds = demoMode
    ? integer("MOCK_POLL_INTERVAL_SECONDS", 20)
    : integer("POLL_INTERVAL_SECONDS", 60);
  return {
    port: integer("PORT", 3000),
    appUrl: (process.env.APP_URL ?? "http://localhost:5173").replace(/\/$/, ""),
    serverUrl: (process.env.SERVER_URL ?? "http://localhost:3000").replace(/\/$/, ""),
    demoMode,
    ownerId: process.env.OWNER_ID ?? "",
    ownerAccessCodeHash: process.env.OWNER_ACCESS_CODE_HASH ?? "",
    supabaseUrl: process.env.SUPABASE_URL ?? "",
    supabaseSecretKey: process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY ?? "",
    vapidSubject: process.env.VAPID_SUBJECT ?? "mailto:vous@example.com",
    vapidPublicKey: process.env.VAPID_PUBLIC_KEY ?? "",
    vapidPrivateKey: process.env.VAPID_PRIVATE_KEY ?? "",
    pollIntervalSeconds,
    providerTimeoutSeconds: integer("PROVIDER_TIMEOUT_SECONDS", liveCatalog ? 60 : 15),
    schedulerTickSeconds: Math.min(10, Math.max(2, Math.floor(pollIntervalSeconds / 3)))
  };
}
