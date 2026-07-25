import { createClient, type SupabaseClient } from "@supabase/supabase-js";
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

type Row = Record<string, any>;

function assertResult<T>(result: { data: T | null; error: { message: string } | null }, operation: string): T {
  if (result.error) throw new Error(`${operation}: ${result.error.message}`);
  if (result.data === null) throw new Error(`${operation}: résultat vide`);
  return result.data;
}

function mapSearch(row: Row): SavedSearch {
  return {
    id: row.id, ownerId: row.owner_id, provider: row.provider, name: row.name, query: row.query,
    includeTerms: row.include_terms ?? [], includeMode: row.include_mode ?? "all", excludeTerms: row.exclude_terms ?? [],
    market: row.market, enabled: row.enabled, archived: row.archived, color: row.color, filters: row.filters,
    baselineAt: row.baseline_at, lastPolledAt: row.last_polled_at, nextPollAt: row.next_poll_at,
    lastError: row.last_error, failureCount: row.failure_count, createdAt: row.created_at, updatedAt: row.updated_at
  };
}

function searchPayload(ownerId: string, input: CreateSearchInput | UpdateSearchInput): Row {
  const payload: Row = { owner_id: ownerId };
  const mapping: Record<string, string> = {
    name: "name", query: "query", includeTerms: "include_terms", includeMode: "include_mode",
    excludeTerms: "exclude_terms", market: "market", enabled: "enabled", archived: "archived", color: "color", filters: "filters"
  };
  for (const [key, column] of Object.entries(mapping)) {
    const value = (input as Row)[key];
    if (value !== undefined) payload[column] = value;
  }
  return payload;
}

function mapCatalogItem(row: Row): CatalogItem & { id: string; firstSeenAt: string } {
  const metadata = row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
    ? row.metadata as Record<string, unknown>
    : {};
  const sellerRating = typeof metadata.sellerRating === "number" && metadata.sellerRating >= 0 && metadata.sellerRating <= 5
    ? metadata.sellerRating
    : undefined;
  const sellerReviewCount = typeof metadata.sellerReviewCount === "number" && metadata.sellerReviewCount >= 0
    ? metadata.sellerReviewCount
    : undefined;
  return {
    id: row.id, provider: row.provider, externalId: row.external_id, market: row.market, title: row.title,
    description: row.description ?? "", price: Number(row.price), currency: row.currency, url: row.url,
    images: row.images ?? [], brand: row.brand ?? undefined, size: row.size ?? undefined,
    condition: row.condition ?? undefined, color: row.color ?? undefined, sellerName: row.seller_name ?? undefined,
    sellerCountry: row.seller_country ?? undefined, sellerRating, sellerReviewCount,
    publishedAt: row.published_at, firstSeenAt: row.first_seen_at,
    mediaCacheAllowed: row.media_cache_allowed, metadata
  };
}

export class SupabaseRepository implements Repository {
  readonly kind = "supabase" as const;
  private client: SupabaseClient;

  constructor(url: string, serviceRoleKey: string) {
    this.client = createClient(url, serviceRoleKey, { auth: { persistSession: false, autoRefreshToken: false } });
  }

  async ensureAccount(id: string, email: string): Promise<Account> {
    const result = await this.client.from("profiles").upsert(
      { id, email: email.toLocaleLowerCase() },
      { onConflict: "id" }
    );
    if (result.error) throw new Error(`ensureAccount: ${result.error.message}`);
    const account = await this.getAccount(id);
    if (!account) throw new Error("ensureAccount: profile missing after upsert");
    return account;
  }

  async getAccount(id: string): Promise<Account | null> {
    const { data, error } = await this.client.from("profiles").select("id, email, is_admin").eq("id", id).maybeSingle();
    if (error) throw new Error(`getAccount: ${error.message}`);
    return data ? { id: data.id, email: data.email, isAdmin: data.is_admin } : null;
  }

