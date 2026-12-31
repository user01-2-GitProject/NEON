import { NextResponse } from "next/server";
import {
  getSettings,
  setSettings,
  maskSecret,
  SETTING_KEYS,
  type LlmProvider,
} from "@/lib/settings";
import { activeSlot, KEY_OUT_SETTING, KEY_SLOT_BY_SETTING, KEY_SLOT_CHANGED_SETTING, pickOpenRouterKey } from "@/lib/openrouter-key";
import { ownerId } from "@/lib/token-owner";

export const runtime = "nodejs";

/** After this long without another refusal, being out of credit is old news. */
const OUT_IS_NEWS_MS = 24 * 60 * 60_000;

// Returns the current, effective LLM settings. The raw OpenRouter key is NEVER
// returned — only whether one is set, where it comes from, and a masked hint.
export async function GET() {
  // Owner-only (browser session), like the sibling voice settings route: the
  // masked hint still exposes the first/last 4 chars of the live OpenRouter
  // key, and middleware allows every GET to any signed-in member (or a
  // read_only bearer token). Only the owner ever sees this form — the
  // settings page renders SettingsForm for owners only.
  if (!(await ownerId())) return NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });
  const s = await getSettings();

  const dbKey = s[SETTING_KEYS.openRouterApiKey] || null;
  const keys = pickOpenRouterKey(s, process.env);
  const outAt = s[KEY_OUT_SETTING];

  const provider =
    (s[SETTING_KEYS.llmProvider] || process.env.LLM_PROVIDER || "anthropic").toLowerCase() ===
    "openrouter"
      ? "openrouter"
      : "anthropic";

  return NextResponse.json({
    provider,
    openrouter_model: s[SETTING_KEYS.openRouterModel] || process.env.OPENROUTER_MODEL || "",
    // Key status, no secret leakage.
    openrouter_key_set: keys.primarySource !== "none",
    openrouter_key_source: keys.primarySource,
    openrouter_key_hint: maskSecret(dbKey),
    // The backup key and the switch (lib/openrouter-key.ts).
    // Only where each key comes from and a masked hint; never the key.
    openrouter_key_slot: keys.slot,
    openrouter_key_slot_changed_at: s[KEY_SLOT_CHANGED_SETTING] || null,
    openrouter_key_slot_changed_by: s[KEY_SLOT_BY_SETTING] === "auto" ? "auto" : "owner",
    openrouter_out_of_credit_at: outAt && Date.now() - Date.parse(outAt) < OUT_IS_NEWS_MS ? outAt : null,
    openrouter_backup_key_set: keys.backupSource !== "none",
    openrouter_backup_key_source: keys.backupSource,
    openrouter_backup_key_hint: maskSecret(s[SETTING_KEYS.openRouterApiKeyBackup] || null),
    provider_source: s[SETTING_KEYS.llmProvider] ? "settings" : process.env.LLM_PROVIDER ? "env" : "default",
    model_source: s[SETTING_KEYS.openRouterModel] ? "settings" : process.env.OPENROUTER_MODEL ? "env" : "default",
  });
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));

  const updates: Record<string, string | null> = {};

  // Provider
  if (typeof body.provider === "string") {
    const p: LlmProvider = body.provider === "openrouter" ? "openrouter" : "anthropic";
    updates[SETTING_KEYS.llmProvider] = p;
  }

  // OpenRouter model (empty string clears back to env/default)
  if (typeof body.openrouter_model === "string") {
    const m = body.openrouter_model.trim();
    updates[SETTING_KEYS.openRouterModel] = m === "" ? null : m;
  }

  // OpenRouter key: only overwrite when a non-empty value is sent. A separate
  // clear flag removes the stored key (falls back to env, if any).
  if (body.clear_openrouter_api_key === true) {
    updates[SETTING_KEYS.openRouterApiKey] = null;
  } else if (typeof body.openrouter_api_key === "string" && body.openrouter_api_key.trim() !== "") {
    updates[SETTING_KEYS.openRouterApiKey] = body.openrouter_api_key.trim();
  }

  // The backup key and the track switch are owner-only, from the
  // owner's own signed-in browser (not an API token), on top of middleware.
  const touchesBackup =
    body.clear_openrouter_api_key_backup === true ||
    (typeof body.openrouter_api_key_backup === "string" && body.openrouter_api_key_backup.trim() !== "") ||
    body.openrouter_key_slot !== undefined;
  if (touchesBackup && !(await ownerId())) {
    return NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });
  }
  if (body.clear_openrouter_api_key_backup === true) {
    updates[SETTING_KEYS.openRouterApiKeyBackup] = null;
  } else if (typeof body.openrouter_api_key_backup === "string" && body.openrouter_api_key_backup.trim() !== "") {
    updates[SETTING_KEYS.openRouterApiKeyBackup] = body.openrouter_api_key_backup.trim();
  }

  // Swapping tracks is a deliberate act: it needs the slot AND confirm_swap.
  // (The site's own move, when the main key runs out, is lib/openrouter-backup.ts.)
  const current = await getSettings();
  if (body.openrouter_key_slot !== undefined) {
    const slot = body.openrouter_key_slot;
    if ((slot !== "primary" && slot !== "backup") || body.confirm_swap !== true) {
      return NextResponse.json({ error: "To swap keys, pick main or backup and confirm." }, { status: 400 });
    }
    if (activeSlot(current) !== slot) {
      updates[SETTING_KEYS.openRouterKeySlot] = slot;
      updates[KEY_SLOT_CHANGED_SETTING] = new Date().toISOString();
      updates[KEY_SLOT_BY_SETTING] = "owner";
    }
  }

  // Never leave the track in use without a key: refuse a swap onto an empty
  // track, or clearing the only key the site is running on.
  const after = applyUpdates(current, updates);
  const before = pickOpenRouterKey(current, process.env);
  const next = pickOpenRouterKey(after, process.env);
  if (!next.apiKey && (before.apiKey || before.slot !== next.slot)) {
    const error =
      before.slot !== next.slot
        ? next.slot === "backup"
          ? "There's no backup key saved yet, so I can't swap to it."
          : "There's no main key saved, so I can't swap back to it."
        : "That key is the one the site is running on. Swap tracks first, then clear it.";
    return NextResponse.json({ error }, { status: 409 });
  }

  // A new key or a swap is a fresh start: if it runs out too, say so again.
  if ([SETTING_KEYS.openRouterApiKey, SETTING_KEYS.openRouterApiKeyBackup, SETTING_KEYS.openRouterKeySlot].some((k) => k in updates)) {
    updates[KEY_OUT_SETTING] = null;
  }

  if (Object.keys(updates).length > 0) {
    await setSettings(updates);
  }

  // Return the fresh, masked view.
  return GET();
}

function applyUpdates(current: Record<string, string>, updates: Record<string, string | null>): Record<string, string> {
  const out = { ...current };
  for (const [k, v] of Object.entries(updates)) {
    if (v === null || v === "") delete out[k];
    else out[k] = v;
  }
  return out;
}
