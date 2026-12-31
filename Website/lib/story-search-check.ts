// Once a day, search for two everyday subjects from the website itself and save
// what came back, so a search service that shuts NEON out shows before an
// episode needs it. No AI is asked, so it costs nothing.
import { getSettings, setSettings } from "@/lib/settings";
import { searchStories } from "@/lib/story-search";

export const SEARCH_CHECK_SETTING = "story_search_check";
const DAY_MS = 24 * 60 * 60_000;
const SUBJECTS = ["AI sign language", "AI music tool"];

export async function checkStorySearch(search: typeof searchStories = searchStories, now = Date.now()): Promise<boolean> {
  const last = (await getSettings())[SEARCH_CHECK_SETTING];
  if (last && now - Date.parse((JSON.parse(last) as { at: string }).at) < DAY_MS) return false;
  const found = await search(SUBJECTS, 15);
  await setSettings({ [SEARCH_CHECK_SETTING]: JSON.stringify({
    at: new Date(now).toISOString(),
    subjects: SUBJECTS,
    // Which service each came from, so a silent one shows.
    by: found.reduce<Record<string, number>>((n, h) => ({ ...n, [h.by ?? "feeds"]: (n[h.by ?? "feeds"] ?? 0) + 1 }), {}),
    first: found.slice(0, 12).map((h) => `${h.from}: ${h.title}`),
  }) });
  return true;
}
