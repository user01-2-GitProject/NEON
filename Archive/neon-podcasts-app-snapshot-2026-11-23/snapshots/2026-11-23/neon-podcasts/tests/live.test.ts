import { describe, expect, it } from "vitest";
import { buildAgentPrompt, chooseAgent, trimLiveTranscript, type LiveAgent, type LiveTurn } from "@/lib/live";

const agents: LiveAgent[] = [
  { id: "host", name: "Host", seat: "host", role: "host", system_prompt: "Keep it moving.", voice_id: null, sort_order: 0 },
  { id: "analyst", name: "Analyst", seat: "analyst", role: "analyst", system_prompt: "Use evidence.", voice_id: null, sort_order: 1 },
];
const turns: LiveTurn[] = [
  { speakerType: "user", agentId: null, text: "one" },
  { speakerType: "agent", agentId: "host", text: "two" },
  { speakerType: "user", agentId: null, text: "three" },
];

describe("live turn rules", () => {
  it("keeps only the newest turns", () => expect(trimLiveTranscript(turns, 2)).toEqual(turns.slice(1)));
  it("includes topic, role, instructions, and transcript in the spoken prompt", () => {
    const prompt = buildAgentPrompt("AI safety", turns, agents[1]);
    expect(prompt).toContain("AI safety");
    expect(prompt).toContain("analyst");
    expect(prompt).toContain("Use evidence.");
    expect(prompt).toContain("one");
    expect(prompt).toContain("only the spoken reply");
  });
  it("breaks agent-count ties by sort order", () => {
    expect(chooseAgent(agents, turns).id).toBe("analyst");
  });
});
