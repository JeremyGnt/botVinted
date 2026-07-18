import { defineConfig, devices } from "@playwright/test";

const webPort = 5174;
const apiPort = 3100;
const webUrl = `http://127.0.0.1:${webPort}`;
const apiUrl = `http://127.0.0.1:${apiPort}`;
const e2eEnv = {
  ...process.env,
  DEMO_MODE: "true",
  PORT: String(apiPort),
  APP_URL: webUrl,
  SERVER_URL: apiUrl,
  PGA_API_PROXY_TARGET: apiUrl
};

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  use: {
    baseURL: webUrl,
    trace: "on-first-retry"
  },
  webServer: [
    {
      command: "npx --yes bun apps/server/src/index.ts",
      url: `${apiUrl}/health/live`,
      env: e2eEnv,
      reuseExistingServer: false,
      timeout: 120_000
    },
    {
      command: `npm --prefix apps/web run dev -- --port ${webPort}`,
      url: webUrl,
      env: e2eEnv,
      reuseExistingServer: false,
      timeout: 120_000
    }
  ],
  projects: [
    { name: "webkit-iphone", use: { ...devices["iPhone 15 Pro"] } },
    { name: "chromium", use: { ...devices["Desktop Chrome"] } }
  ]
});
