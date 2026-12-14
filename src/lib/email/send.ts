export interface Email {
  to: string;
  subject: string;
  text: string;
}

const DEFAULT_FROM = "Applify AI <onboarding@resend.dev>";

/** True when an email can actually leave this server. */
export function emailConfigured(): boolean {
  return Boolean(process.env["RESEND_API_KEY"]);
}

/**
 * Sends one email through Resend. Without `RESEND_API_KEY` nothing is sent: on a laptop the
 * message is printed to the server console instead, so a reset link can still be followed.
 *
 * Resend's shared `onboarding@resend.dev` sender only delivers to the address that owns the
 * Resend account. Until a domain is verified and `EMAIL_FROM` uses it, nobody else gets mail.
 */
export async function sendEmail(email: Email, fetcher: typeof fetch = fetch): Promise<void> {
  const key = process.env["RESEND_API_KEY"];

  if (!key) {
    if (process.env["NODE_ENV"] !== "production") {
      console.info(`[email not sent: RESEND_API_KEY is not set] ${email.subject}\n${email.text}`);
      return;
    }
    throw new Error("Email is not set up: RESEND_API_KEY is missing. See .env.example.");
  }

  const response = await fetcher("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: process.env["EMAIL_FROM"] || DEFAULT_FROM,
      to: [email.to],
      subject: email.subject,
      text: email.text,
    }),
  });

  if (!response.ok) {
    // Resend's message says why (for example the shared sender's own-address-only rule).
    const detail = await response.text().catch(() => "");
    throw new Error(`Resend refused the email (${response.status}). ${detail.slice(0, 300)}`);
  }
}
