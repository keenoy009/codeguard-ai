import crypto from "crypto";

export function verifySignature(
  payload: Buffer | undefined,
  signature: string | undefined,
  secret: string | undefined
): boolean {
  if (!payload || !signature || !secret) return false;

  const expected =
    "sha256=" + crypto.createHmac("sha256", secret).update(payload).digest("hex");

  const signatureBytes = Buffer.from(signature);
  const expectedBytes = Buffer.from(expected);

  if (signatureBytes.length !== expectedBytes.length) return false;

  return crypto.timingSafeEqual(signatureBytes, expectedBytes);
}