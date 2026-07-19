import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { del, get, set } from "idb-keyval";
import { AuthGate } from "./auth";
import { App } from "./App";
import { installStandaloneViewportRecovery } from "./pwa";
import "./styles.css";

if (import.meta.env.DEV && "serviceWorker" in navigator) {
  void navigator.serviceWorker.getRegistrations().then((registrations) => Promise.all(registrations.map((registration) => registration.unregister())));
}

const removeViewportRecovery = installStandaloneViewportRecovery();
if (import.meta.hot) import.meta.hot.dispose(removeViewportRecovery);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, gcTime: 7 * 86_400_000, retry: 2, refetchOnWindowFocus: true },
    mutations: { retry: 0 }
  }
});

const persister = createAsyncStoragePersister({
  key: "pga-query-cache",
  storage: { getItem: (key) => get(key), setItem: (key, value) => set(key, value), removeItem: (key) => del(key) },
  throttleTime: 1_000
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PersistQueryClientProvider client={queryClient} persistOptions={{ persister, maxAge: 7 * 86_400_000, buster: "pga-v1" }}>
      <AuthGate><App /></AuthGate>
    </PersistQueryClientProvider>
  </StrictMode>
);
