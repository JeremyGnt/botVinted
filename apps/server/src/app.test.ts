import { describe, expect, it } from "vitest";
import { MockCatalogProvider } from "@pga/catalog-provider";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { MemoryRepository } from "./memory-repository";

function testApp() {
  const config = { ...loadConfig(), demoMode: true, appUrl: "http://localhost:5173", serverUrl: "http://localhost:3000" };
  return createApp({ config, repository: new MemoryRepository(false), provider: new MockCatalogProvider(), startWorker: false });
}

describe("API PGA", () => {
  it("crée une recherche validée", async () => {
    const { app } = testApp();
    const response = await app.handle(new Request("http://localhost/api/searches", {
      method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:5173" },
      body: JSON.stringify({ name: "Mérinos", query: "pull", includeTerms: [], excludeTerms: [], includeMode: "all", market: "FR", enabled: true, color: "#54D6B7", filters: { brands: [], sizes: [], conditions: [], colors: [], materials: [], currency: "EUR", providerSpecific: {} } })
    }));
    expect(response.status).toBe(201);
    expect((await response.json() as { name: string }).name).toBe("Mérinos");
  });

  it("refuse une origine inconnue", async () => {
    const { app } = testApp();
    const response = await app.handle(new Request("http://localhost/api/searches", {
      method: "POST", headers: { "content-type": "application/json", origin: "https://evil.example" }, body: "{}"
    }));
    expect(response.status).toBe(403);
  });
});
