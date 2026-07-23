import { describe, expect, it, vi } from "vitest";
import type { CatalogProvider } from "@pga/catalog-provider";
import type { AppConfig } from "./config";
import type { PushService } from "./push-service";
import type { Repository } from "./repository";
import { defaultSettings } from "./repository";
import { PollingWorker } from "./worker";

describe("rétention du worker", () => {
  it("utilise la durée configurée par le propriétaire pour le nettoyage quotidien", async () => {
    const cleanup = vi.fn(async () => undefined);
    const repository = {
      claimDueSearches: vi.fn(async () => []),
      getSettings: vi.fn(async () => ({ ...defaultSettings("owner"), feedRetentionDays: 7 })),
      cleanup
    } as unknown as Repository;
    const provider = { name: "test" } as CatalogProvider;
    const push = { deliverOutbox: vi.fn(async () => undefined) } as unknown as PushService;
    const worker = new PollingWorker(repository, provider, push, { ownerId: "owner" } as AppConfig);

    await worker.tick();

    expect(repository.getSettings).toHaveBeenCalledWith("owner");
    expect(cleanup).toHaveBeenCalledWith(7);
  });
});
