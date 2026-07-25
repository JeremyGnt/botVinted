import { describe, expect, it } from "vitest";
import {
  createAccountSessionToken,
  hashAccountSessionToken
} from "./account-session";

describe("sessions de compte", () => {
  it("génère un jeton opaque et ne conserve que son hash", () => {
    const token = createAccountSessionToken();
    const hash = hashAccountSessionToken(token);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).not.toContain(token);
  });
});
