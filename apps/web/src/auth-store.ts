import type { AccountSessionStatus, AccountSummary, PublicConfig } from "@pga/contracts";
import { create } from "zustand";

const CACHE_ACCOUNT_KEY = "vintbot-cache-account-id";
const PRIVATE_CACHE_NAMES = ["pga-private-feed-v1", "vintbot-private-feed-v2"];

interface AuthState {
  initialized: boolean;
  loading: boolean;
  config: PublicConfig | null;
  authenticated: boolean;
  account: AccountSummary | null;
  error: string | null;
  notice: string | null;
  initialize: (config: PublicConfig) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, passwordConfirmation: string) => Promise<void>;
  unlockAdmin: (code: string) => Promise<void>;
  clearFeedback: () => void;
  signOut: () => Promise<void>;
}

function cachedAccountId(): string | null {
  try {
    return window.localStorage.getItem(CACHE_ACCOUNT_KEY);
  } catch {
    return null;
  }
}

function rememberAccount(id: string | null): void {
  try {
    if (id) window.localStorage.setItem(CACHE_ACCOUNT_KEY, id);
    else window.localStorage.removeItem(CACHE_ACCOUNT_KEY);
  } catch {
    // Safari private browsing can deny local storage writes.
  }
}

async function clearPrivateStorage(): Promise<void> {
  await Promise.all([
    "caches" in window
      ? Promise.all(PRIVATE_CACHE_NAMES.map((name) => caches.delete(name)))
      : Promise.resolve(),
    new Promise<void>((resolve) => {
      const request = indexedDB.deleteDatabase("keyval-store");
      request.onsuccess = request.onerror = request.onblocked = () => resolve();
    })
  ]);
}

async function authRequest(path: string, payload: unknown): Promise<{
  authenticated: boolean;
  account: AccountSummary | null;
  requiresEmailConfirmation?: boolean;
}> {
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify(payload)
  });
  const body = await response.json().catch(() => null) as {
    authenticated?: boolean;
    account?: AccountSummary | null;
    requiresEmailConfirmation?: boolean;
    error?: { message?: string };
  } | null;
  if (!response.ok) throw new Error(body?.error?.message ?? "Connexion impossible");
  return {
    authenticated: Boolean(body?.authenticated),
    account: body?.account ?? null,
    requiresEmailConfirmation: body?.requiresEmailConfirmation
  };
}

async function completeSignIn(account: AccountSummary): Promise<never> {
  await clearPrivateStorage();
  rememberAccount(account.id);
  window.location.reload();
  return new Promise<never>(() => undefined);
}

export const useAuthStore = create<AuthState>((set, get) => ({
  initialized: false,
  loading: false,
  config: null,
  authenticated: false,
  account: null,
  error: null,
  notice: null,

  initialize: async (config) => {
    if (get().initialized && get().config) return;
    try {
      const response = await fetch("/api/auth/session", {
        credentials: "same-origin",
        headers: { accept: "application/json" },
        cache: "no-store"
      });
      if (!response.ok) throw new Error("Session indisponible");
      const status = await response.json() as AccountSessionStatus;
      const previousAccountId = cachedAccountId();
      if (status.authenticated && status.account) {
        if (previousAccountId && previousAccountId !== status.account.id) {
          await clearPrivateStorage();
        }
        rememberAccount(status.account.id);
      } else if (previousAccountId) {
        await clearPrivateStorage();
        rememberAccount(null);
      }
      set({
        config,
        initialized: true,
        authenticated: status.authenticated,
        account: status.account,
        error: null
      });
    } catch {
      set({
        config,
        initialized: true,
        authenticated: false,
        account: null,
        error: "VintBot n’a pas pu joindre le serveur. Réessayez dans un instant."
      });
    }
  },

  signIn: async (email, password) => {
    set({ loading: true, error: null, notice: null });
    try {
      const result = await authRequest("/api/auth/session", { email: email.trim(), password });
      if (!result.authenticated || !result.account) throw new Error("Connexion impossible");
      await completeSignIn(result.account);
    } catch (error) {
      set({ loading: false, authenticated: false, account: null, error: error instanceof Error ? error.message : "Connexion impossible" });
    }
  },

  signUp: async (email, password, passwordConfirmation) => {
    set({ loading: true, error: null, notice: null });
    try {
      const result = await authRequest("/api/auth/register", {
        email: email.trim(),
        password,
        passwordConfirmation
      });
      if (result.authenticated && result.account) await completeSignIn(result.account);
      set({
        loading: false,
        authenticated: false,
        account: null,
        notice: result.requiresEmailConfirmation
          ? "Compte créé. Ouvrez l’e-mail de confirmation, puis revenez vous connecter."
          : "Compte créé. Vous pouvez maintenant vous connecter."
      });
    } catch (error) {
      set({ loading: false, authenticated: false, account: null, error: error instanceof Error ? error.message : "Inscription impossible" });
    }
  },

  unlockAdmin: async (code) => {
    set({ loading: true, error: null, notice: null });
    try {
      const result = await authRequest("/api/auth/session", { code });
      if (!result.authenticated || !result.account) throw new Error("Code administrateur incorrect");
      await completeSignIn(result.account);
    } catch (error) {
      set({ loading: false, authenticated: false, account: null, error: error instanceof Error ? error.message : "Accès impossible" });
    }
  },

  clearFeedback: () => set({ error: null, notice: null }),

  signOut: async () => {
    try {
      if ("serviceWorker" in navigator) {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) {
          await fetch("/api/push-subscriptions", {
            method: "DELETE",
            credentials: "same-origin",
            headers: { accept: "application/json", "content-type": "application/json" },
            body: JSON.stringify({ endpoint: subscription.endpoint })
          }).catch(() => undefined);
          await subscription.unsubscribe().catch(() => false);
        }
      }
    } finally {
      await fetch("/api/auth/session", {
        method: "DELETE",
        credentials: "same-origin",
        headers: { accept: "application/json" }
      }).catch(() => undefined);
      set({ authenticated: false, account: null, error: null, notice: null });
      rememberAccount(null);
      await clearPrivateStorage();
      window.location.reload();
    }
  }
}));
