import { describe, expect, it } from "vitest";
import { hashToken, newResetToken, RESET_TTL_MS } from "./passwordReset";

describe("password reset tokens", () => {
  it("stores only a hash of the token", () => {
    const { token, tokenHash } = newResetToken();
    expect(tokenHash).not.toBe(token);
    expect(hashToken(token)).toBe(tokenHash);
  });

  it("makes unguessable, unique tokens that expire in an hour", () => {
    const a = newResetToken();
    const b = newResetToken();
    expect(a.token).toHaveLength(64);
    expect(a.token).not.toBe(b.token);
    const ttl = a.expiresAt.getTime() - Date.now();
    expect(ttl).toBeGreaterThan(RESET_TTL_MS - 5000);
    expect(ttl).toBeLessThanOrEqual(RESET_TTL_MS);
  });
});
