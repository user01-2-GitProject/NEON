import { buildSpec, cleanTitle, confirmText, draftHasContent, driveRun, EMPTY_DRAFT, HOSTS, outOfEpisodes, parseSavedDraft, STEPS, stepError, withKind } from "../lib/creator";
import { squareCrop } from "../lib/episode-art";

const draft = { ...EMPTY_DRAFT, title: "  N.E.O.N. - Sunday   Markets ", about: "What moved the market this week. Without jargon.", audience: "Casual investors" };

test("six questions, each with a check", () => {
  expect(STEPS.map((s) => s.id)).toEqual(["title", "kind", "about", "audience", "host", "schedule"]);
  expect(stepError("title", EMPTY_DRAFT)).toMatch(/name/);
  expect(stepError("title", draft)).toBeNull();
  expect(stepError("about", { ...draft, about: "short" })).toMatch(/more/);
  expect(stepError("host", { ...draft, host: "nobody" })).toMatch(/Pick a host/);
  expect(stepError("schedule", { ...draft, cadence: "daily", time: "8am" })).toMatch(/08:00/);
  expect(stepError("schedule", { ...draft, cadence: "daily", time: "18:30" })).toBeNull();
  expect(stepError("schedule", { ...draft, cadence: "manual", time: "nonsense" })).toBeNull();
});

test("the spec matches what the website's /api/shows/spec expects", () => {
  expect(cleanTitle(draft.title)).toBe("Sunday Markets");
  const spec = buildSpec({ ...draft, kind: "markets", host: "ellen", hostName: "Sam", cadence: "weekdays", time: "07:15", minutes: 10 }, "America/Detroit");
  expect(spec).toMatchObject({
    title: "Sunday Markets",
    tagline: "What moved the market this week.",
    hosts: [{ name: "Sam", voice: "edge:en-US-AvaNeural" }],
    cadence: "weekdays",
    schedule_time: "07:15",
    timezone: "America/Detroit",
    target_minutes: 10,
    narration_mode: "auto",
    image_url: "",
    pronunciations: [],
  });
  expect(spec.body).toContain("## About the show\nWhat moved the market this week.");
  expect(spec.body).toContain("## Who it's for\nCasual investors");
  expect(spec.body).toContain("## Format\nMarkets");
  // Every host is a free Edge voice.
  expect(HOSTS.every((h) => h.voice.startsWith("edge:"))).toBe(true);
  // Blank host name uses the preset's name; manual shows keep a valid time.
  const plain = buildSpec({ ...draft, cadence: "manual", time: "" }, "");
  expect(plain.hosts[0].name).toBe("Sterling");
  expect(plain.schedule_time).toBe("08:00");
  expect(plain.timezone).toBe("UTC");
  expect(buildSpec({ ...draft, audience: "" }, "UTC").body).not.toContain("Who it's for");
});

test("picking a kind suggests a host unless one was picked by hand", () => {
  expect(withKind(EMPTY_DRAFT, "truecrime", false).host).toBe("charles");
  expect(withKind({ ...EMPTY_DRAFT, host: "maeve" }, "truecrime", true).host).toBe("maeve");
});

