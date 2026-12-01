import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Episode, Run } from "@/lib/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
import EpisodesPanel from "@/components/EpisodesPanel";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("fact-check episode controls", () => {
  it("copies persona prompts with the episode source material", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    const episode = { id: "episode-1", title: "Episode", script: "The claim.", show_notes: "", audio_url: null, duration_seconds: 60, byte_size: 0, status: "draft", scheduled_for: null, published_at: null, created_at: "2026-01-01" } as Episode;
    const run = { id: "run-1", episode_id: episode.id, briefing_snapshot: "Locked source.", fact_check: null } as Run;
    render(<EpisodesPanel initialEpisodes={[episode]} runs={[run]} />);
    fireEvent.click(screen.getByRole("button", { name: "Fact-check with Codex" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0][0]).toContain("Quickdraw");
    expect(writeText.mock.calls[0][0]).toContain("Locked source.");
    expect(writeText.mock.calls[0][0]).toContain("episode-1");
  });
});
