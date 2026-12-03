import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "neon.feeds.v1";

export async function loadFeeds(): Promise<string[]> {
  const raw = await AsyncStorage.getItem(KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((u): u is string => typeof u === "string") : [];
  } catch {
    return [];
  }
}

export async function saveFeeds(feeds: string[]): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(feeds));
}

/** Accepts a full feed URL; rejects anything that isn't http(s). */
export function normalizeFeedUrl(input: string): string | null {
  const trimmed = input.trim();
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.href;
  } catch {
    return null;
  }
}
