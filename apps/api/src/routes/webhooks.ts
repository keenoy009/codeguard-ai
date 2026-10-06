import { Router } from "express";
import crypto from "crypto";

const router = Router();

function verifySignature(payload: Buffer, signature: string | undefined): boolean {
  if (!signature) return false;

  const secret = process.env.GITHUB_WEBHOOK_SECRET as string;
  const expectedSignature =
    "sha256=" + crypto.createHmac("sha256", secret).update(payload).digest("hex");

  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expectedSignature)
  );
}

router.post("/github", (req: any, res) => {
  const signature = req.headers["x-hub-signature-256"] as string | undefined;

  const isValid = verifySignature(req.rawBody, signature);

  if (!isValid) {
    console.log("Webhook rejected: invalid signature");
    return res.status(401).json({ error: "Invalid signature" });
  }

  console.log("Webhook verified!");
  console.log("Event type:", req.headers["x-github-event"]);
  console.log("Action:", req.body.action);

  res.status(200).json({ received: true });
});

export default router;