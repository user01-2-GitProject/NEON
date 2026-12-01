import { describe, expect, it, vi } from "vitest";
import { aggregateNotes, buildFactCheckPrompt, mergeAgentNotes, noteKey, parseFactCheckNotes, runFactCheck } from "@/lib/fact-check";
import type { FactCheck, FactCheckNote } from "@/lib/types";

const note = (model: string, message = "Wrong date"): FactCheckNote => ({ kind: "error", model, message });
const apiResponse = (notes: unknown[]) => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ notes }) } }] }), { status: 200 });
const run = (fetchImpl: typeof fetch) => runFactCheck({ script: "The event happened in 2020.", briefingSnapshot: "The source says 2021.", config: { openRouterApiKey: "test-key" }, fetchImpl });

describe("buildFactCheckPrompt", () => {
  it("returns separate system and user prompts with sources and script", () => {
    const prompt = buildFactCheckPrompt("A script", "A source");
    expect(prompt.system).toContain("Scholar");
    expect(prompt.user).toContain("A source");
    expect(prompt.user).toContain("A script");
  });

  it("truncates long scripts and briefings", () => {
    const prompt = buildFactCheckPrompt("s".repeat(40_000), "b".repeat(40_000));
    expect(prompt.user.length).toBeLessThan(61_000);
    expect(prompt.user).not.toContain("s".repeat(30_001));
    expect(prompt.user).not.toContain("b".repeat(30_001));
  });
});

describe("parseFactCheckNotes", () => {
  it("parses valid and fenced JSON, assigns the model, and deduplicates", () => {
    const source = JSON.stringify({ notes: [{ kind: "error", message: "Wrong date" }, { kind: "error", message: "Wrong date" }] });
    expect(parseFactCheckNotes(source, "model-a")).toEqual([note("model-a")]);
    expect(parseFactCheckNotes(`\`\`\`json\n${source}\n\`\`\``, "model-b")).toHaveLength(1);
  });

  it("returns an empty list for garbage, empty, invalid kinds, or invalid shapes", () => {
    expect(parseFactCheckNotes("not json")).toEqual([]);
    expect(parseFactCheckNotes("")).toEqual([]);
    expect(parseFactCheckNotes(JSON.stringify({ notes: [{ kind: "wrong", message: "x" }] }))).toEqual([]);
    expect(parseFactCheckNotes(JSON.stringify({ notes: [{ kind: "error", message: "" }] }))).toEqual([]);
  });

  it("caps parsed notes at eight", () => {
    const notes = Array.from({ length: 12 }, (_, i) => ({ kind: "error", message: `Issue ${i}` }));
    expect(parseFactCheckNotes(JSON.stringify({ notes }))).toHaveLength(8);
  });
});

describe("aggregateNotes", () => {
  it("keeps a note with two-model quorum and drops a singleton", () => {
    const result = aggregateNotes([[note("a"), note("a", "Solo")], [note("b")], [note("c")] ]);
    expect(result).toEqual([{ ...note("a"), agreed: 3, agreed_models: ["a", "b", "c"] }]);
  });

  it("deduplicates within a model by noteKey and caps output", () => {
    expect(noteKey(note("a"))).toBe(noteKey(note("b")));
    const votes = Array.from({ length: 3 }, (_, model) => Array.from({ length: 10 }, (_, i) => note(String(model), `Issue ${i}`)));
    expect(aggregateNotes(votes)).toHaveLength(8);
  });
});

describe("mergeAgentNotes", () => {
  const empty: FactCheck = { automatic: { notes: [], models: [], checked_at: "now" }, agent_notes: [], verdict: null, grade: null };

  it("tracks distinct council agreement and only decides after three models", () => {
    const first = mergeAgentNotes(empty, [note("ignored", "Wrong date")], "codex");
    expect(first.verdict).toBeNull();
    expect(first.agent_notes).toHaveLength(1);
    const second = mergeAgentNotes(first, [note("ignored", "Wrong date")], "muse");
    expect(second.agent_notes[0].agreed).toBe(2);
    const third = mergeAgentNotes(second, [], "claude");
    expect(third.verdict).toBe("fail");
  });

  it("keeps a dismissed flag unresolved until its original checker withdraws it", () => {
    let result = mergeAgentNotes(empty, [note("ignored")], "codex");
    result = mergeAgentNotes(result, [], "muse");
    result = mergeAgentNotes(result, [], "claude");
    expect(result.verdict).toBe("fail");
    result = mergeAgentNotes(result, [], "codex");
    expect(result.verdict).toBe("pass");
    expect(result.grade?.score).toBe("B");
    expect(result.grade?.caught_by.quickdraw).toBe(1);
  });

  it("passes only after three clean council votes", () => {
    const first = mergeAgentNotes(empty, [], "codex");
    const second = mergeAgentNotes(first, [], "muse");
    const result = mergeAgentNotes(second, [], "claude");
    expect(result.verdict).toBe("pass");
    expect(result.grade?.score).toBe("A");
    expect(result.grade?.tags).toContain("format:podcast");
  });

  it("grades one minor flag C, one major D, and multiple major flags F", () => {
    const grade = (severity: "minor" | "major", count: number) => {
      let result = empty;
      for (const model of ["codex", "muse", "claude"]) {
        result = mergeAgentNotes(result, Array.from({ length: count }, (_, i) => ({ ...note(model, `Issue ${i}`), severity })), model);
      }
      return result.grade?.score;
    };
    expect(grade("minor", 1)).toBe("C");
    expect(grade("major", 1)).toBe("D");
    expect(grade("major", 2)).toBe("F");
  });
});

describe("runFactCheck", () => {
  it("aggregates when all three free models succeed", async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async () => apiResponse([{ kind: "error", message: "Wrong date" }]));
    const result = await run(fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(result.automatic?.notes[0].agreed).toBe(3);
  });

  it("aggregates when two models agree", async () => {
    const fetchImpl = vi.fn<typeof fetch>()
      .mockImplementationOnce(async () => apiResponse([{ kind: "error", message: "Wrong date" }]))
      .mockImplementationOnce(async () => apiResponse([{ kind: "error", message: "Wrong date" }]))
      .mockRejectedValueOnce(new Error("offline"));
    const result = await run(fetchImpl);
    expect(result.automatic?.notes[0].agreed).toBe(2);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("uses the paid fallback when one free model succeeds", async () => {
    const fetchImpl = vi.fn<typeof fetch>()
      .mockImplementationOnce(async () => apiResponse([{ kind: "error", message: "Wrong date" }]))
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new Error("offline"))
      .mockImplementationOnce(async () => apiResponse([{ kind: "error", message: "Wrong date" }]));
    const result = await run(fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
    expect(JSON.parse(String(fetchImpl.mock.calls[3][1]?.body)).model).toBe("anthropic/claude-sonnet-4.5");
    expect(result.automatic?.notes[0].agreed).toBe(2);
  });

  it("uses the paid fallback when no free model succeeds", async () => {
    const fetchImpl = vi.fn<typeof fetch>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new Error("offline"))
      .mockRejectedValueOnce(new Error("offline"))
      .mockImplementationOnce(async () => apiResponse([{ kind: "error", message: "Wrong date" }]));
    await run(fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it("skips network calls when key or briefing is missing", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const noKey = await runFactCheck({ script: "script", briefingSnapshot: "source", config: { openRouterApiKey: null }, fetchImpl });
    const noBriefing = await runFactCheck({ script: "script", briefingSnapshot: "", config: { openRouterApiKey: "key" }, fetchImpl });
    expect(noKey.automatic?.notes).toEqual([]);
    expect(noBriefing.automatic?.notes).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
