import type { FactCheck, FactCheckGrade, FactCheckNote } from "@/lib/types";

export const FACT_CHECK_KINDS = ["error", "unsupported", "outdated", "context"] as const;
export const COUNCIL_MEMBERS = ["claude", "codex", "muse"] as const;
export type FactCheckKind = typeof FACT_CHECK_KINDS[number];

const FREE_MODELS = [
  "nvidia/nemotron-3-ultra-550b-a55b:free",
  "baidu/ernie-5.5-flash-preview:free",
  "inclusionai/ling-3.2-flash:free",
];
const MAX_NOTES = 8;
const MAX_SCRIPT_CHARS = 30_000;
const MAX_BRIEFING_CHARS = 30_000;
const API_URL = "https://openrouter.ai/api/v1/chat/completions";

export function buildFactCheckPrompt(
  script: string,
  briefingSnapshot: string,
  persona: "quickdraw" | "scholar" = "scholar",
): { system: string; user: string } {
  const system = persona === "quickdraw"
    ? "You are the Quickdraw: quickly flag concrete factual errors or unsupported claims in the script using only the locked sources. Do not flag style or opinion."
    : "You are the Scholar: carefully check names, dates, numbers, context, and implications against the locked sources. Flag concrete errors, unsupported claims, outdated information, or missing context. Do not invent evidence.";
  const model = persona === "quickdraw" ? "codex" : "muse";
  const user = `LOCKED SOURCES\n${briefingSnapshot.slice(0, MAX_BRIEFING_CHARS) || "(No briefing provided)"}\n\nSCRIPT\n${script.slice(0, MAX_SCRIPT_CHARS)}\n\nReturn only JSON ready for the council endpoint: {"model":"${model}","added_sources":[],"notes":[{"kind":"error|unsupported|outdated|context","severity":"minor|major","message":"...","excerpt":"optional exact script excerpt"}]}. Return empty arrays when there are no issues or added sources. Maximum ${MAX_NOTES} notes. For manual submission, POST this JSON to /api/episodes/<episode-id>/fact-check using the episode ID shown by NEON.`;
  return { system, user };
}

export function parseFactCheckNotes(response: string, model = "unknown"): FactCheckNote[] {
  try {
    const fenced = response.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    const parsed = JSON.parse(fenced?.[1] ?? response) as { notes?: unknown } | unknown[];
    const input = Array.isArray(parsed) ? parsed : (parsed as { notes?: unknown })?.notes;
    if (!Array.isArray(input)) return [];
    const notes: FactCheckNote[] = [];
    const seen = new Set<string>();
    for (const value of input) {
      if (!value || typeof value !== "object") continue;
      const note = value as Record<string, unknown>;
      if (!FACT_CHECK_KINDS.includes(note.kind as FactCheckKind) || typeof note.message !== "string" || !note.message.trim()) continue;
      const normalized: FactCheckNote = {
        kind: note.kind as FactCheckKind,
        model,
        message: note.message.trim(),
        ...(typeof note.excerpt === "string" ? { excerpt: note.excerpt.slice(0, 500) } : {}),
        ...(note.severity === "minor" || note.severity === "major" ? { severity: note.severity } : {}),
        ...(Array.isArray(note.added_sources) ? { added_sources: note.added_sources.filter((s): s is string => typeof s === "string").slice(0, 8) } : {}),
      };
      const key = noteKey(normalized);
      if (!seen.has(key)) notes.push(normalized);
      seen.add(key);
      if (notes.length === MAX_NOTES) break;
    }
    return notes;
  } catch {
    return [];
  }
}

export function noteKey(note: Pick<FactCheckNote, "kind" | "message">): string {
  return `${note.kind}:${note.message.trim().toLocaleLowerCase()}`;
}

/** Keeps notes supported by at least two distinct checker models. */
export function aggregateNotes(votes: FactCheckNote[][]): FactCheckNote[] {
  const grouped = new Map<string, FactCheckNote[]>();
  for (const vote of votes) {
    const seen = new Set<string>();
    for (const note of vote) {
      const key = noteKey(note);
      if (seen.has(key)) continue;
      seen.add(key);
      grouped.set(key, [...(grouped.get(key) ?? []), note]);
    }
  }
  return [...grouped.values()]
    .filter((notes) => new Set(notes.map((note) => note.model)).size >= 2)
    .slice(0, MAX_NOTES)
    .map((notes) => {
      const models = [...new Set(notes.map((note) => note.model))];
      return { ...notes[0], severity: notes.some((note) => note.severity === "major") ? "major" : notes[0].severity, agreed: models.length, agreed_models: models };
    });
}

