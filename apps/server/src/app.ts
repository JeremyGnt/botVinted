import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createCatalogProvider, type CatalogProvider } from "@pga/catalog-provider";
import {
  createSearchSchema,
  updateSearchSchema,
  type PublicConfig,
  type PushSubscriptionInput,
  type UserSettings
} from "@pga/contracts";
import { Elysia } from "elysia";
import { z } from "zod";
import { loadConfig, type AppConfig } from "./config";
import { logger } from "./logger";
import {
  clearOwnerSessionCookie,
  createOwnerSessionToken,
  hashOwnerSessionToken,
  OWNER_SESSION_COOKIE,
  OWNER_SESSION_MAX_AGE_SECONDS,
  ownerSessionCookie,
  readCookie,
  verifyOwnerAccessCode
} from "./owner-session";
import { PushService } from "./push-service";
import type { Repository } from "./repository";
import { SupabaseRepository } from "./supabase-repository";
import { PollingWorker } from "./worker";

class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

interface AppDependencies {
  config?: AppConfig;
  repository?: Repository;
  provider?: CatalogProvider;
  startWorker?: boolean;
}

const pushSubscriptionSchema = z.object({
  endpoint: z.string().url().startsWith("https://"),
  expirationTime: z.number().nullable(),
  keys: z.object({ p256dh: z.string().min(20), auth: z.string().min(8) }),
  userAgent: z.string().max(500).optional()
});

const settingsSchema = z.object({
  pushDestination: z.enum(["guardian", "vinted"]).optional(),
  burstDetailLimit: z.number().int().min(0).max(3).optional(),
  feedRetentionDays: z.number().int().min(7).max(365).optional(),
  offlineItemLimit: z.number().int().min(50).max(1000).optional(),
  locale: z.string().min(2).max(20).optional(),
  timezone: z.string().min(3).max(80).optional()
});

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new HttpError(400, "VALIDATION_ERROR", "Les données envoyées sont invalides", result.error.flatten());
  return result.data;
}

function buildRepository(config: AppConfig): Repository {
  if (!config.supabaseUrl || !config.supabaseSecretKey) throw new Error("SUPABASE_URL et SUPABASE_SECRET_KEY sont requis");
  return new SupabaseRepository(config.supabaseUrl, config.supabaseSecretKey);
}

function validateProductionAccess(config: AppConfig): void {
  if (!z.string().uuid().safeParse(config.ownerId).success) throw new Error("OWNER_ID doit contenir l’identifiant UUID du propriétaire");
  if (!/^[a-f0-9]{64}$/i.test(config.ownerAccessCodeHash)) throw new Error("OWNER_ACCESS_CODE_HASH doit être un SHA-256 hexadécimal");
}

