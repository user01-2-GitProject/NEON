import { formatTime, nextSpeed, positionFromTap, progress } from "../lib/playback";
import { MAX_FILLERS_IN_A_ROW, isAudible, isNearBottom, listenStartSeq, newViewerId, nextAudible, pickBumper, shouldFill } from "../lib/live-audio";
import { buildHome } from "../lib/home";
import { demoRequest, resetDemo } from "../lib/demo";
import type { LiveTurn } from "../lib/api";
import type { HomeRails } from "../lib/home";

test("formatTime", () => {
  expect(formatTime(0)).toBe("0:00");
  expect(formatTime(75.9)).toBe("1:15");
  expect(formatTime(3725)).toBe("1:02:05");
  expect(formatTime(NaN)).toBe("0:00");
  expect(formatTime(-3)).toBe("0:00");
});

test("nextSpeed cycles and recovers from unknown rates", () => {
  expect(nextSpeed(1)).toBe(1.25);
  expect(nextSpeed(2)).toBe(0.8);
  expect(nextSpeed(3)).toBe(1);
});

test("seek bar math clamps to the track", () => {
  expect(positionFromTap(50, 100, 600)).toBe(300);
  expect(positionFromTap(-5, 100, 600)).toBe(0);
  expect(positionFromTap(500, 100, 600)).toBe(600);
  expect(positionFromTap(10, 0, 600)).toBe(0);
  expect(progress(30, 60)).toBe(0.5);
  expect(progress(30, 0)).toBe(0);
});

const turn = (seq: number, over: Partial<LiveTurn> = {}): LiveTurn => ({
  seq,
  kind: "speech",
  text: `line ${seq}`,
  created_at: "",
  audio_status: "ready",
  audio_url: `/a/${seq}`,
  participant: { id: "p", display_name: "Ava", kind: "agent", role: "host" },
  ...over,
});

test("live listening only plays ready speech, in order", () => {
  const turns = [turn(1), turn(2, { kind: "chat" }), turn(3, { audio_status: "pending" }), turn(5), turn(4)];
  expect(turns.filter(isAudible).map((t) => t.seq)).toEqual([1, 5, 4]);
  expect(nextAudible(turns, 0)?.seq).toBe(1);
  expect(nextAudible(turns, 1)?.seq).toBe(4);
  expect(nextAudible(turns, 5)).toBeNull();
  expect(listenStartSeq(turns)).toBe(4);
  expect(listenStartSeq([turn(1, { kind: "chat" })])).toBe(0);
});

test("home builds from preview data and filters by genre", () => {
  resetDemo();
  const { rails } = demoRequest("/api/browse?rails=1") as { rails: HomeRails };
  const all = buildHome(rails, "all");
  expect(all.empty).toBe(false);
  expect(all.feature).not.toBeNull();
  const crime = buildHome(rails, "crime");
  expect(crime.grid.map((s) => s.title)).toEqual(["Never Hurt a Fly"]);
  const tech = buildHome(rails, "tech");
  expect(tech.empty).toBe(true); // only NEON's own shows carry genres today
});

test("isNearBottom: follow new lines only when the reader is already at the bottom", () => {
  // content 2000 tall, viewport 800: bottom offset is 1200
  expect(isNearBottom({ contentOffset: { y: 1200 }, contentSize: { height: 2000 }, layoutMeasurement: { height: 800 } })).toBe(true);
  expect(isNearBottom({ contentOffset: { y: 1100 }, contentSize: { height: 2000 }, layoutMeasurement: { height: 800 } })).toBe(true);
  // scrolled up to the Listen button at the top
  expect(isNearBottom({ contentOffset: { y: 0 }, contentSize: { height: 2000 }, layoutMeasurement: { height: 800 } })).toBe(false);
  expect(isNearBottom({ contentOffset: { y: 900 }, contentSize: { height: 2000 }, layoutMeasurement: { height: 800 } })).toBe(false);
});

describe("NEON Live filler", () => {
  it("fills with bumpers only when there are some, and not forever", () => {
    expect(shouldFill(3, 0)).toBe(true);
    expect(shouldFill(0, 0)).toBe(false);
    expect(shouldFill(3, MAX_FILLERS_IN_A_ROW)).toBe(false);
  });

  it("rotates through bumpers and wraps", () => {
    const b = ["a", "b", "c"];
    expect([0, 1, 2, 3, 4].map((i) => pickBumper(b, i))).toEqual(["a", "b", "c", "a", "b"]);
    expect(pickBumper([], 2)).toBeNull();
  });

  it("makes viewer ids the channel heartbeat accepts", () => {
    for (let i = 0; i < 20; i++) expect(newViewerId()).toMatch(/^[A-Za-z0-9_-]{8,64}$/);
    expect(newViewerId(() => 0)).toBe(`app${"0".repeat(21)}`);
  });
});