test("generate-now confirmation states the daily allowance", () => {
  expect(confirmText(null)).toMatch(/few minutes/);
  expect(confirmText({ episodes_today: 0, episode_limit: null, role: "owner" })).toMatch(/few minutes/);
  expect(confirmText({ episodes_today: 3, episode_limit: 5, role: "member" })).toBe("This uses 1 of your 2 episodes left today. It takes a few minutes.");
  expect(confirmText({ episodes_today: 4, episode_limit: 5, role: "member" })).toMatch(/1 episode left/);
  expect(confirmText({ episodes_today: 5, episode_limit: 5, role: "member" })).toMatch(/today's 5 episodes/);
  expect(outOfEpisodes({ episodes_today: 5, episode_limit: 5, role: "member" })).toBe(true);
  expect(outOfEpisodes({ episodes_today: 50, episode_limit: null, role: "owner" })).toBe(false);
});

const noDelay = async () => {};

test("driveRun waits for the script, then records until complete", async () => {
  const statuses = [{ status: "running" }, { status: "running" }, { status: "done", episodeId: "ep-1" }];
  const audio = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  const stages: string[] = [];
  const result = await driveRun("run-1", { run: async () => statuses.shift()!, audio }, { delay: noDelay, onStage: (s, n) => stages.push(n ? `${s}:${n}` : s) });
  expect(result).toEqual({ stage: "done", episodeId: "ep-1" });
  expect(audio).toHaveBeenCalledTimes(3);
  expect(audio).toHaveBeenCalledWith("ep-1", "run-1");
  expect(stages).toEqual(["writing", "recording:1", "recording:2", "recording:3"]);
});

test("driveRun resumes recording, reports failures and stops when cancelled", async () => {
  // Already recording from an earlier visit (running with an episode): straight to audio.
  const audio = jest.fn().mockResolvedValue(true);
  expect(await driveRun("r", { run: async () => ({ status: "running", episodeId: "ep" }), audio }, { delay: noDelay })).toEqual({ stage: "done", episodeId: "ep" });

  expect(await driveRun("r", { run: async () => ({ status: "failed", error: "Claude was busy" }), audio }, { delay: noDelay })).toEqual({ stage: "failed", error: "Claude was busy" });
  expect(await driveRun("r", { run: async () => ({ status: "cancelled" }), audio }, { delay: noDelay })).toEqual({ stage: "cancelled" });
  expect(
    await driveRun("r", { run: async () => ({ status: "done", episodeId: "ep" }), audio: async () => { throw new Error("Free voice failed"); } }, { delay: noDelay }),
  ).toEqual({ stage: "failed", error: "Free voice failed" });
  expect(await driveRun("r", { run: async () => ({ status: "running" }), audio }, { delay: noDelay, maxPolls: 3 })).toMatchObject({ stage: "failed" });

  let cancelled = false;
  const slowAudio = jest.fn(async () => {
    cancelled = true;
    return false;
  });
  expect(await driveRun("r", { run: async () => ({ status: "done", episodeId: "ep" }), audio: slowAudio }, { delay: noDelay, isCancelled: () => cancelled })).toEqual({ stage: "cancelled" });
  expect(slowAudio).toHaveBeenCalledTimes(1);
});

test("saved drafts read back safely", () => {
  expect(parseSavedDraft(null)).toBeNull();
  expect(parseSavedDraft("not json")).toBeNull();
  // An untouched creator isn't worth keeping.
  expect(parseSavedDraft(JSON.stringify({ draft: EMPTY_DRAFT, index: 0 }))).toBeNull();
  expect(draftHasContent(EMPTY_DRAFT)).toBe(false);
  const saved = parseSavedDraft(
    JSON.stringify({ draft: { title: "Night Shift", kind: "weird", host: "nobody", minutes: 7, cadence: "daily", about: "x".repeat(900) }, index: 99, hostTouched: true, savedAt: "2026-12-08T15:42:00.000Z" }),
  );
  expect(saved).toMatchObject({ index: STEPS.length, hostTouched: true, savedAt: "2026-12-08T15:42:00.000Z" });
  expect(saved?.draft).toMatchObject({ title: "Night Shift", kind: "news", host: "sterling", minutes: 5, cadence: "daily" });
  expect(saved?.draft.about).toHaveLength(600);
});

test("episode art is centre-cropped to a square", () => {
  expect(squareCrop(4000, 3000)).toEqual({ originX: 500, originY: 0, width: 3000, height: 3000 });
  expect(squareCrop(1080, 1920)).toEqual({ originX: 0, originY: 420, width: 1080, height: 1080 });
});

test("completed audio on a held draft stays in review", async () => {
  const result = await driveRun("r", {
    run: async () => ({ status: "done", episodeId: "ep" }),
    audio: async () => ({ complete: true, published: false }),
  }, { delay: noDelay });
  expect(result).toEqual({ stage: "review", episodeId: "ep" });
});
