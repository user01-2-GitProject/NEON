// Which OpenRouter key the whole site uses: the main key, or the backup.
//
// There are two keys on two "tracks", and one switch that says which is in use.
// Two things move the switch:
//   - an owner, with the button in Settings -> OpenRouter key track, either way;
//   - the site itself, from main to backup only, when OpenRouter says the main
//     key is out of credit (lib/openrouter-backup.ts). It never moves back by
//     itself. (Until Dec 31, 2026 only a person could swap.)
//
// Every OpenRouter caller gets its key from resolveLlmConfig() in
// lib/settings.ts, which calls pickOpenRouterKey() below, and sends its request
// through openRouterSend(). Nothing else should read OPENROUTER_API_KEY or
// OPENROUTER_API_KEY_BACKUP.
//
// Where each key lives (the saved Settings value wins over the server secret):
//   main:   app_settings.openrouter_api_key        or secret OPENROUTER_API_KEY
//   backup: app_settings.openrouter_api_key_backup or secret OPENROUTER_API_KEY_BACKUP
// The switch itself: app_settings.openrouter_key_slot = "primary" | "backup".
// Missing or anything else means "primary".

export type KeySlot = "primary" | "backup";
export type KeySource = "settings" | "env" | "none";

export const KEY_SLOT_SETTING = "openrouter_key_slot";
/** When the switch last moved, and who moved it: "auto" or "owner". */
export const KEY_SLOT_CHANGED_SETTING = "openrouter_key_slot_changed_at";
export const KEY_SLOT_BY_SETTING = "openrouter_key_slot_changed_by";
/** When the site last found no key left with credit. */
export const KEY_OUT_SETTING = "openrouter_out_of_credit_at";
export const PRIMARY_KEY_SETTING = "openrouter_api_key";
export const BACKUP_KEY_SETTING = "openrouter_api_key_backup";
export const PRIMARY_KEY_ENV = "OPENROUTER_API_KEY";
export const BACKUP_KEY_ENV = "OPENROUTER_API_KEY_BACKUP";

export interface OpenRouterKeyChoice {
  /** The track the switch is on. */
  slot: KeySlot;
  /** The key for that track only, or null when that track has no key. */
  apiKey: string | null;
  /** The site moved the switch by itself, and nobody has touched it since. */
  movedItself: boolean;
  /** Each track's own key, whichever is in use. */
  primary: string | null;
  backup: string | null;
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
 * Pick the OpenRouter key from the switch, and only from the switch: on
 * "backup" with no backup key this returns null (the call fails loudly) rather
 * than quietly using the main key, and on "primary" never the backup.
 */
export function pickOpenRouterKey(settings: Record<string, string>, env: Env): OpenRouterKeyChoice {
  const slot = activeSlot(settings);
  const primary = read(settings, env, PRIMARY_KEY_SETTING, PRIMARY_KEY_ENV);
  const backup = read(settings, env, BACKUP_KEY_SETTING, BACKUP_KEY_ENV);
  return {
    slot,
    apiKey: slot === "backup" ? backup.value : primary.value,
    movedItself: slot === "backup" && settings[KEY_SLOT_BY_SETTING] === "auto",
    primary: primary.value,
    backup: backup.value,
    primarySource: primary.source,
    backupSource: backup.source,
  };
}
