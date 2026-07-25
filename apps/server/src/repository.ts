import type {
  CatalogItem,
  CreateSearchInput,
  FeedPage,
  ItemImage,
  PushSubscriptionInput,
  SavedSearch,
  UpdateSearchInput,
  UserSettings,
  WorkerStatus
} from "@pga/contracts";

export interface PersistedItemResult {
  item: CatalogItem & { id: string; firstSeenAt: string };
  isNew: boolean;
}

export interface NotificationPayload {
  title: string;
  body: string;
  navigate: string;
  icon: string;
  badge: number;
  image?: string;
  tag: string;
  itemId?: string;
}

export interface NotificationJob {
  id: string;
  ownerId: string;
  payload: NotificationPayload;
  attempts: number;
}

export interface PushSubscriptionRecord extends PushSubscriptionInput {
  id: string;
  ownerId: string;
}

export interface PollRecord {
  ownerId: string;
  searchId: string;
  startedAt: string;
  completedAt: string;
  success: boolean;
  itemCount: number;
  newCount: number;
  latencyMs: number;
  error?: string;
}

export interface Account {
  id: string;
  email: string;
  isAdmin: boolean;
}

export interface Repository {
  readonly kind: "memory" | "supabase";
  ensureAccount(id: string, email: string): Promise<Account>;
  getAccount(id: string): Promise<Account | null>;
  createAccountSession(ownerId: string, tokenHash: string, expiresAt: string): Promise<void>;
  findAccountBySession(tokenHash: string): Promise<Account | null>;
  revokeAccountSession(tokenHash: string): Promise<void>;
  listSearches(ownerId: string): Promise<SavedSearch[]>;
  getSearch(ownerId: string, id: string): Promise<SavedSearch | null>;
  createSearch(ownerId: string, input: CreateSearchInput, pollIntervalSeconds: number): Promise<SavedSearch>;
  updateSearch(ownerId: string, id: string, input: UpdateSearchInput, pollIntervalSeconds: number): Promise<SavedSearch | null>;
  archiveSearch(ownerId: string, id: string): Promise<boolean>;
  claimDueSearches(limit: number, pollIntervalSeconds: number): Promise<SavedSearch[]>;
  persistProviderItems(search: SavedSearch, items: CatalogItem[], baseline: boolean): Promise<PersistedItemResult[]>;
  markPollSuccess(search: SavedSearch, record: PollRecord, pollIntervalSeconds: number, baselineAt?: string): Promise<void>;
  markPollFailure(search: SavedSearch, record: PollRecord): Promise<void>;
  getFeed(ownerId: string, options: { range: string; searchId?: string; cursor?: string; limit: number }): Promise<FeedPage>;
  getFeedItem(ownerId: string, itemId: string): Promise<FeedPage["items"][number] | null>;
  updateItemSellerDetails(ownerId: string, itemId: string, details: {
    sellerName?: string;
    sellerRating?: number;
    sellerReviewCount?: number;
    fetchedAt: string;
  }): Promise<FeedPage["items"][number] | null>;
  updateItemImages(ownerId: string, itemId: string, images: ItemImage[], fetchedAt: string): Promise<FeedPage["items"][number] | null>;
  markItemRead(ownerId: string, itemId: string, read: boolean): Promise<boolean>;
  getSettings(ownerId: string): Promise<UserSettings>;
  updateSettings(ownerId: string, input: Partial<UserSettings>): Promise<UserSettings>;
  savePushSubscription(ownerId: string, subscription: PushSubscriptionInput): Promise<void>;
  deletePushSubscription(ownerId: string, endpoint: string): Promise<void>;
  listPushSubscriptions(ownerId: string): Promise<PushSubscriptionRecord[]>;
  enqueueNotification(ownerId: string, dedupeKey: string, payload: NotificationPayload): Promise<void>;
  claimNotifications(limit: number): Promise<NotificationJob[]>;
  completeNotification(id: string): Promise<void>;
  failNotification(id: string, terminal: boolean, error: string): Promise<void>;
  getWorkerStatus(providerStatus: WorkerStatus["provider"], lastTickAt: string | null, ownerId?: string): Promise<WorkerStatus>;
  cleanup(retentionDays: number): Promise<void>;
}

export const defaultSettings = (ownerId: string): UserSettings => ({
  ownerId,
  pushDestination: "guardian",
  burstDetailLimit: 3,
  feedRetentionDays: 7,
  offlineItemLimit: 500,
  locale: "fr-FR",
  timezone: "Europe/Paris"
});
