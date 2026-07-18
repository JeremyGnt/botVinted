import { describe, expect, it } from "vitest";
import {
  createOwnerSessionToken,
  hashOwnerAccessCode,
  hashOwnerSessionToken,
  verifyOwnerAccessCode,
} from "./owner-session";

describe("session propriétaire", () => {
  it("normalise le code sans diminuer la comparaison constante", () => {
    const hash = hashOwnerAccessCode("PGA-7N4K-9Q2M-W8RX");
    expect(verifyOwnerAccessCode("pga 7n4k 9q2m w8rx", hash)).toBe(true);
    expect(verifyOwnerAccessCode("PGA-7N4K-9Q2M-W8RY", hash)).toBe(false);
  });

  it("génère un jeton opaque et ne conserve que son hash", () => {
    const token = createOwnerSessionToken();
    const secondToken = createOwnerSessionToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(secondToken).not.toBe(token);
    expect(hashOwnerSessionToken(token)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashOwnerSessionToken(token)).not.toBe(hashOwnerSessionToken(secondToken));
  });
});
