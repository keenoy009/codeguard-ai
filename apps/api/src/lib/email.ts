import axios from "axios";

// Sends mail through Resend's HTTP API (no extra dependency). Without RESEND_API_KEY the
// message is printed to the server log instead, which is enough for local development.
export async function sendEmail(to: string, subject: string, text: string): Promise<void> {
  const key = process.env.RESEND_API_KEY;

  if (!key) {
    console.log(`[email not configured] To: ${to}\nSubject: ${subject}\n${text}`);
    return;
  }

  await axios.post(
    "https://api.resend.com/emails",
    { from: process.env.EMAIL_FROM ?? "CodeGuard AI <onboarding@resend.dev>", to, subject, text },
    { headers: { Authorization: `Bearer ${key}` }, timeout: 10000 }
  );
}
