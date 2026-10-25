import crypto from "crypto";
import { describe, expect, it } from "vitest";
import { verifySignature } from "./signature";

const SECRET = "test-secret";
const body = Buffer.from(JSON.stringify({ action: "opened", number: 1 }));

function sign(payload: Buffer, secret = SECRET) {
  return "sha256=" + crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

describe("verifySignature", () => {
  it("accepts a correctly signed payload", () => {
    expect(verifySignature(body, sign(body), SECRET)).toBe(true);
  });

  it("rejects a payload that was changed after signing", () => {
    const tampered = Buffer.from(JSON.stringify({ action: "opened", number: 999 }));
    expect(verifySignature(tampered, sign(body), SECRET)).toBe(false);
  });

  it("rejects a signature made with a different secret", () => {
    expect(verifySignature(body, sign(body, "wrong-secret"), SECRET)).toBe(false);
  });

  it("rejects a request with no signature header", () => {
    expect(verifySignature(body, undefined, SECRET)).toBe(false);
  });

  it("rejects a request with no body", () => {
    expect(verifySignature(undefined, sign(body), SECRET)).toBe(false);
  });

  it("rejects a signature of the wrong length without throwing", () => {
    expect(verifySignature(body, "sha256=abc", SECRET)).toBe(false);
  });

  it("rejects everything when no secret is configured", () => {
    expect(verifySignature(body, sign(body), undefined)).toBe(false);
  });
});