import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const OWNER_SESSION_COOKIE = "pga_owner_session";
export const OWNER_SESSION_MAX_AGE_SECONDS = 180 * 24 * 60 * 60;

function canonicalizeAccessCode(value: string): string {
  return value.normalize("NFKC").replace(/[\s-]+/g, "").toLocaleUpperCase("en-US");
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

function constantTimeEqual(left: string, right: string): boolean {
  return timingSafeEqual(digest(left), digest(right));
}

export function hashOwnerAccessCode(value: string): string {
  return createHash("sha256").update(canonicalizeAccessCode(value), "utf8").digest("hex");
}

export function verifyOwnerAccessCode(value: string, expectedHash: string): boolean {
  const normalizedHash = expectedHash.trim().toLocaleLowerCase("en-US");
  if (!/^[a-f0-9]{64}$/.test(normalizedHash)) return false;
  return constantTimeEqual(hashOwnerAccessCode(value), normalizedHash);
}

export function createOwnerSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashOwnerSessionToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function readCookie(request: Request, name: string): string | undefined {
  const cookieHeader = request.headers.get("cookie");
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    const key = part.slice(0, separator).trim();
    if (key !== name) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function ownerSessionCookie(token: string, production: boolean): string {
  return [
    `${OWNER_SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    production ? "Secure" : "",
    `Max-Age=${OWNER_SESSION_MAX_AGE_SECONDS}`
  ].filter(Boolean).join("; ");
}

export function clearOwnerSessionCookie(production: boolean): string {
  return [
    `${OWNER_SESSION_COOKIE}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    production ? "Secure" : "",
    "Max-Age=0",
    "Expires=Thu, 01 Jan 1970 00:00:00 GMT"
  ].filter(Boolean).join("; ");
}
