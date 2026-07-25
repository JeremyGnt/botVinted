/// <reference lib="webworker" />
import { clientsClaim } from "workbox-core";
import { ExpirationPlugin } from "workbox-expiration";
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { CacheFirst, NetworkFirst } from "workbox-strategies";
import { CacheableResponsePlugin } from "workbox-cacheable-response";

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<unknown> };

clientsClaim();
self.skipWaiting();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

const offlineIndex = createHandlerBoundToURL("index.html");

// Always prefer the deployed HTML. Serving a stale precached index can make a
// desktop client request JavaScript chunks that were removed by a newer build,
// which presents as a blank page. The precached index remains the offline fallback.
registerRoute(new NavigationRoute(async ({ event }) => {
  try {
    const response = await fetch(event.request);
    if (response.ok) return response;
  } catch {
    // The offline fallback below keeps the installed PWA usable without a network.
  }
  return offlineIndex({ event });
}, { denylist: [/^\/api\//, /^\/health\//] }));

registerRoute(
  ({ request, url }) => request.method === "GET" && (url.pathname.startsWith("/api/feed") || url.pathname.startsWith("/api/items/")),
  new NetworkFirst({
    cacheName: "vintbot-private-feed-v2",
    networkTimeoutSeconds: 4,
    plugins: [
      {
        cacheKeyWillBeUsed: async ({ request }) => {
          const accountId = request.headers.get("x-vintbot-account") ?? "anonymous";
          const cacheUrl = new URL(request.url);
          cacheUrl.searchParams.set("__vintbot_account", accountId);
          return cacheUrl.toString();
        }
      },
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 80, maxAgeSeconds: 7 * 86_400, purgeOnQuotaError: true })
    ]
  })
);

registerRoute(
  // Images Vinted are third-party, signed/lazy CDN resources. Let the browser
  // load them directly: CacheFirst throws when their network response is absent,
  // which was surfacing as unhandled Workbox errors and blank feed images.
  ({ request, url }) => request.destination === "image" && url.origin === self.location.origin,
  new CacheFirst({
    cacheName: "pga-app-images-v1",
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 750, maxAgeSeconds: 120 * 86_400, purgeOnQuotaError: true })
    ]
  })
);

registerRoute(
  ({ url }) => url.pathname.startsWith("/icons/") || url.pathname.startsWith("/splash/"),
  new CacheFirst({ cacheName: "pga-brand-assets-v1", plugins: [new ExpirationPlugin({ maxEntries: 30, maxAgeSeconds: 365 * 86_400 })] })
);

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") void self.skipWaiting();
});

self.addEventListener("push", (event: PushEvent) => {
  let raw: Record<string, any> = {};
  try { raw = event.data?.json() ?? {}; } catch { raw = { notification: { title: "VintBot", body: event.data?.text() ?? "Nouvelle annonce détectée" } }; }
  const notification = raw.notification ?? raw;
  const title = notification.title || "VintBot";
  const navigate = notification.navigate || notification.data?.navigate || "/";
  const badgeCount = Number(notification.app_badge || 1);
  const options: NotificationOptions & { image?: string; actions?: Array<{ action: string; title: string }> } = {
    body: notification.body,
    icon: notification.icon || "/icons/vintbot-solid-192.png",
    badge: "/icons/vintbot-solid-192.png",
    image: notification.image,
    tag: notification.tag,
    renotify: Boolean(notification.tag),
    data: { ...(notification.data ?? {}), navigate },
    actions: [{ action: "view", title: "Voir l’article" }]
  };
  event.waitUntil(Promise.all([
    self.registration.showNotification(title, options),
    "setAppBadge" in self.navigator ? (self.navigator as unknown as { setAppBadge: (count: number) => Promise<void> }).setAppBadge(badgeCount) : Promise.resolve()
  ]));
});

self.addEventListener("notificationclick", (event: NotificationEvent) => {
  event.notification.close();
  const navigate = new URL(event.notification.data?.navigate || "/", self.location.origin).toString();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const sameOrigin = windows.find((client) => new URL(client.url).origin === self.location.origin) as WindowClient | undefined;
    if (sameOrigin) {
      await sameOrigin.navigate(navigate);
      await sameOrigin.focus();
      return;
    }
    await self.clients.openWindow(navigate);
  })());
});
