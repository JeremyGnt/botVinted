import { randomUUID } from "node:crypto";
import { itemMatchesSearch } from "@pga/catalog-provider";
import type {
  CatalogItem,
  CreateSearchInput,
  FeedItem,
  FeedPage,
  ItemImage,
  PushSubscriptionInput,
  SavedSearch,
  UpdateSearchInput,
  UserSettings,
  WorkerStatus
} from "@pga/contracts";
import {
  defaultSettings,
  type Account,
  type NotificationJob,
  type NotificationPayload,
  type PersistedItemResult,
  type PollRecord,
  type PushSubscriptionRecord,
  type Repository
} from "./repository";

interface Match {
  ownerId: string;
  searchId: string;
  itemId: string;
  firstSeenAt: string;
  isNew: boolean;
  isRead: boolean;
  baseline: boolean;
}

interface OutboxJob extends NotificationJob {
  dedupeKey: string;
  status: "pending" | "sending" | "sent" | "failed";
  nextAttemptAt: string;
  createdAt: string;
  error?: string;
}

export class MemoryRepository implements Repository {
  readonly kind = "memory" as const;
  private searches = new Map<string, SavedSearch>();
  private items = new Map<string, CatalogItem & { id: string; firstSeenAt: string }>();
  private itemTombstones = new Set<string>();
  private matches: Match[] = [];
  private settings = new Map<string, UserSettings>();
  private subscriptions = new Map<string, PushSubscriptionRecord>();
  private outbox = new Map<string, OutboxJob>();
  private pollRecords: PollRecord[] = [];
  private accounts = new Map<string, Account>();
  private accountSessions = new Map<string, { ownerId: string; expiresAt: string; revoked: boolean }>();

  constructor(seedOwnerId?: string) {
    if (seedOwnerId) {
      this.accounts.set(seedOwnerId, { id: seedOwnerId, email: "admin@vintbot.test", isAdmin: true });
      const now = new Date().toISOString();
      const seeded: SavedSearch = {
        id: "e2e-search", ownerId: seedOwnerId, provider: "e2e-fixture", name: "Vestes & pépites", query: "",
        includeTerms: [], includeMode: "all", excludeTerms: ["enfant", "abîmé"], market: "FR", enabled: true,
        archived: false, color: "#54D6B7",
        filters: { brands: [], sizes: [], conditions: [], colors: [], materials: [], currency: "EUR", providerSpecific: {} },
        baselineAt: null, lastPolledAt: null, nextPollAt: now, lastError: null, failureCount: 0,
        createdAt: now, updatedAt: now
      };
      this.searches.set(seeded.id, seeded);
    }
  }

  async ensureAccount(id: string, email: string): Promise<Account> {
    const existing = this.accounts.get(id);
    const account = { id, email: email.toLocaleLowerCase(), isAdmin: existing?.isAdmin ?? false };
    this.accounts.set(id, account);
    return structuredClone(account);
  }

  async getAccount(id: string): Promise<Account | null> {
    const account = this.accounts.get(id);
    return account ? structuredClone(account) : null;
  }

  async createAccountSession(ownerId: string, tokenHash: string, expiresAt: string): Promise<void> {
    this.accountSessions.set(tokenHash, { ownerId, expiresAt, revoked: false });
  }

  async findAccountBySession(tokenHash: string): Promise<Account | null> {
    const session = this.accountSessions.get(tokenHash);
    if (!session || session.revoked || session.expiresAt <= new Date().toISOString()) return null;
    return this.getAccount(session.ownerId);
  }

  async revokeAccountSession(tokenHash: string): Promise<void> {
    const session = this.accountSessions.get(tokenHash);
    if (session) session.revoked = true;
  }

