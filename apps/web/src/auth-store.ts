import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { PublicConfig } from "@pga/contracts";
import { create } from "zustand";

interface AuthState {
  initialized: boolean;
  loading: boolean;
  config: PublicConfig | null;
  client: SupabaseClient | null;
  accessToken: string | null;
  pendingEmail: string;
  error: string | null;
  initialize: (config: PublicConfig) => Promise<void>;
  sendOtp: (email: string) => Promise<void>;
  verifyOtp: (token: string) => Promise<void>;
  signOut: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  initialized: false,
  loading: false,
  config: null,
  client: null,
  accessToken: null,
  pendingEmail: "",
  error: null,

  initialize: async (config) => {
    if (get().initialized) return;
    if (config.demoMode) {
      set({ config, initialized: true, accessToken: null });
      return;
    }
    if (!config.supabaseUrl || !config.supabaseAnonKey) {
      set({ config, initialized: true, error: "Supabase public n’est pas configuré." });
      return;
    }
    const client = createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "pga-owner-session" }
    });
    const { data } = await client.auth.getSession();
    client.auth.onAuthStateChange((_event, session) => set({ accessToken: session?.access_token ?? null }));
    set({ config, client, initialized: true, accessToken: data.session?.access_token ?? null });
  },

  sendOtp: async (email) => {
    const client = get().client;
    if (!client) return;
    set({ loading: true, error: null });
    const appUrl = get().config?.appUrl ?? window.location.origin;
    const { error } = await client.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false, emailRedirectTo: `${appUrl}/?auth=callback` }
    });
    if (error) set({ loading: false, error: error.message });
    else set({ loading: false, pendingEmail: email });
  },

  verifyOtp: async (token) => {
    const client = get().client;
    const email = get().pendingEmail;
    if (!client || !email) return;
    set({ loading: true, error: null });
    const { data, error } = await client.auth.verifyOtp({ email, token, type: "email" });
    if (error) set({ loading: false, error: "Code invalide ou expiré." });
    else set({ loading: false, accessToken: data.session?.access_token ?? null });
  },

  signOut: async () => {
    await get().client?.auth.signOut();
    set({ accessToken: null, pendingEmail: "" });
    await Promise.all([
      caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key)))),
      new Promise<void>((resolve) => {
        const request = indexedDB.deleteDatabase("keyval-store");
        request.onsuccess = request.onerror = request.onblocked = () => resolve();
      })
    ]);
    window.location.reload();
  }
}));
