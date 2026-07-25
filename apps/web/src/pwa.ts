import type { PushSubscriptionInput } from "@pga/contracts";
import { apiFetch, jsonBody } from "./api";

export function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || window.matchMedia("(display-mode: fullscreen)").matches || navigator.standalone === true;
}

/**
 * Installed iOS web apps can keep a stale visual viewport after being resumed.
 * Re-applying the viewport meta value makes WebKit rebuild the fixed-position
 * containing block, so bottom controls return to the device safe area.
 */
export function installStandaloneViewportRecovery(): () => void {
  if (!isStandalone()) return () => undefined;

  const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!viewport) return () => undefined;

  const configuredViewport = viewport.content;
  const resetViewport = configuredViewport
    .split(",")
    .map((part) => part.trim())
    .filter((part) => !part.startsWith("viewport-fit="))
    .join(", ");
  let recoveryTimer: number | undefined;
  let restoreFrame: number | undefined;

  const recover = () => {
    if (document.visibilityState === "hidden") return;
    window.clearTimeout(recoveryTimer);
    recoveryTimer = window.setTimeout(() => {
      viewport.content = resetViewport;
      // Force WebKit to consume the temporary value before restoring cover mode.
      void document.documentElement.getBoundingClientRect();
      restoreFrame = window.requestAnimationFrame(() => {
        viewport.content = configuredViewport;
        void document.documentElement.getBoundingClientRect();
      });
    }, 50);
  };

  const onVisibilityChange = () => {
    if (document.visibilityState === "visible") recover();
  };
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) recover();
  };

  document.addEventListener("visibilitychange", onVisibilityChange);
  window.addEventListener("pageshow", onPageShow);
  window.addEventListener("orientationchange", recover);

  return () => {
    document.removeEventListener("visibilitychange", onVisibilityChange);
    window.removeEventListener("pageshow", onPageShow);
    window.removeEventListener("orientationchange", recover);
    window.clearTimeout(recoveryTimer);
    if (restoreFrame !== undefined) window.cancelAnimationFrame(restoreFrame);
    viewport.content = configuredViewport;
  };
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  return Uint8Array.from([...rawData].map((character) => character.charCodeAt(0))) as Uint8Array<ArrayBuffer>;
}

export async function getPushSubscription(): Promise<PushSubscription | null> {
  if (!("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.ready;
  return registration.pushManager.getSubscription();
}

export async function syncExistingPushSubscription(): Promise<void> {
  const subscription = await getPushSubscription();
  if (!subscription) return;
  const json = subscription.toJSON();
  await apiFetch("/api/push-subscriptions", {
    method: "POST",
    ...jsonBody({
      endpoint: subscription.endpoint,
      expirationTime: subscription.expirationTime,
      keys: json.keys
    })
  });
}

export async function enablePush(vapidPublicKey: string): Promise<PushSubscription> {
  if (!isStandalone()) throw new Error("Installez d’abord VintBot sur l’écran d’accueil.");
  if (!("PushManager" in window) || !("serviceWorker" in navigator)) throw new Error("Web Push n’est pas disponible sur cet appareil.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("La permission de notification n’a pas été accordée.");
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) });
  const json = subscription.toJSON();
  await apiFetch("/api/push-subscriptions", {
    method: "POST",
    ...jsonBody({ endpoint: subscription.endpoint, expirationTime: subscription.expirationTime, keys: json.keys })
  });
  return subscription;
}

export async function disablePush(): Promise<void> {
  const subscription = await getPushSubscription();
  if (!subscription) return;
  await apiFetch("/api/push-subscriptions", { method: "DELETE", ...jsonBody({ endpoint: subscription.endpoint }) });
  await subscription.unsubscribe();
}
