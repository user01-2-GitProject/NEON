import { DEMO_TOKEN, DEMO_TURN_EVERY_MS, DemoHttpError, demoRequest, isDemoToken, resetDemo, setDemoAudioUri } from "../lib/demo";
import type { BrowseShow, FeedEpisode, LiveTurn } from "../lib/api";

const T0 = 1_000_000;
beforeEach(() => {
  setDemoAudioUri("file:///preview.wav");
  resetDemo(T0);
});

test("only the preview token is a demo token", () => {
  expect(isDemoToken(DEMO_TOKEN)).toBe(true);
  expect(isDemoToken("npt_" + "a".repeat(64))).toBe(false);
  expect(isDemoToken(null)).toBe(false);
});

test("browse lists shows with follow state, and rails on request", () => {
  const plain = demoRequest("/api/browse") as { shows: BrowseShow[]; rails?: unknown };
  expect(plain.shows.length).toBeGreaterThan(3);
  expect(plain.rails).toBeUndefined();
  expect(plain.shows.filter((s) => s.following).map((s) => s.id)).toEqual(["demo-show-1", "demo-show-3"]);
  const withRails = demoRequest("/api/browse?rails=1") as { rails: { your_shows: unknown[]; fresh_episodes: unknown[] } };
  expect(withRails.rails.your_shows).toHaveLength(2);
  expect(withRails.rails.fresh_episodes.length).toBeGreaterThan(0);
});

test("follow and unfollow change browse and the following feed", () => {
  demoRequest("/api/subscriptions", { method: "POST", body: JSON.stringify({ show_id: "demo-show-6" }) });
  demoRequest("/api/subscriptions/demo-show-1", { method: "DELETE" });
  const { shows } = demoRequest("/api/browse") as { shows: BrowseShow[] };
  expect(shows.filter((s) => s.following).map((s) => s.id).sort()).toEqual(["demo-show-3", "demo-show-6"]);
  const { episodes } = demoRequest("/api/following") as { episodes: FeedEpisode[] };
  expect(new Set(episodes.map((e) => e.show_id))).toEqual(new Set(["demo-show-3", "demo-show-6"]));
});

test("a show's episodes are playable with the preview clip", () => {
  const detail = demoRequest("/api/browse/demo-feed-2") as { show: { title: string }; episodes: FeedEpisode[] };
  expect(detail.show.title).toBe("5:01 Diamond Hands");
  expect(detail.episodes).toHaveLength(3);
  expect(detail.episodes.every((e) => e.audio_url === "file:///preview.wav")).toBe(true);
});

test("unknown shows and routes are 404s", () => {
  expect(() => demoRequest("/api/browse/nope")).toThrow(DemoHttpError);
  try {
    demoRequest("/api/does-not-exist");
  } catch (e) {
    expect((e as DemoHttpError).status).toBe(404);
  }
});

describe("live show", () => {
  const turns = (after: number, now: number) =>
    (demoRequest(`/api/live/demo-live-1/turns?after=${after}`, {}, now) as { turns: LiveTurn[] }).turns;

  test("lists sessions in every state", () => {
    const { sessions } = demoRequest("/api/live/sessions") as { sessions: { status: string }[] };
    expect(sessions.map((s) => s.status).sort()).toEqual(["ended", "live", "scheduled"]);
  });

  test("the transcript grows over time and polling with after= only returns new turns", () => {
    expect(turns(0, T0)).toHaveLength(1);
    const later = turns(0, T0 + 3 * DEMO_TURN_EVERY_MS);
    expect(later.map((t) => t.seq)).toEqual([1, 2, 3, 4]);
    expect(turns(4, T0 + 3 * DEMO_TURN_EVERY_MS)).toEqual([]);
    expect(later.filter((t) => t.kind === "speech").every((t) => t.audio_status === "ready")).toBe(true);
  });

  test("listeners must join before chatting, cannot speak, and chat lands in order", () => {
    const now = T0 + DEMO_TURN_EVERY_MS;
    expect(() => demoRequest("/api/live/demo-live-1/turns", { method: "POST", body: JSON.stringify({ kind: "chat", text: "hi" }) }, now)).toThrow("Join first.");
    demoRequest("/api/live/demo-live-1/join", { method: "POST", body: JSON.stringify({ display_name: "Jim" }) }, now);
    expect(() => demoRequest("/api/live/demo-live-1/turns", { method: "POST", body: JSON.stringify({ kind: "speech", text: "hi" }) }, now)).toThrow(/Listeners/);
    const { seq } = demoRequest("/api/live/demo-live-1/turns", { method: "POST", body: JSON.stringify({ kind: "chat", text: "hello" }) }, now) as { seq: number };
    expect(seq).toBe(3);
    const after = turns(0, T0 + 2 * DEMO_TURN_EVERY_MS);
    expect(after.map((t) => t.seq)).toEqual([1, 2, 3, 4]);
    expect(after[2].text).toBe("hello");
    const detail = demoRequest("/api/live/demo-live-1") as { participants: { display_name: string }[] };
    expect(detail.participants.map((p) => p.display_name)).toContain("Jim");
  });

  test("a scheduled room can't be joined", () => {
    expect(() => demoRequest("/api/live/demo-live-2/join", { method: "POST", body: "{}" })).toThrow(/isn't live/);
  });
});
