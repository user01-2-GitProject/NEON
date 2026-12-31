// The episode someone was on and how far they got, kept on this phone for a week.
import * as SecureStore from "expo-secure-store";
import type { FeedEpisode } from "./api";

const KEY = "neon_player";
const WEEK = 7 * 86_400_000;
/** The phone's secure storage takes about 2 KB a note. */
const MAX = 1900;

export type SavedPlace = { episode: FeedEpisode; at: number; duration: number };

/** An episode only its maker can hear leaves no trace: its address has no feed key. */
const mayKeep = (episode: FeedEpisode) => Boolean(episode.audio_url?.includes("feed="));

export function savePlace({ episode, at, duration }: SavedPlace) {
  if (!mayKeep(episode)) return;
  const { corrections: _corrections, ...kept } = episode;
  const note = JSON.stringify({ episode: kept, at, duration, saved: Date.now() });
  if (note.length <= MAX) SecureStore.setItemAsync(KEY, note).catch(() => {});
}

export function forgetPlace() {
  SecureStore.deleteItemAsync(KEY).catch(() => {});
}

export async function readPlace(): Promise<SavedPlace | null> {
  try {
    const note = JSON.parse((await SecureStore.getItemAsync(KEY)) ?? "null") as (SavedPlace & { saved: number }) | null;
    if (!note?.episode?.id || !(note.at > 0) || Date.now() - note.saved > WEEK) return null;
    return { episode: note.episode, at: note.at, duration: Number(note.duration) || 0 };
  } catch {
    return null;
  }
}
