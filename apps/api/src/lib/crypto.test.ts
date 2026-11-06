import { beforeAll, describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret } from "./crypto";

beforeAll(() => {
  process.env.JWT_SECRET = "test-secret";
  delete process.env.TOKEN_ENCRYPTION_KEY;
});

describe("secret encryption", () => {
  it("round-trips a token", () => {
    const stored = encryptSecret("gho_abc123");
    expect(stored).not.toContain("gho_abc123");
    expect(decryptSecret(stored)).toBe("gho_abc123");
  });

  it("uses a fresh IV each time", () => {
    expect(encryptSecret("same")).not.toBe(encryptSecret("same"));
  });

  it("passes legacy plain-text values through", () => {
    expect(decryptSecret("gho_legacy")).toBe("gho_legacy");
  });

  it("rejects tampered data", () => {
    const stored = encryptSecret("gho_abc123");
    const tampered = stored.slice(0, -2) + (stored.endsWith("A") ? "B=" : "A=");
    expect(() => decryptSecret(tampered)).toThrow();
  });
});
