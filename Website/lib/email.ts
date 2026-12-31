// Outgoing email through Cloudflare Email Service (the `send_email` binding
// named EMAIL in wrangler.jsonc). The sending domain must be onboarded in the
// Cloudflare dashboard (Email Service > Onboard Domain) for mail to go out.
import type { SendCodeEmail } from "@/lib/app-sign-in";

type EmailBinding = {
  send(msg: { from: string | { email: string; name?: string }; to: string; subject: string; text: string; html?: string }): Promise<unknown>;
};

export const DEFAULT_FROM = "signin@needlesslyengineeredonlinenetwork.com";

async function emailBinding(): Promise<EmailBinding | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const { env } = await getCloudflareContext({ async: true });
    const b = (env as Record<string, unknown>).EMAIL as EmailBinding | undefined;
    return b && typeof b.send === "function" ? b : null;
  } catch {
    return null;
  }
}

export function signInEmail(code: string): { subject: string; text: string; html: string } {
  return {
    subject: `${code} is your NEON sign-in code`,
    text: `Your NEON sign-in code is ${code}\n\nIt works for 10 minutes. If you didn't ask for it, you can ignore this email.`,
    html: `<p>Your NEON sign-in code is</p><p style="font-size:28px;font-weight:700;letter-spacing:4px">${code}</p><p>It works for 10 minutes. If you didn't ask for it, you can ignore this email.</p>`,
  };
}

/** A sender for sign-in codes, or null when email isn't configured here. */
export async function signInCodeSender(
  env: Record<string, string | undefined> = process.env,
  getBinding: () => Promise<EmailBinding | null> = emailBinding,
): Promise<SendCodeEmail | null> {
  const binding = await getBinding();
  if (!binding) return null;
  const from = env.EMAIL_FROM || DEFAULT_FROM;
  return async (to, code) => {
    await binding.send({ from: { email: from, name: "NEON" }, to, ...signInEmail(code) });
  };
}

/** Sends one plain email from NEON, or null when email isn't configured here. */
export async function plainMailer(
  env: Record<string, string | undefined> = process.env,
  getBinding: () => Promise<EmailBinding | null> = emailBinding,
): Promise<((to: string, mail: { subject: string; text: string }) => Promise<void>) | null> {
  const binding = await getBinding();
  if (!binding) return null;
  const from = env.EMAIL_FROM || DEFAULT_FROM;
  return async (to, mail) => {
    await binding.send({ from: { email: from, name: "NEON" }, to, ...mail });
  };
}