export function mergeAgentNotes(existing: FactCheck, agentNotes: FactCheckNote[], agentModel: string, context: { topic?: string; format?: string } = {}, addedSources: string[] = []): FactCheck {
  const historyByKey = new Map((existing.agent_history ?? []).map((note) => [`${note.model}:${noteKey(note)}`, note]));
  for (const note of agentNotes) historyByKey.set(`${agentModel}:${noteKey(note)}`, { ...note, model: agentModel });
  const agentHistory = [...historyByKey.values()].slice(-24);
  const votes = [...(existing.agent_votes ?? []).filter((vote) => vote.model !== agentModel), {
    model: agentModel,
    notes: agentNotes.map((note) => ({ ...note, model: agentModel })),
  }];
  const automatic = (existing.automatic?.notes ?? []).map((note) => {
    const agreeingModels = new Set(note.agreed_models ?? [note.model]);
    for (const vote of votes) if (vote.notes.some((candidate) => noteKey(candidate) === noteKey(note))) agreeingModels.add(vote.model);
    return { ...note, agreed: agreeingModels.size, agreed_models: [...agreeingModels] };
  });
  const automaticKeys = new Set(automatic.map(noteKey));
  const agentNotesByKey = new Map<string, FactCheckNote[]>();
  for (const vote of votes) {
    for (const note of vote.notes) {
      if (automaticKeys.has(noteKey(note))) continue;
      agentNotesByKey.set(noteKey(note), [...(agentNotesByKey.get(noteKey(note)) ?? []), note]);
    }
  }
  const mergedAgentNotes = [...agentNotesByKey.values()].map((notes) => {
    const models = [...new Set(notes.map((note) => note.model))];
    return { ...notes[0], agreed: models.length, agreed_models: models };
  });
  const agentModels = votes.map((vote) => vote.model);
  const complete = COUNCIL_MEMBERS.every((model) => agentModels.includes(model));
  const priorSources = (existing.added_sources ?? []).filter((entry) => entry.model !== agentModel);
  const modelSources = [...new Set([
    ...(existing.added_sources ?? []).find((entry) => entry.model === agentModel)?.sources ?? [],
    ...addedSources,
    ...agentNotes.flatMap((note) => note.added_sources ?? []),
  ])].slice(0, 16);
  const hasFlags = votes.some((vote) => vote.notes.length > 0);
  const unresolved = votes.flatMap((vote) => vote.notes);
  const majorCount = new Set(unresolved.filter((note) => note.severity === "major").map(noteKey)).size;
  const dismissed = existing.dismissed_flags || ((agentHistory.length > 0 || (existing.automatic?.notes.length ?? 0) > 0) && !hasFlags);
  const score: FactCheckGrade["score"] = !hasFlags ? (dismissed ? "B" : "A") : majorCount > 1 ? "F" : majorCount ? "D" : "C";
  const errorTypes = [...new Set(unresolved.map((note) => note.kind))];
  const grade: FactCheckGrade | null = complete ? {
    score,
    tags: [...new Set([
      `topic:${context.topic || "unknown"}`,
      `format:${context.format || "podcast"}`,
      ...errorTypes.map((kind) => `error:${kind}`),
      ...new Set(agentHistory.map((note) => `caught:${note.model}`)),
    ])],
    error_types: errorTypes,
    caught_by: {
      quickdraw: agentHistory.filter((note) => note.model === "codex").length,
      scholar: agentHistory.filter((note) => note.model === "muse").length,
      free_models: existing.automatic?.notes.length ?? 0,
    },
    notes: hasFlags ? `${unresolved.length} unresolved flag(s).` : dismissed ? "Flags were dismissed after review." : "No unresolved flags.",
  } : null;
  return {
    ...existing,
    automatic: existing.automatic ? { ...existing.automatic, notes: automatic } : null,
    agent_notes: mergedAgentNotes,
    agent_models: agentModels,
    agent_votes: votes,
    agent_history: agentHistory,
    dismissed_flags: dismissed,
    added_sources: [...priorSources, ...(modelSources.length ? [{ model: agentModel, sources: modelSources }] : [])],
    verdict: complete ? (hasFlags ? "fail" : "pass") : null,
    grade,
  };
}

export async function runFactCheck({
  script,
  briefingSnapshot,
  config,
  fetchImpl = fetch,
}: {
  script: string;
  briefingSnapshot: string;
  config: { openRouterApiKey: string | null; openRouterModel?: string | null };
  fetchImpl?: typeof fetch;
}): Promise<FactCheck> {
  const checkedAt = new Date().toISOString();
  const empty: FactCheck = { automatic: { notes: [], models: [], checked_at: checkedAt }, agent_notes: [], verdict: null, grade: null };
  if (!config.openRouterApiKey || !briefingSnapshot.trim() || !script.trim()) return empty;

  const fetchVote = async (model: string): Promise<FactCheckNote[]> => {
    const { system, user } = buildFactCheckPrompt(script, briefingSnapshot, "scholar");
    const response = await fetchImpl(API_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.openRouterApiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, max_tokens: 1200, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
      signal: AbortSignal.timeout(45000),
    });
    if (!response.ok) throw new Error(`OpenRouter fact-check request failed (${response.status})`);
    const data = await response.json() as { choices?: { message?: { content?: string | null } }[] };
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error("OpenRouter fact-check returned no content");
    const fenced = content.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
    const parsed = JSON.parse(fenced?.[1] ?? content) as { notes?: unknown } | unknown[];
    if (!Array.isArray(parsed) && !Array.isArray((parsed as { notes?: unknown })?.notes)) {
      throw new Error("OpenRouter fact-check returned an invalid response");
    }
    return parseFactCheckNotes(content, model);
  };

  const results = await Promise.all(FREE_MODELS.map(async (model) => {
    try { return { model, notes: await fetchVote(model) }; } catch { return null; }
  }));
  let votes = results.filter((result): result is { model: string; notes: FactCheckNote[] } => result !== null);
  if (votes.length < 2) {
    const configuredFallback = config.openRouterModel;
    const fallbackModel = configuredFallback && configuredFallback !== "openrouter/free" && !configuredFallback.endsWith(":free")
      ? configuredFallback
      : "anthropic/claude-sonnet-4.5";
    try { votes = [...votes, { model: fallbackModel, notes: await fetchVote(fallbackModel) }]; } catch { /* Keep successful free-model votes. */ }
  }
  const notes = aggregateNotes(votes.map((vote) => vote.notes));
  return {
    ...empty,
    automatic: { notes, models: votes.map((vote) => vote.model), checked_at: checkedAt },
  };
}
