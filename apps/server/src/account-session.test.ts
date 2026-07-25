import { describe, expect, it } from "vitest";
import {
  createAccountSessionToken,
  hashAccountSessionToken,
  hashAdminAccessCode,
  verifyAdminAccessCode
} from "./account-session";

describe("sessions de compte", () => {
  it("normalise le code administrateur sans diminuer la comparaison constante", () => {
    const hash = hashAdminAccessCode("PGA-7N4K-9Q2M-W8RX");
    expect(verifyAdminAccessCode("pga 7n4k 9q2m w8rx", hash)).toBe(true);
    expect(verifyAdminAccessCode("PGA-7N4K-9Q2M-W8RY", hash)).toBe(false);
  });

  it("génère un jeton opaque et ne conserve que son hash", () => {
    const token = createAccountSessionToken();
    const hash = hashAccountSessionToken(token);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toContain(token);
  });
});