export function createApp(dependencies: AppDependencies = {}) {
  const config = dependencies.config ?? loadConfig();
  validateProductionAccess(config);
  const repository = dependencies.repository ?? buildRepository(config);
  const provider = dependencies.provider ?? createCatalogProvider();
  const push = new PushService(repository, config);
  const worker = new PollingWorker(repository, provider, push, config);
  const rateLimits = new Map<string, { count: number; resetAt: number }>();
  const production = process.env.NODE_ENV === "production";

  async function hasOwnerSession(request: Request): Promise<boolean> {
    const token = readCookie(request, OWNER_SESSION_COOKIE);
    if (!token) return false;
    return repository.hasOwnerSession(config.ownerId, hashOwnerSessionToken(token));
  }

  async function ownerId(request: Request): Promise<string> {
    if (!await hasOwnerSession(request)) throw new HttpError(401, "AUTH_REQUIRED", "Code propriétaire requis");
    return config.ownerId;
  }

  function verifyOrigin(request: Request): void {
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return;
    const origin = request.headers.get("origin");
    if (!origin || (origin !== config.appUrl && origin !== config.serverUrl)) throw new HttpError(403, "INVALID_ORIGIN", "Origine de requête refusée");
  }

  function rateLimit(request: Request, key: string, max: number, windowMs: number): void {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
    const mapKey = `${key}:${ip}`;
    const now = Date.now();
    const current = rateLimits.get(mapKey);
    if (!current || current.resetAt <= now) {
      rateLimits.set(mapKey, { count: 1, resetAt: now + windowMs });
      return;
    }
    if (current.count >= max) throw new HttpError(429, "RATE_LIMITED", "Trop de tentatives, réessayez dans un instant");
    current.count += 1;
  }

  const app = new Elysia({ name: "pga-guardian" })
    .onRequest(({ request }) => verifyOrigin(request))
    .onAfterHandle(({ set }) => {
      set.headers["x-content-type-options"] = "nosniff";
      set.headers["referrer-policy"] = "strict-origin-when-cross-origin";
      set.headers["permissions-policy"] = "camera=(), microphone=(), geolocation=(), payment=()";
      set.headers["content-security-policy"] = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https://*.push.apple.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'";
      if (process.env.NODE_ENV === "production") set.headers["strict-transport-security"] = "max-age=31536000; includeSubDomains";
    })
    .onError(({ error, set, code }) => {
      if (error instanceof HttpError) {
        set.status = error.status;
        return { error: { code: error.code, message: error.message, details: error.details } };
      }
      logger.error("request_failed", { code, message: error instanceof Error ? error.message : String(error) });
      set.status = 500;
      return { error: { code: "INTERNAL_ERROR", message: "Une erreur interne est survenue" } };
    })
    .get("/health/live", () => ({ ok: true, timestamp: new Date().toISOString() }))
    .get("/health/ready", async ({ set }) => {
      const health = await provider.healthCheck();
      if (!health.ok) set.status = 503;
      return { ok: health.ok, repository: repository.kind, provider: health };
    })
    .get("/api/config", (): PublicConfig => ({
      appUrl: config.appUrl,
      vapidPublicKey: config.vapidPublicKey || null,
      pollIntervalSeconds: config.pollIntervalSeconds
    }))
    .get("/api/auth/session", async ({ request, set }) => {
      set.headers["cache-control"] = "no-store";
      return { authenticated: await hasOwnerSession(request) };
    })
    .post("/api/auth/session", async ({ request, body, set }) => {
      rateLimit(request, "owner-unlock", 5, 15 * 60_000);
      const code = parse(z.object({ code: z.string().min(12).max(128) }), body).code;
      if (!verifyOwnerAccessCode(code, config.ownerAccessCodeHash)) {
        throw new HttpError(401, "INVALID_ACCESS_CODE", "Code propriétaire incorrect");
      }
      const token = createOwnerSessionToken();
      await repository.createOwnerSession(
        config.ownerId,
        hashOwnerSessionToken(token),
        new Date(Date.now() + OWNER_SESSION_MAX_AGE_SECONDS * 1_000).toISOString()
      );
      set.headers["set-cookie"] = ownerSessionCookie(token, production);
      set.headers["cache-control"] = "no-store";
      return { authenticated: true };
    })
    .delete("/api/auth/session", async ({ request, set }) => {
      const token = readCookie(request, OWNER_SESSION_COOKIE);
      if (token) await repository.revokeOwnerSession(config.ownerId, hashOwnerSessionToken(token));
      set.headers["set-cookie"] = clearOwnerSessionCookie(production);
      set.headers["cache-control"] = "no-store";
      return { authenticated: false };
    })
    .get("/api/filter-definitions", async ({ request }) => {
      await ownerId(request);
      return provider.getFilterDefinitions("FR");
    })
    .get("/api/brands", async ({ request, query }) => {
      await ownerId(request);
      rateLimit(request, "brand-search", 60, 60_000);
      const keyword = parse(z.object({ q: z.string().trim().max(80) }), query).q;
      return provider.searchBrands("FR", keyword);
    })
    .get("/api/searches", async ({ request }) => repository.listSearches(await ownerId(request)))
    .post("/api/searches", async ({ request, body, set }) => {
      const owner = await ownerId(request);
      const created = await repository.createSearch(owner, parse(createSearchSchema, body), config.pollIntervalSeconds);
      set.status = 201;
      return created;
    })
    .patch("/api/searches/:id", async ({ request, body, params }) => {
      const updated = await repository.updateSearch(await ownerId(request), params.id, parse(updateSearchSchema, body), config.pollIntervalSeconds);
      if (!updated) throw new HttpError(404, "SEARCH_NOT_FOUND", "Recherche introuvable");
      return updated;
    })
    .delete("/api/searches/:id", async ({ request, params, set }) => {
      if (!await repository.archiveSearch(await ownerId(request), params.id)) throw new HttpError(404, "SEARCH_NOT_FOUND", "Recherche introuvable");
      set.status = 204;
      return null;
    })
    .post("/api/searches/:id/run", async ({ request, params }) => {
      rateLimit(request, "manual-run", 6, 60_000);
      if (!await worker.runSearchById(await ownerId(request), params.id)) throw new HttpError(404, "SEARCH_NOT_FOUND", "Recherche introuvable");
      return { ok: true };
    })
    .get("/api/feed", async ({ request, query }) => {
      const range = ["today", "week", "all"].includes(query.range ?? "") ? query.range! : "today";
      const limit = Math.min(50, Math.max(1, Number(query.limit ?? 20)));
      return repository.getFeed(await ownerId(request), { range, searchId: query.searchId, cursor: query.cursor, limit });
    })
    .get("/api/items/:id", async ({ request, params }) => {
      const item = await repository.getFeedItem(await ownerId(request), params.id);
      if (!item) throw new HttpError(404, "ITEM_NOT_FOUND", "Annonce introuvable");
      return item;
    })
    .get("/api/items/:id/gallery", async ({ request, params }) => {
      const owner = await ownerId(request);
      const item = await repository.getFeedItem(owner, params.id);
      if (!item) throw new HttpError(404, "ITEM_NOT_FOUND", "Annonce introuvable");
      const fetchedAt = typeof item.metadata?.galleryFetchedAt === "string"
        ? new Date(item.metadata.galleryFetchedAt).getTime()
        : 0;
      if (!provider.getItemImages || fetchedAt > Date.now() - 24 * 60 * 60_000) {
        return { images: item.images };
      }
      rateLimit(request, "item-gallery", 30, 60_000);
      try {
        const images = await provider.getItemImages(item.url, item.title);
        const updated = await repository.updateItemImages(owner, params.id, images, new Date().toISOString());
        return { images: updated?.images ?? item.images };
      } catch (error) {
        logger.warn("item_gallery_fetch_failed", {
          itemId: params.id,
          message: error instanceof Error ? error.message : String(error)
        });
        throw new HttpError(502, "GALLERY_UNAVAILABLE", "La galerie de l’annonce est momentanément indisponible");
      }
    })
    .get("/api/items/:id/seller", async ({ request, params }) => {
      const owner = await ownerId(request);
      const item = await repository.getFeedItem(owner, params.id);
      if (!item) throw new HttpError(404, "ITEM_NOT_FOUND", "Annonce introuvable");
      const fetchedAt = typeof item.metadata?.sellerDetailsFetchedAt === "string"
        ? new Date(item.metadata.sellerDetailsFetchedAt).getTime()
        : 0;
      if (!provider.getItemSellerDetails || fetchedAt > Date.now() - 6 * 60 * 60_000) {
        return {
          sellerName: item.sellerName,
          sellerRating: item.sellerRating,
          sellerReviewCount: item.sellerReviewCount
        };
      }
      rateLimit(request, "item-seller", 30, 60_000);
      try {
        const details = await provider.getItemSellerDetails(item.url);
        const updated = await repository.updateItemSellerDetails(owner, params.id, {
          ...details,
          fetchedAt: new Date().toISOString()
        });
        return {
          sellerName: updated?.sellerName,
          sellerRating: updated?.sellerRating,
          sellerReviewCount: updated?.sellerReviewCount
        };
      } catch (error) {
        logger.warn("item_seller_fetch_failed", {
          itemId: params.id,
          message: error instanceof Error ? error.message : String(error)
        });
        return {
          sellerName: item.sellerName,
          sellerRating: item.sellerRating,
          sellerReviewCount: item.sellerReviewCount
        };
      }
    })
    .post("/api/items/:id/read", async ({ request, body, params }) => {
      const read = parse(z.object({ read: z.boolean() }), body).read;
      if (!await repository.markItemRead(await ownerId(request), params.id, read)) throw new HttpError(404, "ITEM_NOT_FOUND", "Annonce introuvable");
      return { ok: true, read };
    })
    .get("/api/settings", async ({ request }) => repository.getSettings(await ownerId(request)))
    .patch("/api/settings", async ({ request, body }) => repository.updateSettings(await ownerId(request), parse(settingsSchema, body) as Partial<UserSettings>))
    .post("/api/push-subscriptions", async ({ request, body, set }) => {
      const owner = await ownerId(request);
      const subscription = parse(pushSubscriptionSchema, body) as PushSubscriptionInput;
      subscription.userAgent = request.headers.get("user-agent") ?? undefined;
      await repository.savePushSubscription(owner, subscription);
      set.status = 201;
      return { ok: true };
    })
    .delete("/api/push-subscriptions", async ({ request, body, set }) => {
      const endpoint = parse(z.object({ endpoint: z.string().url() }), body).endpoint;
      await repository.deletePushSubscription(await ownerId(request), endpoint);
      set.status = 204;
      return null;
    })
    .post("/api/push/test", async ({ request }) => {
      rateLimit(request, "push-test", 3, 60_000);
      const owner = await ownerId(request);
      if (!push.isConfigured()) throw new HttpError(503, "PUSH_NOT_CONFIGURED", "Les clés VAPID ne sont pas configurées");
      const result = await push.sendToOwner(owner, {
        title: "VintBot veille sur vos recherches",
        body: "Les notifications fonctionnent, même lorsque la PWA est fermée.",
        navigate: "/?source=test-push", icon: "/icons/vintbot-solid-192.png", badge: 1, tag: "pga-test"
      });
      return { ok: true, ...result };
    })
    .get("/api/status", async ({ request }) => {
      await ownerId(request);
      return worker.status();
    });

  const webDist = resolve(dirname(fileURLToPath(import.meta.url)), "../../web/dist");
  if (existsSync(webDist)) {
    const mimeTypes: Record<string, string> = {
      ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
      ".json": "application/json; charset=utf-8", ".webmanifest": "application/manifest+json; charset=utf-8",
      ".png": "image/png", ".svg": "image/svg+xml; charset=utf-8", ".woff2": "font/woff2", ".map": "application/json"
    };
    app.get("/*", ({ request, set }) => {
      const pathname = decodeURIComponent(new URL(request.url).pathname);
      const relativePath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      if (relativePath.split(/[\\/]/).includes("..")) throw new HttpError(400, "INVALID_PATH", "Chemin invalide");
      const candidate = resolve(webDist, relativePath);
      const insideDist = candidate.startsWith(webDist);
      const isFile = insideDist && existsSync(candidate) && statSync(candidate).isFile();
      if (isFile) {
        const extension = extname(candidate).toLocaleLowerCase();
        set.headers["content-type"] = mimeTypes[extension] ?? "application/octet-stream";
        set.headers["cache-control"] = pathname.startsWith("/assets/") || pathname.startsWith("/icons/") || pathname.startsWith("/splash/")
          ? "public, max-age=31536000, immutable"
          : "no-cache";
        return readFileSync(candidate);
      }
      if (extname(pathname)) throw new HttpError(404, "ASSET_NOT_FOUND", "Ressource introuvable");
      set.headers["content-type"] = "text/html; charset=utf-8";
      set.headers["cache-control"] = "no-cache";
      return readFileSync(resolve(webDist, "index.html"));
    });
  } else {
    app.get("/", () => ({ name: "VintBot API", devApp: config.appUrl, repository: repository.kind }));
  }

  if (dependencies.startWorker !== false) worker.start();
  return { app, worker, repository, provider, push, config };
}
