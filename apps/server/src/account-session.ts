import { createHash, randomBytes } from "node:crypto";

// Keep the existing cookie name so installed PWAs remain connected.
export const ACCOUNT_SESSION_COOKIE = "pga_owner_session";
export const ACCOUNT_SESSION_MAX_AGE_SECONDS = 180 * 24 * 60 * 60;

export function createAccountSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashAccountSessionToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function readCookie(request: Request, name: string): string | undefined {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function accountSessionCookie(token: string, production: boolean): string {
  return [
    `${ACCOUNT_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    production ? "Secure" : "",
    `Max-Age=${ACCOUNT_SESSION_MAX_AGE_SECONDS}`
  ].filter(Boolean).join("; ");
}

export function clearAccountSessionCookie(production: boolean): string {
  return [
    `${ACCOUNT_SESSION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    production ? "Secure" : "",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT"
  ].filter(Boolean).join("; ");
}
