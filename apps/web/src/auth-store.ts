import type { OwnerSessionStatus, PublicConfig } from "@pga/contracts";
import { create } from "zustand";

interface AuthState {
  initialized: boolean;
  loading: boolean;
  config: PublicConfig | null;
  authenticated: boolean;
  error: string | null;
  initialize: (config: PublicConfig) => Promise<void>;
  unlock: (code: string) => Promise<void>;
  signOut: () => Promise<void>;
}

async function clearPrivateStorage(): Promise<void> {
  await Promise.all([
    "caches" in window ? caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key)))) : Promise.resolve(),
    new Promise<void>((resolve) => {
      const request = indexedDB.deleteDatabase("keyval-store");
      request.onsuccess = request.onerror = request.onblocked = () => resolve();
    })
  ]);
}

export const useAuthStore = create<AuthState>((set, get) => ({
  initialized: false,
  loading: false,
  config: null,
  authenticated: false,
  error: null,

  initialize: async (config) => {
    if (get().initialized && get().config) return;
    if (config.demoMode) {
      set({ config, initialized: true, authenticated: true, error: null });
      return;
    }
    try {
      const response = await fetch("/api/auth/session", {
        credentials: "same-origin",
        headers: { accept: "application/json" },
        cache: "no-store"
      });
      if (!response.ok) throw new Error("Session indisponible");
      const status = await response.json() as OwnerSessionStatus;
      set({ config, initialized: true, authenticated: status.authenticated, error: null });
    } catch {
      set({ config, initialized: true, authenticated: false, error: "Guardian n’a pas pu joindre le serveur. Réessayez dans un instant." });
    }
  },

  unlock: async (code) => {
    set({ loading: true, error: null });
    try {
      if (!get().config) {
        const configResponse = await fetch("/api/config", { headers: { accept: "application/json" }, cache: "no-store" });
        if (!configResponse.ok) throw new Error("Guardian n’est pas encore disponible");
        set({ config: await configResponse.json() as PublicConfig });
      }
      const response = await fetch("/api/auth/session", {
        method: "POST",
        credentials: "same-origin",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: JSON.stringify({ code })
      });
      const body = await response.json().catch(() => null) as { authenticated?: boolean; error?: { message?: string } } | null;
      if (!response.ok || !body?.authenticated) throw new Error(body?.error?.message ?? "Code propriétaire incorrect");
      set({ loading: false, authenticated: true, error: null });
    } catch (error) {
      set({ loading: false, authenticated: false, error: error instanceof Error ? error.message : "Accès impossible" });
    }
  },

  signOut: async () => {
    await fetch("/api/auth/session", { method: "DELETE", credentials: "same-origin", headers: { accept: "application/json" } }).catch(() => undefined);
    set({ authenticated: false, error: null });
    await clearPrivateStorage();
    window.location.reload();
  }
}));
