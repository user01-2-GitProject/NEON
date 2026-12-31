// Once a day, ask every free model one short question, read every free news feed
// (lib/free-sources.ts), and save who answered.
// Free models come and go, and a change in the OpenRouter account's privacy
// settings can shut them all out at once: this shows it, with OpenRouter's own
// reason, before an episode needs them.
import { feedCounts } from "@/lib/free-sources";
import { openRouterSend } from "@/lib/openrouter-backup";
import { FREE_MODELS, OPENROUTER_CHAT_URL } from "@/lib/free-models";
import { getSettings, resolveLlmConfig, setSettings } from "@/lib/settings";

export const FREE_CHECK_SETTING = "free_models_check";
const DAY_MS = 24 * 60 * 60_000;

export async function checkFreeModels(send: typeof fetch = fetch, now = Date.now()): Promise<Record<string, string> | null> {
  const last = (await getSettings())[FREE_CHECK_SETTING];
  if (last) {
    const { at, models } = JSON.parse(last) as { at: string; models: Record<string, string> };
    if (now - Date.parse(at) < DAY_MS && FREE_MODELS.every((m) => m in models)) return null;
  }
  const { openRouterApiKey: key } = await resolveLlmConfig();
  if (!key) return null;
  const answers = await Promise.all(FREE_MODELS.map(async (model): Promise<[string, string]> => {
    const started = Date.now();
    try {
      const res = await openRouterSend((u, i) => send(u, i))(OPENROUTER_CHAT_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(40_000),
        body: JSON.stringify({ model, max_tokens: 2000, messages: [{ role: "user", content: "Reply with one word: ready" }] }),
      });
      const data = (await res.json().catch(() => null)) as { error?: { message?: string }; choices?: { message?: { content?: string } }[] } | null;
      if (res.ok && data?.choices?.[0]?.message?.content?.trim()) return [model, `ok, ${((Date.now() - started) / 1000).toFixed(1)}s`];
      return [model, `${res.status}: ${data?.error?.message ?? "empty answer"}`.slice(0, 200)];
    } catch (err) {
      return [model, err instanceof Error ? err.name : "failed"];
    }
  }));
  const models = Object.fromEntries(answers);
  const feeds = await feedCounts(send).catch(() => ({}));
  await setSettings({ [FREE_CHECK_SETTING]: JSON.stringify({ at: new Date(now).toISOString(), models, feeds }) });
  return models;
}
