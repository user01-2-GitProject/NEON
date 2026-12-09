// A draft belongs to the signed-in session, not to everyone using this phone.
import * as Crypto from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import { parseSavedDraft, type SavedDraft } from "./creator";

async function storageKey(token: string) {
  // Never put the bearer itself in filenames or browser storage. Legacy drafts
  // had no owner, so they cannot safely be loaded into any signed-in session.
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, token);
  return `neon.creator.draft.v2.${digest}`;
}

const file = (key: string) => new File(Paths.document, `${key}.json`);

export async function loadDraft(token: string): Promise<SavedDraft | null> {
  try {
    const key = await storageKey(token);
    if (Platform.OS === "web") return parseSavedDraft(globalThis.localStorage?.getItem(key) ?? null);
    const f = file(key);
    return parseSavedDraft(f.exists ? f.textSync() : null);
  } catch {
    return null;
  }
}

/** Saves the draft and returns when it was saved. Throws if the phone refused. */
export async function saveDraft(token: string, saved: Omit<SavedDraft, "savedAt">): Promise<SavedDraft> {
  const key = await storageKey(token);
  const full: SavedDraft = { ...saved, savedAt: new Date().toISOString() };
  const raw = JSON.stringify(full);
  if (Platform.OS === "web") globalThis.localStorage?.setItem(key, raw);
  else file(key).writeSync(raw);
  return full;
}

export async function clearDraft(token: string): Promise<void> {
  try {
    const key = await storageKey(token);
    if (Platform.OS === "web") globalThis.localStorage?.removeItem(key);
    else {
      const f = file(key);
      if (f.exists) f.delete();
    }
  } catch {
    // Nothing saved, or already gone.
  }
}
