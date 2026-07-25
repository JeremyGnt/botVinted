import type { CatalogProvider } from "@pga/catalog-provider";
import type { SavedSearch } from "@pga/contracts";
import { MemoryAccountAuth } from "../apps/server/src/account-auth";
import { hashAdminAccessCode } from "../apps/server/src/account-session";
import { createApp } from "../apps/server/src/app";
import { loadConfig } from "../apps/server/src/config";
import { MemoryRepository } from "../apps/server/src/memory-repository";

class E2eCatalogProvider implements CatalogProvider {
  readonly name = "e2e-fixture";
  async healthCheck() { return { ok: true, name: this.name, latencyMs: 1 }; }
  async getFilterDefinitions() {
    return {
      categories: [
        { value: "1904", label: "Femmes", path: ["Femmes"], depth: 0, hasChildren: true },
        { value: "4", label: "Vêtements", parent: "1904", path: ["Femmes", "Vêtements"], depth: 1, hasChildren: true },
        { value: "79", label: "Pulls et sweats", parent: "4", path: ["Femmes", "Vêtements", "Pulls et sweats"], depth: 2, hasChildren: false }
      ],
      sizeGroups: [{ value: "4", label: "Taille", description: "Tailles", options: [{ value: "4", label: "M / 38 / 10" }] }],
      conditions: [
        { value: "new", label: "Neuf avec étiquette" }, { value: "new_without_tags", label: "Neuf sans étiquette" },
        { value: "very_good", label: "Très bon état" }, { value: "good", label: "Bon état" },
        { value: "satisfactory", label: "Satisfaisant" }
      ],
      colors: [{ value: "1", label: "Noir", hex: "#000000" }],
      fetchedAt: new Date().toISOString()
    };
  }
  async searchBrands() { return [{ value: "53", label: "Nike", slug: "nike", itemCount: 50_000_000 }]; }
  async baseline(_search: SavedSearch) { return { items: [], fetchedAt: new Date().toISOString() }; }
  async search(_search: SavedSearch) { return { items: [], fetchedAt: new Date().toISOString() }; }
}

const base = loadConfig();
const config = {
  ...base,
  port: Number(process.env.PORT ?? 3100),
  appUrl: process.env.APP_URL ?? "http://127.0.0.1:5174",
  serverUrl: process.env.SERVER_URL ?? "http://127.0.0.1:3100",
  ownerId: "1f64ef77-8f92-4a7c-a89c-bf8024b26d60",
  ownerAccessCodeHash: hashAdminAccessCode("PGA-E2E0-TEST-ONLY")
};
const { app, worker } = createApp({
  config,
  repository: new MemoryRepository(config.ownerId),
  accountAuth: new MemoryAccountAuth(),
  provider: new E2eCatalogProvider()
});

app.listen({ port: config.port, hostname: "127.0.0.1" });

async function shutdown() {
  worker.stop();
  await app.stop();
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
