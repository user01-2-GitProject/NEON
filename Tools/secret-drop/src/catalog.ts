// The secrets the page knows about, and where each one lives.
// Adding a new one is a one-line change here.

export type DestinationKind = "github" | "site" | "self";

export interface KnownSecret {
  name: string;
  dest: DestinationKind;
  hint: string;
  /** Recognises a pasted value so the page can pick this entry for you. */
  detect?: RegExp;
}

export const DESTINATION_LABELS: Record<DestinationKind, string> = {
  github: "GitHub Actions (NEON repo)",
  site: "NEON website Worker",
  self: "This vault (rotate its own tokens)",
};

export const CATALOG: KnownSecret[] = [
  { name: "CLOUDFLARE_API_TOKEN", dest: "github", hint: "Lets GitHub Actions push the audio image and deploy" },

  { name: "ANTHROPIC_API_KEY", dest: "site", hint: "Claude scripts", detect: /^sk-ant-/ },
  // Neither OpenRouter entry guesses from the paste: both keys start sk-or-,
  // so a guess could put the backup over the main key. Pick one by hand.
  { name: "OPENROUTER_API_KEY", dest: "site", hint: "Main OpenRouter key (scripts, fact-checks, LIVE)" },
  { name: "OPENROUTER_API_KEY_BACKUP", dest: "site", hint: "Backup OpenRouter key (used when the main one runs out of credit, or after a swap in Settings)" },
  { name: "OPENAI_API_KEY", dest: "site", hint: "OpenAI TTS / models", detect: /^sk-(proj-|svcacct-)?[A-Za-z0-9_-]{20,}$/ },
  { name: "ELEVENLABS_API_KEY", dest: "site", hint: "ElevenLabs voices", detect: /^sk_[0-9a-f]{40,}$/ },
  { name: "GOOGLE_CLIENT_ID", dest: "site", hint: "Google sign-in (web client)", detect: /\.apps\.googleusercontent\.com$/ },
  { name: "GOOGLE_CLIENT_SECRET", dest: "site", hint: "Google sign-in (web client)", detect: /^GOCSPX-/ },
  { name: "GOOGLE_MOBILE_CLIENT_IDS", dest: "site", hint: "Google sign-in, Android/iOS client ids, comma-separated" },
  { name: "AUTH_SECRET", dest: "site", hint: "Session signing secret (long random string)" },
  { name: "OWNER_SIGNUP_SECRET", dest: "site", hint: "One-time owner enrollment secret" },
  { name: "CRON_SECRET", dest: "site", hint: "Bearer token for protected cron routes" },
  { name: "LOCAL_TTS_API_KEY", dest: "site", hint: "Self-hosted TTS endpoint key" },

  { name: "GITHUB_TOKEN", dest: "self", hint: "This vault's GitHub token (rotate)", detect: /^github_pat_/ },
  { name: "CF_API_TOKEN", dest: "self", hint: "This vault's Cloudflare token (rotate)" },
];

/** Secret names are upper-case env var style. Anything else is refused. */
export const NAME_PATTERN = /^[A-Z][A-Z0-9_]{0,99}$/;

/** GitHub refuses names starting with GITHUB_, so those can only go to a Worker. */
export function nameAllowedFor(name: string, dest: DestinationKind): boolean {
  if (!NAME_PATTERN.test(name)) return false;
  if (dest === "github" && name.startsWith("GITHUB_")) return false;
  return true;
}

export function guess(value: string): KnownSecret | undefined {
  const v = value.trim();
  return CATALOG.find((s) => s.detect?.test(v));
}
