import type { CatalogProvider } from "@pga/catalog-provider";
import type { SavedSearch, WorkerStatus } from "@pga/contracts";
import type { AppConfig } from "./config";
import { logger } from "./logger";
import type { PollRecord, Repository } from "./repository";
import { PushService } from "./push-service";

export class PollingWorker {
  private timer: ReturnType<typeof setInterval> | null = null;
  private ticking = false;
  private lastTickAt: string | null = null;
  private lastCleanupDate = "";

  constructor(
    private repository: Repository,
    private provider: CatalogProvider,
    private push: PushService,
    private config: AppConfig
  ) {}

  start(): void {
    if (this.timer) return;
    void this.tick();
    this.timer = setInterval(() => void this.tick(), this.config.schedulerTickSeconds * 1000);
    logger.info("worker_started", { provider: this.provider.name, pollIntervalSeconds: this.config.pollIntervalSeconds });
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    this.lastTickAt = new Date().toISOString();
    try {
      const searches = await this.repository.claimDueSearches(10, this.config.pollIntervalSeconds);
      for (const search of searches) await this.runSearch(search);
      await this.push.deliverOutbox();
      const today = new Date().toISOString().slice(0, 10);
      if (today !== this.lastCleanupDate) {
        this.lastCleanupDate = today;
        const settings = await this.repository.getSettings(this.config.ownerId);
        await this.repository.cleanup(settings.feedRetentionDays);
      }
    } catch (error) {
      logger.error("worker_tick_failed", { message: error instanceof Error ? error.message : "unknown" });
    } finally {
      this.ticking = false;
    }
  }

  async runSearchById(ownerId: string, searchId: string): Promise<boolean> {
    const search = await this.repository.getSearch(ownerId, searchId);
    if (!search || search.archived) return false;
    await this.runSearch(search);
    await this.push.deliverOutbox();
    return true;
  }

  private async runSearch(search: SavedSearch): Promise<void> {
    const startedAt = new Date().toISOString();
    const started = performance.now();
    const baseline = !search.baselineAt;
    try {
      const result = await Promise.race([
        baseline ? this.provider.baseline(search) : this.provider.search(search),
        new Promise<never>((_, reject) => setTimeout(
          () => reject(new Error(`Timeout provider après ${this.config.providerTimeoutSeconds} secondes`)),
          this.config.providerTimeoutSeconds * 1_000
        ))
      ]);
      const persisted = await this.repository.persistProviderItems(search, result.items, baseline);
      const fresh = persisted.filter((entry) => entry.isNew);
      const completedAt = new Date().toISOString();
      const record: PollRecord = {
        ownerId: search.ownerId, searchId: search.id, startedAt, completedAt, success: true,
        itemCount: result.items.length, newCount: fresh.length, latencyMs: Math.round(performance.now() - started)
      };
      await this.repository.markPollSuccess(search, record, this.config.pollIntervalSeconds, baseline ? result.fetchedAt : undefined);
      if (fresh.length) await this.queueNotifications(search, fresh.map((entry) => entry.item));
      logger.info("search_polled", { searchId: search.id, baseline, itemCount: result.items.length, newCount: fresh.length, latencyMs: record.latencyMs });
    } catch (error) {
      const completedAt = new Date().toISOString();
      const record: PollRecord = {
        ownerId: search.ownerId, searchId: search.id, startedAt, completedAt, success: false,
        itemCount: 0, newCount: 0, latencyMs: Math.round(performance.now() - started),
        error: error instanceof Error ? error.message : "Erreur provider inconnue"
      };
      await this.repository.markPollFailure(search, record);
      logger.warn("search_poll_failed", { searchId: search.id, error: record.error, latencyMs: record.latencyMs });
    }
  }

  private async queueNotifications(search: SavedSearch, items: Array<{ id: string; title: string; price: number; currency: string; images: Array<{ url: string }> }>): Promise<void> {
    const settings = await this.repository.getSettings(search.ownerId);
    const detailLimit = Math.max(0, Math.min(3, settings.burstDetailLimit));
    const formatter = new Intl.NumberFormat(settings.locale, { style: "currency", currency: "EUR" });
    for (const item of items.slice(0, detailLimit)) {
      const guardianPath = `/items/${item.id}?source=push`;
      const navigate = settings.pushDestination === "vinted" ? `/open/${item.id}` : guardianPath;
      await this.repository.enqueueNotification(search.ownerId, `item:${item.id}`, {
        title: item.title,
        body: `${formatter.format(item.price)} · ${search.name}`,
        navigate,
        icon: "/icons/vintbot-solid-192.png",
        image: item.images[0]?.url,
        badge: items.length,
        tag: `item-${item.id}`,
        itemId: item.id
      });
    }
    if (items.length > detailLimit) {
      await this.repository.enqueueNotification(search.ownerId, `summary:${search.id}:${new Date().toISOString().slice(0, 16)}`, {
        title: `${items.length - detailLimit} nouvelles pépites`,
        body: `Une rafale vient d’être détectée pour « ${search.name} »`,
        navigate: `/?search=${search.id}&source=push`,
        icon: "/icons/vintbot-solid-192.png",
        badge: items.length,
        tag: `summary-${search.id}`
      });
    }
  }

  async status(ownerId?: string): Promise<WorkerStatus> {
    const providerStatus = await this.provider.healthCheck();
    return this.repository.getWorkerStatus(providerStatus, this.lastTickAt, ownerId);
  }
}