  async listSearches(ownerId: string): Promise<SavedSearch[]> {
    return [...this.searches.values()].filter((s) => s.ownerId === ownerId && !s.archived)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getSearch(ownerId: string, id: string): Promise<SavedSearch | null> {
    const search = this.searches.get(id);
    return search?.ownerId === ownerId ? structuredClone(search) : null;
  }

  async createSearch(ownerId: string, input: CreateSearchInput): Promise<SavedSearch> {
    const now = new Date().toISOString();
    const search: SavedSearch = {
      ...input, id: randomUUID(), ownerId, provider: "e2e-fixture", archived: false, baselineAt: null, lastPolledAt: null,
      nextPollAt: now, lastError: null, failureCount: 0, createdAt: now, updatedAt: now
    };
    this.searches.set(search.id, search);
    return structuredClone(search);
  }

  async updateSearch(ownerId: string, id: string, input: UpdateSearchInput): Promise<SavedSearch | null> {
    const current = await this.getSearch(ownerId, id);
    if (!current) return null;
    const updated = { ...current, ...input, filters: input.filters ? { ...current.filters, ...input.filters } : current.filters, updatedAt: new Date().toISOString() };
    if (input.enabled === true && !current.enabled) updated.nextPollAt = new Date().toISOString();
    this.searches.set(id, updated);
    return structuredClone(updated);
  }

  async deleteSearch(ownerId: string, id: string): Promise<boolean> {
    const search = this.searches.get(id);
    if (!search || search.ownerId !== ownerId) return false;
    this.searches.delete(id);
    this.matches = this.matches.filter((match) => match.searchId !== id);
    this.pollRecords = this.pollRecords.filter((record) => record.searchId !== id);
    return true;
  }

  async claimDueSearches(limit: number, pollIntervalSeconds: number): Promise<SavedSearch[]> {
    const now = Date.now();
    const due = [...this.searches.values()].filter((s) => s.enabled && !s.archived && new Date(s.nextPollAt).getTime() <= now).slice(0, limit);
    for (const search of due) {
      search.nextPollAt = new Date(now + pollIntervalSeconds * 1000).toISOString();
      this.searches.set(search.id, search);
    }
    return structuredClone(due);
  }

  async persistProviderItems(search: SavedSearch, providerItems: CatalogItem[], baseline: boolean): Promise<PersistedItemResult[]> {
    const results: PersistedItemResult[] = [];
    const now = new Date().toISOString();
    for (const providerItem of providerItems) {
      const tombstoneKey = `${providerItem.provider}\u0000${providerItem.market}\u0000${providerItem.externalId}`;
      if (this.itemTombstones.has(tombstoneKey)) continue;
      let item = [...this.items.values()].find((candidate) => candidate.provider === providerItem.provider && candidate.market === providerItem.market && candidate.externalId === providerItem.externalId);
      if (!item) {
        item = { ...providerItem, id: randomUUID(), firstSeenAt: now };
        this.items.set(item.id, item);
      } else {
        // A subsequent lazy-load race must never replace an already captured
        // image with an empty array; successful refreshes can still enrich it.
        item = { ...item, ...providerItem, images: providerItem.images.length ? providerItem.images : item.images };
        this.items.set(item.id, item);
      }
      const existing = this.matches.find((match) => match.searchId === search.id && match.itemId === item!.id);
      const qualifiesAsNew = !baseline && !existing && Boolean(search.baselineAt) && new Date(item.publishedAt).getTime() >= new Date(search.baselineAt!).getTime() - 120_000;
      if (!existing) {
        this.matches.push({ ownerId: search.ownerId, searchId: search.id, itemId: item.id, firstSeenAt: now, isNew: qualifiesAsNew, isRead: baseline, baseline });
      }
      results.push({ item: structuredClone(item), isNew: qualifiesAsNew });
    }
    return results;
  }

  async markPollSuccess(search: SavedSearch, record: PollRecord, pollIntervalSeconds: number, baselineAt?: string): Promise<void> {
    const current = this.searches.get(search.id);
    if (current) {
      current.lastPolledAt = record.completedAt;
      current.nextPollAt = new Date(Date.now() + pollIntervalSeconds * 1000 + Math.round(Math.random() * 5_000)).toISOString();
      current.lastError = null;
      current.failureCount = 0;
      current.baselineAt = baselineAt ?? current.baselineAt;
      current.updatedAt = record.completedAt;
      this.searches.set(current.id, current);
    }
    this.pollRecords.push(record);
  }

  async markPollFailure(search: SavedSearch, record: PollRecord): Promise<void> {
    const current = this.searches.get(search.id);
    if (current) {
      current.failureCount += 1;
      current.lastError = record.error ?? "Erreur inconnue";
      const backoffMinutes = Math.min(15, 2 ** Math.min(4, current.failureCount - 1));
      current.nextPollAt = new Date(Date.now() + backoffMinutes * 60_000).toISOString();
      this.searches.set(current.id, current);
    }
    this.pollRecords.push(record);
  }

  private aggregateFeed(ownerId: string, searchId?: string): FeedItem[] {
    const relevant = this.matches.filter((m) => m.ownerId === ownerId && !m.baseline && (!searchId || m.searchId === searchId));
    const grouped = new Map<string, Match[]>();
    for (const match of relevant) grouped.set(match.itemId, [...(grouped.get(match.itemId) ?? []), match]);
    return [...grouped.entries()].flatMap(([itemId, itemMatches]) => {
      const item = this.items.get(itemId);
      if (!item) return [];
      const validMatches = itemMatches.flatMap((match) => {
        const search = this.searches.get(match.searchId);
        return search && itemMatchesSearch(item, search) ? [{ match, search }] : [];
      });
      if (!validMatches.length) return [];
      return [{
        ...structuredClone(item),
        isRead: validMatches.every(({ match }) => match.isRead),
        isNew: validMatches.some(({ match }) => match.isNew),
        searches: validMatches.map(({ search }) => ({ id: search.id, name: search.name, color: search.color }))
      }];
    }).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  }

  async getFeed(ownerId: string, options: { range: string; searchId?: string; cursor?: string; limit: number }): Promise<FeedPage> {
    let items = this.aggregateFeed(ownerId, options.searchId);
    const now = new Date();
    if (options.range === "today") items = items.filter((item) => new Date(item.publishedAt).toDateString() === now.toDateString());
    if (options.range === "week") items = items.filter((item) => new Date(item.publishedAt).getTime() >= now.getTime() - 7 * 86_400_000);
    if (options.cursor) items = items.filter((item) => item.publishedAt < options.cursor!);
    const pageItems = items.slice(0, options.limit);
    return { items: pageItems, nextCursor: items.length > options.limit ? pageItems.at(-1)?.publishedAt ?? null : null };
  }

  async getFeedItem(ownerId: string, itemId: string): Promise<FeedItem | null> {
    return this.aggregateFeed(ownerId).find((item) => item.id === itemId) ?? null;
  }

  async updateItemSellerDetails(ownerId: string, itemId: string, details: {
    sellerName?: string;
    sellerRating?: number;
    sellerReviewCount?: number;
    fetchedAt: string;
  }): Promise<FeedItem | null> {
    const accessible = await this.getFeedItem(ownerId, itemId);
    const item = this.items.get(itemId);
    if (!accessible || !item) return null;
    item.sellerName = details.sellerName ?? item.sellerName;
    item.sellerRating = details.sellerRating;
    item.sellerReviewCount = details.sellerReviewCount;
    item.metadata = { ...item.metadata, sellerDetailsFetchedAt: details.fetchedAt };
    this.items.set(itemId, item);
    return this.getFeedItem(ownerId, itemId);
  }

  async updateItemImages(ownerId: string, itemId: string, images: ItemImage[], fetchedAt: string): Promise<FeedItem | null> {
    const accessible = await this.getFeedItem(ownerId, itemId);
    const item = this.items.get(itemId);
    if (!accessible || !item) return null;
    if (images.length >= item.images.length) item.images = structuredClone(images);
    item.metadata = { ...item.metadata, galleryFetchedAt: fetchedAt };
    this.items.set(itemId, item);
    return this.getFeedItem(ownerId, itemId);
  }

  async markItemRead(ownerId: string, itemId: string, read: boolean): Promise<boolean> {
    let found = false;
    this.matches = this.matches.map((match) => match.ownerId === ownerId && match.itemId === itemId ? (found = true, { ...match, isRead: read, isNew: read ? false : match.isNew }) : match);
    return found;
  }

  async getSettings(ownerId: string): Promise<UserSettings> {
    return structuredClone(this.settings.get(ownerId) ?? defaultSettings(ownerId));
  }

  async updateSettings(ownerId: string, input: Partial<UserSettings>): Promise<UserSettings> {
    const updated = { ...(await this.getSettings(ownerId)), ...input, ownerId };
    this.settings.set(ownerId, updated);
    return structuredClone(updated);
  }

  async savePushSubscription(ownerId: string, subscription: PushSubscriptionInput): Promise<void> {
    this.subscriptions.set(subscription.endpoint, { ...subscription, id: randomUUID(), ownerId });
  }

  async deletePushSubscription(ownerId: string, endpoint: string): Promise<void> {
    const subscription = this.subscriptions.get(endpoint);
    if (subscription?.ownerId === ownerId) this.subscriptions.delete(endpoint);
  }

  async listPushSubscriptions(ownerId: string): Promise<PushSubscriptionRecord[]> {
    return [...this.subscriptions.values()].filter((subscription) => subscription.ownerId === ownerId);
  }

  async enqueueNotification(ownerId: string, dedupeKey: string, payload: NotificationPayload): Promise<void> {
    if ([...this.outbox.values()].some((job) => job.dedupeKey === dedupeKey)) return;
    const id = randomUUID();
    const now = new Date().toISOString();
    this.outbox.set(id, { id, ownerId, dedupeKey, payload, attempts: 0, status: "pending", nextAttemptAt: now, createdAt: now });
  }

  async claimNotifications(limit: number): Promise<NotificationJob[]> {
    const jobs = [...this.outbox.values()].filter((job) => job.status === "pending" && job.nextAttemptAt <= new Date().toISOString()).slice(0, limit);
    jobs.forEach((job) => { job.status = "sending"; job.attempts += 1; });
    return structuredClone(jobs);
  }

  async completeNotification(id: string): Promise<void> {
    const job = this.outbox.get(id);
    if (job) job.status = "sent";
  }

  async failNotification(id: string, terminal: boolean, error: string): Promise<void> {
    const job = this.outbox.get(id);
    if (!job) return;
    job.error = error;
    job.status = terminal || job.attempts >= 5 ? "failed" : "pending";
    job.nextAttemptAt = new Date(Date.now() + 2 ** job.attempts * 30_000).toISOString();
  }

  async getWorkerStatus(provider: WorkerStatus["provider"], lastTickAt: string | null, ownerId?: string): Promise<WorkerStatus> {
    const ownerRuns = this.pollRecords.filter((record) => !ownerId || record.ownerId === ownerId);
    const latencies = ownerRuns.filter((r) => r.success).map((r) => r.latencyMs).sort((a, b) => a - b);
    const percentile = (p: number) => latencies.length ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * p))] ?? null : null;
    return {
      running: true, provider, lastTickAt,
      activeSearches: [...this.searches.values()].filter((s) => (!ownerId || s.ownerId === ownerId) && s.enabled && !s.archived).length,
      outboxPending: [...this.outbox.values()].filter((j) => (!ownerId || j.ownerId === ownerId) && (j.status === "pending" || j.status === "sending")).length,
      latencyP50Ms: percentile(0.5), latencyP95Ms: percentile(0.95)
    };
  }

  async cleanup(retentionDays: number): Promise<void> {
    const cutoff = Date.now() - retentionDays * 86_400_000;
    const expiredItems = [...this.items.values()].filter((item) => new Date(item.firstSeenAt).getTime() < cutoff);
    for (const item of expiredItems) this.itemTombstones.add(`${item.provider}\u0000${item.market}\u0000${item.externalId}`);
    const expired = expiredItems.map((item) => item.id);
    expired.forEach((id) => this.items.delete(id));
    this.matches = this.matches.filter((match) => !expired.includes(match.itemId));
    this.pollRecords = this.pollRecords.filter((record) => new Date(record.completedAt).getTime() >= cutoff);
    for (const [id, job] of this.outbox) {
      if ((job.status === "sent" || job.status === "failed") && new Date(job.createdAt).getTime() < cutoff) this.outbox.delete(id);
    }
    for (const [tokenHash, session] of this.accountSessions) {
      if (session.revoked || session.expiresAt <= new Date().toISOString()) this.accountSessions.delete(tokenHash);
    }
  }
}
