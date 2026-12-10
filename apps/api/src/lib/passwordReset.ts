import crypto from "crypto";

export const RESET_TTL_MS = 60 * 60 * 1000;

// The token itself only ever travels by email; the database stores a hash, so a leaked
// database cannot be used to reset anyone's password.
export function newResetToken(): { token: string; tokenHash: string; expiresAt: Date } {
  const token = crypto.randomBytes(32).toString("hex");
  return { token, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) };
}

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}
