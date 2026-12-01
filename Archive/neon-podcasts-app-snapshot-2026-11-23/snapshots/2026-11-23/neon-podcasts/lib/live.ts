export type LiveAgent = {
  id: string;
  name: string;
  seat: string;
  role: string;
  system_prompt: string;
  voice_id: string | null;
  sort_order: number;
};

export type LiveTurn = {
  speakerType: "user" | "agent";
  agentId: string | null;
  text: string;
};

export function trimLiveTranscript(turns: LiveTurn[], maxTurns = 20): LiveTurn[] {
  return turns.slice(Math.max(0, turns.length - Math.max(0, maxTurns)));
}

export function buildAgentPrompt(topic: string, turns: LiveTurn[], agent: LiveAgent): string {
  const transcript = trimLiveTranscript(turns)
    .map((turn) => `${turn.speakerType === "user" ? "User" : "Agent"}: ${turn.text}`)
    .join("\n");
  return [
    `Topic: ${topic}`,
    `Your seat: ${agent.seat}`,
    `Your role: ${agent.role}`,
    `Your instructions: ${agent.system_prompt}`,
    "Conversation so far:",
    transcript || "(no prior turns)",
    "Return only the spoken reply. No markdown, stage directions, or speaker labels. Use no more than 120 words.",
  ].join("\n");
}

export function chooseAgent(agents: LiveAgent[], turns: LiveTurn[]): LiveAgent {
  if (!agents.length) throw new Error("No active live agents");
  return [...agents].sort((a, b) => {
    const count = (agent: LiveAgent) => turns.filter((turn) => turn.speakerType === "agent" && turn.agentId === agent.id).length;
    return count(a) - count(b) || a.sort_order - b.sort_order;
  })[0];
}

export function toLiveTurn(row: { speaker_type: "user" | "agent"; agent_id: string | null; text: string }): LiveTurn {
  return { speakerType: row.speaker_type, agentId: row.agent_id, text: row.text };
}
