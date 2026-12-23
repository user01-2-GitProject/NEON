// Which OpenRouter key the whole site uses: the main key, or the locked backup.
//
// There are two keys on two "tracks". The site runs on the main key and never
// touches the backup on its own: no failover, no retry on the other key, not
// even when the main key runs out of credit. Only a person flipping the one
// switch (Settings -> OpenRouter key track, owner only) moves every OpenRouter
// call to the backup, and flipping it back moves them all back.
//
// Every OpenRouter caller gets its key from resolveLlmConfig() in
// lib/settings.ts, which calls pickOpenRouterKey() below. Nothing else should
// read OPENROUTER_API_KEY or OPENROUTER_API_KEY_BACKUP.
//
// Where each key lives (the saved Settings value wins over the server secret):
//   main:   app_settings.openrouter_api_key        or secret OPENROUTER_API_KEY
//   backup: app_settings.openrouter_api_key_backup or secret OPENROUTER_API_KEY_BACKUP
// The switch itself: app_settings.openrouter_key_slot = "primary" | "backup".
// Missing or anything else means "primary".

export type KeySlot = "primary" | "backup";
export type KeySource = "settings" | "env" | "none";

export const KEY_SLOT_SETTING = "openrouter_key_slot";
export const PRIMARY_KEY_SETTING = "openrouter_api_key";
export const BACKUP_KEY_SETTING = "openrouter_api_key_backup";
export const PRIMARY_KEY_ENV = "OPENROUTER_API_KEY";
export const BACKUP_KEY_ENV = "OPENROUTER_API_KEY_BACKUP";

export interface OpenRouterKeyChoice {
  /** The track the switch is on. */
  slot: KeySlot;
  /** The key for that track only, or null when that track has no key. */
  apiKey: string | null;
  primarySource: KeySource;
  backupSource: KeySource;
}

type Env = Record<string, string | undefined>;

export function activeSlot(settings: Record<string, string>): KeySlot {
  return settings[KEY_SLOT_SETTING] === "backup" ? "backup" : "primary";
}

function read(settings: Record<string, string>, env: Env, setting: string, envName: string) {
  const saved = settings[setting];
  if (saved) return { value: saved, source: "settings" as const };
  const fromEnv = env[envName];
  if (fromEnv) return { value: fromEnv, source: "env" as const };
  return { value: null, source: "none" as const };
}

/**
 * Pick the OpenRouter key from the switch. Never falls over to the other
 * track: on "backup" with no backup key this returns null (the call fails
 * loudly) rather than quietly using the main key, and on "primary" the backup
 * is never returned, whatever happens to the main key.
 */
export function pickOpenRouterKey(settings: Record<string, string>, env: Env): OpenRouterKeyChoice {
  const slot = activeSlot(settings);
  const primary = read(settings, env, PRIMARY_KEY_SETTING, PRIMARY_KEY_ENV);
  const backup = read(settings, env, BACKUP_KEY_SETTING, BACKUP_KEY_ENV);
  return {
    slot,
    apiKey: slot === "backup" ? backup.value : primary.value,
    primarySource: primary.source,
    backupSource: backup.source,
  };
}
