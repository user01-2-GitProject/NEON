// Where the creator keeps an unfinished show: a small JSON file on the phone
// (localStorage on the web build). One draft at a time.
import { File, Paths } from "expo-file-system";
import { Platform } from "react-native";
import { parseSavedDraft, type SavedDraft } from "./creator";

const KEY = "neon.creator.draft.v1";
const file = () => new File(Paths.document, "creator-draft.json");

function readRaw(): string | null {
  if (Platform.OS === "web") return globalThis.localStorage?.getItem(KEY) ?? null;
  const f = file();
  return f.exists ? f.textSync() : null;
}

export async function loadDraft(): Promise<SavedDraft | null> {
  try {
    return parseSavedDraft(readRaw());
  } catch {
    return null;
  }
}

/** Saves the draft and returns when it was saved. Throws if the phone refused. */
export async function saveDraft(saved: Omit<SavedDraft, "savedAt">): Promise<SavedDraft> {
  const full: SavedDraft = { ...saved, savedAt: new Date().toISOString() };
  const raw = JSON.stringify(full);
  if (Platform.OS === "web") globalThis.localStorage?.setItem(KEY, raw);
  else file().writeSync(raw);
  return full;
}

export async function clearDraft(): Promise<void> {
  try {
    if (Platform.OS === "web") globalThis.localStorage?.removeItem(KEY);
    else {
      const f = file();
      if (f.exists) f.delete();
    }
  } catch {
    // Nothing saved, or already gone.
  }
}
