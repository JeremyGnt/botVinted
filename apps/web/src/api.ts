import type { PublicConfig } from "@pga/contracts";
import { useAuthStore } from "./auth-store";

let configPromise: Promise<PublicConfig> | null = null;

export function getPublicConfig(): Promise<PublicConfig> {
  configPromise ??= (async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        const response = await fetch("/api/config", { headers: { accept: "application/json" }, cache: "no-store" });
        if (!response.ok) throw new Error("Impossible de charger la configuration");
        return await response.json() as PublicConfig;
      } catch (error) {
        lastError = error;
        if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 250 * 2 ** attempt));
      }
    }
    configPromise = null;
    throw lastError instanceof Error ? lastError : new Error("Configuration indisponible");
  })();
  return configPromise;
}

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("accept", "application/json");
  const accountId = useAuthStore.getState().account?.id;
  if (accountId) headers.set("x-vintbot-account", accountId);
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  const response = await fetch(path, { ...init, headers, credentials: "same-origin" });
  if (response.status === 401) useAuthStore.setState({ authenticated: false });
  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => null) as { error?: { code?: string; message?: string; details?: unknown } } | T | null;
  if (!response.ok) {
    const apiBody = body as { error?: { code?: string; message?: string; details?: unknown } } | null;
    throw new ApiError(response.status, apiBody?.error?.code ?? "HTTP_ERROR", apiBody?.error?.message ?? "La requête a échoué", apiBody?.error?.details);
  }
  return body as T;
}

export function jsonBody(value: unknown): Pick<RequestInit, "body"> {
  return { body: JSON.stringify(value) };
}