  async createAccountSession(ownerId: string, tokenHash: string, expiresAt: string): Promise<void> {
    const result = await this.client.from("account_sessions").insert({ owner_id: ownerId, token_hash: tokenHash, expires_at: expiresAt });
    if (result.error) throw new Error(`createAccountSession: ${result.error.message}`);
  }

  async findAccountBySession(tokenHash: string): Promise<Account | null> {
    const { data, error } = await this.client.from("account_sessions").select("owner_id")
      .eq("token_hash", tokenHash).is("revoked_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
    if (error) throw new Error(`findAccountBySession: ${error.message}`);
    return data ? this.getAccount(data.owner_id) : null;
  }

  async revokeAccountSession(tokenHash: string): Promise<void> {
    const result = await this.client.from("account_sessions").update({ revoked_at: new Date().toISOString() })
      .eq("token_hash", tokenHash).is("revoked_at", null);
    if (result.error) throw new Error(`revokeAccountSession: ${result.error.message}`);
  }

  async listSearches(ownerId: string): Promise<SavedSearch[]> {
    const data = assertResult(await this.client.from("saved_searches").select("*").eq("owner_id", ownerId).eq("archived", false).order("created_at", { ascending: false }), "listSearches");
    return (data as Row[]).map(mapSearch);
  }

  async getSearch(ownerId: string, id: string): Promise<SavedSearch | null> {
    const { data, error } = await this.client.from("saved_searches").select("*").eq("owner_id", ownerId).eq("id", id).maybeSingle();
    if (error) throw new Error(`getSearch: ${error.message}`);
    return data ? mapSearch(data) : null;
  }

  async createSearch(ownerId: string, input: CreateSearchInput): Promise<SavedSearch> {
    const result = await this.client.from("saved_searches").insert({
      ...searchPayload(ownerId, input), provider: "vinted-playwright", next_poll_at: new Date().toISOString()
    }).select("*").single();
    if (result.error || !result.data) throw new Error(`createSearch: ${result.error?.message ?? "résultat vide"}`);
    return mapSearch(result.data);
  }

  async updateSearch(ownerId: string, id: string, input: UpdateSearchInput): Promise<SavedSearch | null> {
    const payload = searchPayload(ownerId, input);
    delete payload.owner_id;
    payload.updated_at = new Date().toISOString();
    if (input.enabled) payload.next_poll_at = new Date().toISOString();
    const { data, error } = await this.client.from("saved_searches").update(payload).eq("owner_id", ownerId).eq("id", id).select("*").maybeSingle();
    if (error) throw new Error(`updateSearch: ${error.message}`);
    return data ? mapSearch(data) : null;
  }

  async deleteSearch(ownerId: string, id: string): Promise<boolean> {
    const { data, error } = await this.client.from("saved_searches").delete()
      .eq("owner_id", ownerId).eq("id", id).select("id").maybeSingle();
    if (error) throw new Error(`deleteSearch: ${error.message}`);
    return Boolean(data);
  }

  async claimDueSearches(limit: number, pollIntervalSeconds: number): Promise<SavedSearch[]> {
    const data = assertResult(await this.client.rpc("claim_due_searches", { claim_limit: limit, lease_seconds: pollIntervalSeconds }), "claimDueSearches");
    return (data as Row[]).map(mapSearch);
  }

  async persistProviderItems(search: SavedSearch, items: CatalogItem[], baseline: boolean): Promise<PersistedItemResult[]> {
    const results: PersistedItemResult[] = [];
    const externalIds = [...new Set(items.map((item) => item.externalId))];
    const tombstones = externalIds.length
      ? assertResult(await this.client.from("item_tombstones").select("provider, market, external_id").in("external_id", externalIds), "findItemTombstones")
      : [];
    const tombstoneKeys = new Set((tombstones as Array<{ provider: string; market: string; external_id: string }>)
      .map((row) => `${row.provider}\u0000${row.market}\u0000${row.external_id}`));
    for (const item of items) {
      if (tombstoneKeys.has(`${item.provider}\u0000${item.market}\u0000${item.externalId}`)) continue;
      const { data: stored, error: storedError } = await this.client.from("items").select("images, metadata, seller_name")
        .eq("provider", item.provider).eq("market", item.market).eq("external_id", item.externalId).maybeSingle();
      if (storedError) throw new Error(`findStoredItem: ${storedError.message}`);
      const images = item.images.length ? item.images : (stored?.images ?? []);
      const itemRow = assertResult(await this.client.from("items").upsert({
        provider: item.provider, external_id: item.externalId, market: item.market, title: item.title,
        description: item.description, price: item.price, currency: item.currency, url: item.url, images,
        brand: item.brand, size: item.size, condition: item.condition, color: item.color, seller_name: item.sellerName ?? stored?.seller_name,
        seller_country: item.sellerCountry, published_at: item.publishedAt, media_cache_allowed: item.mediaCacheAllowed,
        metadata: {
          ...(stored?.metadata && typeof stored.metadata === "object" && !Array.isArray(stored.metadata) ? stored.metadata : {}),
          ...(item.metadata ?? {})
        }
      }, { onConflict: "provider,market,external_id" }).select("*").single(), "upsertItem") as Row;
      const { data: existing, error } = await this.client.from("search_matches").select("id").eq("search_id", search.id).eq("item_id", itemRow.id).maybeSingle();
      if (error) throw new Error(`findMatch: ${error.message}`);
      const qualifiesAsNew = !baseline && !existing && Boolean(search.baselineAt)
        && new Date(item.publishedAt).getTime() >= new Date(search.baselineAt!).getTime() - 120_000;
      if (!existing) {
        assertResult(await this.client.from("search_matches").insert({
          owner_id: search.ownerId, search_id: search.id, item_id: itemRow.id, is_new: qualifiesAsNew,
          is_read: baseline, is_baseline: baseline
        }).select("id").single(), "insertMatch");
      }
      results.push({ item: mapCatalogItem(itemRow), isNew: qualifiesAsNew });
    }
    return results;
  }

  async markPollSuccess(search: SavedSearch, record: PollRecord, pollIntervalSeconds: number, baselineAt?: string): Promise<void> {
    const nextPollAt = new Date(Date.now() + pollIntervalSeconds * 1000 + Math.round(Math.random() * 5_000)).toISOString();
    const payload: Row = { last_polled_at: record.completedAt, next_poll_at: nextPollAt, last_error: null, failure_count: 0, updated_at: record.completedAt };
    if (baselineAt) payload.baseline_at = baselineAt;
    const update = await this.client.from("saved_searches").update(payload).eq("id", search.id).eq("owner_id", search.ownerId);
    if (update.error) throw new Error(`markPollSuccess: ${update.error.message}`);
    await this.insertPollRecord(record);
  }

  async markPollFailure(search: SavedSearch, record: PollRecord): Promise<void> {
    const failures = search.failureCount + 1;
    const backoffMinutes = Math.min(15, 2 ** Math.min(4, failures - 1));
    const update = await this.client.from("saved_searches").update({
      failure_count: failures, last_error: record.error, next_poll_at: new Date(Date.now() + backoffMinutes * 60_000).toISOString()
    }).eq("id", search.id).eq("owner_id", search.ownerId);
    if (update.error) throw new Error(`markPollFailure: ${update.error.message}`);
    await this.insertPollRecord(record);
  }

  private async insertPollRecord(record: PollRecord): Promise<void> {
    const result = await this.client.from("poll_runs").insert({
      owner_id: record.ownerId, search_id: record.searchId, started_at: record.startedAt, completed_at: record.completedAt,
      success: record.success, item_count: record.itemCount, new_count: record.newCount, latency_ms: record.latencyMs,
      error: record.error
    });
    if (result.error) throw new Error(`insertPollRecord: ${result.error.message}`);
  }

  async getFeed(ownerId: string, options: { range: string; searchId?: string; cursor?: string; limit: number }): Promise<FeedPage> {
    // Both a legacy single-column FK and the account-safe composite FK exist.
    // PostgREST therefore requires the relationship hint to avoid an ambiguous embed.
    let query = this.client.from("search_matches").select(`
      item_id, first_seen_at, is_new, is_read,
      items!inner(*), saved_searches!search_matches_search_owner_fkey!inner(*)
    `).eq("owner_id", ownerId).eq("is_baseline", false).eq("saved_searches.archived", false).order("first_seen_at", { ascending: false }).limit(Math.min(200, options.limit * 4));
    if (options.searchId) query = query.eq("search_id", options.searchId);
    if (options.cursor) query = query.lt("first_seen_at", options.cursor);
    const now = Date.now();
    if (options.range === "today") {
      const start = new Date(); start.setHours(0, 0, 0, 0);
      query = query.gte("items.published_at", start.toISOString());
    } else if (options.range === "week") query = query.gte("items.published_at", new Date(now - 7 * 86_400_000).toISOString());
    const rows = assertResult(await query, "getFeed") as Row[];
    const byItem = new Map<string, FeedItem>();
    for (const row of rows) {
      const itemRow = Array.isArray(row.items) ? row.items[0] : row.items;
      const searchRow = Array.isArray(row.saved_searches) ? row.saved_searches[0] : row.saved_searches;
      if (!itemRow || !searchRow) continue;
      const item = mapCatalogItem(itemRow);
      if (!itemMatchesSearch(item, mapSearch(searchRow))) continue;
      const current = byItem.get(row.item_id);
      if (current) {
        current.searches.push({ id: searchRow.id, name: searchRow.name, color: searchRow.color });
        current.isRead = current.isRead && row.is_read;
        current.isNew = current.isNew || row.is_new;
      } else {
        byItem.set(row.item_id, {
          ...item, id: itemRow.id, firstSeenAt: item.firstSeenAt,
          isRead: row.is_read, isNew: row.is_new,
          searches: [{ id: searchRow.id, name: searchRow.name, color: searchRow.color }]
        });
      }
    }
    const items = [...byItem.values()].slice(0, options.limit);
    return { items, nextCursor: rows.length >= options.limit ? rows.at(-1)?.first_seen_at ?? null : null };
  }

  async getFeedItem(ownerId: string, itemId: string): Promise<FeedItem | null> {
    const page = await this.getFeed(ownerId, { range: "all", limit: 200 });
    return page.items.find((item) => item.id === itemId) ?? null;
  }

  async updateItemSellerDetails(ownerId: string, itemId: string, details: {
    sellerName?: string;
    sellerRating?: number;
    sellerReviewCount?: number;
    fetchedAt: string;
  }): Promise<FeedItem | null> {
    const item = await this.getFeedItem(ownerId, itemId);
    if (!item) return null;
    const metadata = {
      ...(item.metadata ?? {}),
      sellerRating: details.sellerRating,
      sellerReviewCount: details.sellerReviewCount,
      sellerDetailsFetchedAt: details.fetchedAt
    };
    const result = await this.client.from("items").update({
      seller_name: details.sellerName ?? item.sellerName,
      metadata
    }).eq("id", itemId);
    if (result.error) throw new Error(`updateItemSellerDetails: ${result.error.message}`);
    return {
      ...item,
      sellerName: details.sellerName ?? item.sellerName,
      sellerRating: details.sellerRating,
      sellerReviewCount: details.sellerReviewCount,
      metadata
    };
  }

  async updateItemImages(ownerId: string, itemId: string, images: ItemImage[], fetchedAt: string): Promise<FeedItem | null> {
    const item = await this.getFeedItem(ownerId, itemId);
    if (!item) return null;
    const resolvedImages = images.length >= item.images.length ? images : item.images;
    const metadata = { ...(item.metadata ?? {}), galleryFetchedAt: fetchedAt };
    const result = await this.client.from("items").update({
      images: resolvedImages,
      metadata
    }).eq("id", itemId);
    if (result.error) throw new Error(`updateItemImages: ${result.error.message}`);
    return { ...item, images: resolvedImages, metadata };
  }

  async markItemRead(ownerId: string, itemId: string, read: boolean): Promise<boolean> {
    const { data, error } = await this.client.from("search_matches").update({ is_read: read, ...(read ? { is_new: false } : {}) }).eq("owner_id", ownerId).eq("item_id", itemId).select("id");
    if (error) throw new Error(`markItemRead: ${error.message}`);
    return Boolean(data?.length);
  }

  async getSettings(ownerId: string): Promise<UserSettings> {
    const { data, error } = await this.client.from("user_settings").select("*").eq("owner_id", ownerId).maybeSingle();
    if (error) throw new Error(`getSettings: ${error.message}`);
    if (!data) return defaultSettings(ownerId);
    return {
      ownerId, pushDestination: data.push_destination, burstDetailLimit: data.burst_detail_limit,
      feedRetentionDays: data.feed_retention_days, offlineItemLimit: data.offline_item_limit,
      locale: data.locale, timezone: data.timezone
    };
  }

  async updateSettings(ownerId: string, input: Partial<UserSettings>): Promise<UserSettings> {
    const current = { ...(await this.getSettings(ownerId)), ...input, ownerId };
    const result = await this.client.from("user_settings").upsert({
      owner_id: ownerId, push_destination: current.pushDestination, burst_detail_limit: current.burstDetailLimit,
      feed_retention_days: current.feedRetentionDays, offline_item_limit: current.offlineItemLimit,
      locale: current.locale, timezone: current.timezone, updated_at: new Date().toISOString()
    }, { onConflict: "owner_id" });
    if (result.error) throw new Error(`updateSettings: ${result.error.message}`);
    return current;
  }

  async savePushSubscription(ownerId: string, subscription: PushSubscriptionInput): Promise<void> {
    const result = await this.client.from("push_subscriptions").upsert({
      owner_id: ownerId, endpoint: subscription.endpoint, expiration_time: subscription.expirationTime,
      p256dh: subscription.keys.p256dh, auth: subscription.keys.auth, user_agent: subscription.userAgent,
      last_seen_at: new Date().toISOString(), revoked_at: null
    }, { onConflict: "endpoint" });
    if (result.error) throw new Error(`savePushSubscription: ${result.error.message}`);
  }

  async deletePushSubscription(ownerId: string, endpoint: string): Promise<void> {
    const result = await this.client.from("push_subscriptions").delete().eq("owner_id", ownerId).eq("endpoint", endpoint);
    if (result.error) throw new Error(`deletePushSubscription: ${result.error.message}`);
  }

  async listPushSubscriptions(ownerId: string): Promise<PushSubscriptionRecord[]> {
    const data = assertResult(await this.client.from("push_subscriptions").select("*").eq("owner_id", ownerId).is("revoked_at", null), "listPushSubscriptions") as Row[];
    return data.map((row) => ({
      id: row.id, ownerId: row.owner_id, endpoint: row.endpoint, expirationTime: row.expiration_time,
      keys: { p256dh: row.p256dh, auth: row.auth }, userAgent: row.user_agent
    }));
  }

  async enqueueNotification(ownerId: string, dedupeKey: string, payload: NotificationPayload): Promise<void> {
    const result = await this.client.from("notification_outbox").upsert({ owner_id: ownerId, dedupe_key: dedupeKey, payload }, { onConflict: "dedupe_key", ignoreDuplicates: true });
    if (result.error) throw new Error(`enqueueNotification: ${result.error.message}`);
  }

  async claimNotifications(limit: number): Promise<NotificationJob[]> {
    const data = assertResult(await this.client.rpc("claim_notification_jobs", { claim_limit: limit }), "claimNotifications") as Row[];
    return data.map((row) => ({ id: row.id, ownerId: row.owner_id, payload: row.payload, attempts: row.attempts }));
  }

  async completeNotification(id: string): Promise<void> {
    const result = await this.client.from("notification_outbox").update({ status: "sent", sent_at: new Date().toISOString() }).eq("id", id);
    if (result.error) throw new Error(`completeNotification: ${result.error.message}`);
  }

  async failNotification(id: string, terminal: boolean, error: string): Promise<void> {
    const { data: current } = await this.client.from("notification_outbox").select("attempts").eq("id", id).single();
    const attempts = current?.attempts ?? 1;
    const result = await this.client.from("notification_outbox").update({
      status: terminal || attempts >= 5 ? "failed" : "pending", last_error: error,
      next_attempt_at: new Date(Date.now() + 2 ** attempts * 30_000).toISOString()
    }).eq("id", id);
    if (result.error) throw new Error(`failNotification: ${result.error.message}`);
  }

  async getWorkerStatus(provider: WorkerStatus["provider"], lastTickAt: string | null, ownerId?: string): Promise<WorkerStatus> {
    let searchesQuery = this.client.from("saved_searches").select("id", { count: "exact", head: true }).eq("enabled", true).eq("archived", false);
    let outboxQuery = this.client.from("notification_outbox").select("id", { count: "exact", head: true }).in("status", ["pending", "sending"]);
    let runsQuery = this.client.from("poll_runs").select("latency_ms").eq("success", true).order("completed_at", { ascending: false }).limit(100);
    if (ownerId) {
      searchesQuery = searchesQuery.eq("owner_id", ownerId);
      outboxQuery = outboxQuery.eq("owner_id", ownerId);
      runsQuery = runsQuery.eq("owner_id", ownerId);
    }
    const [searches, outbox, runs] = await Promise.all([searchesQuery, outboxQuery, runsQuery]);
    const latencies = (runs.data ?? []).map((row) => row.latency_ms as number).sort((a, b) => a - b);
    const percentile = (p: number) => latencies.length ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * p))] ?? null : null;
    return {
      running: true, provider, lastTickAt, activeSearches: searches.count ?? 0, outboxPending: outbox.count ?? 0,
      latencyP50Ms: percentile(0.5), latencyP95Ms: percentile(0.95)
    };
  }

  async cleanup(retentionDays: number): Promise<void> {
    const cutoff = new Date(Date.now() - retentionDays * 86_400_000).toISOString();
    while (true) {
      const expired = assertResult(await this.client.from("items")
        .select("id, provider, market, external_id")
        .lt("first_seen_at", cutoff)
        .limit(500), "findExpiredItems") as Array<{ id: string; provider: string; market: string; external_id: string }>;
      if (!expired.length) break;
      const tombstones = await this.client.from("item_tombstones").upsert(expired.map((item) => ({
        provider: item.provider,
        market: item.market,
        external_id: item.external_id
      })), { onConflict: "provider,market,external_id" });
      if (tombstones.error) throw new Error(`cleanupTombstones: ${tombstones.error.message}`);
      const items = await this.client.from("items").delete().in("id", expired.map((item) => item.id));
      if (items.error) throw new Error(`cleanup: ${items.error.message}`);
    }
    const [pollRuns, outbox, sessions] = await Promise.all([
      this.client.from("poll_runs").delete().lt("completed_at", cutoff),
      this.client.from("notification_outbox").delete().in("status", ["sent", "failed"]).lt("created_at", cutoff),
      this.client.from("account_sessions").delete().or(`expires_at.lte.${new Date().toISOString()},revoked_at.not.is.null`)
    ]);
    if (pollRuns.error) throw new Error(`cleanupPollRuns: ${pollRuns.error.message}`);
    if (outbox.error) throw new Error(`cleanupOutbox: ${outbox.error.message}`);
    if (sessions.error) throw new Error(`cleanupSessions: ${sessions.error.message}`);
  }
}
