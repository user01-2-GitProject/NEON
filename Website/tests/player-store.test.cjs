const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

// Just enough of a browser: an audio element that plays when asked.
class FakeAudio extends EventTarget {
  paused = true; currentTime = 0; duration = NaN; error = null; loads = 0;
  removeAttribute() { this.src = ""; }
  load() { this.loads += 1; this.error = null; }
  async play() { this.paused = false; this.dispatchEvent(new Event("playing")); }
  pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event("pause")); } }
  at(time, duration = 400) {
    this.duration = duration; this.currentTime = time;
    this.dispatchEvent(new Event("loadedmetadata")); this.dispatchEvent(new Event("timeupdate"));
  }
}
const made = [];
globalThis.Audio = class extends FakeAudio { constructor() { super(); made.push(this); } };
globalThis.window = new EventTarget();
let onPage = {};
globalThis.document = Object.assign(new EventTarget(), { querySelectorAll: (tag) => onPage[tag] ?? [] });

const store = require("../lib/player-store.ts");
const track = (id) => ({ id, src: `/api/audio/${id}.mp3?token=t`, title: `Episode ${id}`, showTitle: "Show", art: "/art.png" });
beforeEach(() => store.closeEpisode());

test("one audio element, outside every page, keeps its place", () => {
  assert.equal(made.length, 0, "nothing loads until someone presses play");
  store.toggleEpisode(track("a"));
  made[0].at(22);
  // Opening another page takes the episode's own controls off the screen.
  const controls = {};
  store.reportControls(controls, "a");
  assert.equal(store.playerState().onPage, true);
  store.reportControls(controls, null);
  const state = store.playerState();
  assert.deepEqual([state.playing, state.time, state.onPage, state.track.id], [true, 22, false, "a"]);
  store.toggleEpisode(track("b"));
  assert.equal(made.length, 1);
  assert.equal(made[0].src, "/api/audio/b.mp3?token=t&src=web");
  assert.equal(store.playerState().time, 0);
});

test("the same button pauses and resumes; closing puts the player away", () => {
  store.toggleEpisode(track("a"));
  made[0].at(30);
  store.toggleEpisode(track("a"));
  assert.equal(store.playerState().playing, false);
  store.toggleEpisode(track("a"));
  assert.deepEqual([store.playerState().playing, store.playerState().time], [true, 30]);
  store.closeEpisode();
  assert.equal(store.playerState().track, null);
  assert.equal(made[0].paused, true);
});

test("a failed load is loaded again from the same place", () => {
  store.toggleEpisode(track("a"));
  const el = made[0];
  el.at(50);
  el.error = { code: 2 }; el.paused = true;
  el.dispatchEvent(new Event("error"));
  assert.equal(store.playerState().failed, true);
  const loads = el.loads;
  el.currentTime = 0;
  store.toggleEpisode(track("a"));
  assert.deepEqual([el.loads, el.currentTime, store.playerState().failed], [loads + 1, 50, false]);
});

test("only one thing plays at a time, and silent videos don't count", () => {
  let told = 0;
  window.addEventListener(store.EPISODE_PLAY_EVENT, () => { told += 1; });
  const preview = Object.assign(new FakeAudio(), { paused: false });
  onPage = { audio: [preview] };
  store.toggleEpisode(track("a"));
  assert.equal(preview.paused, true);
  assert.equal(told, 1, "NEON Live is told to tune out");

  const starts = (tagName) => {
    const event = new Event("play");
    Object.defineProperty(event, "target", { value: { tagName } });
    document.dispatchEvent(event);
  };
  // The spinning official badge starts when it scrolls into view, which paused
  // the podcast every time someone scrolled the home page.
  starts("VIDEO");
  assert.equal(store.playerState().playing, true);
  starts("AUDIO");
  assert.equal(store.playerState().playing, false);
});

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), size: () => m.size }; };
const soon = () => new Promise((done) => setTimeout(done, 5));
const answers = (body) => { globalThis.fetch = async () => ({ ok: true, json: async () => body }); };

test("the next episode plays by itself after a short question, and a pick keeps the rest of the queue", async (t) => {
  answers({ episodes: [track("b"), track("c"), track("d"), track("e")] });
  store.toggleEpisode(track("a"));
  await soon();
  assert.deepEqual(store.playerState().queue.map((t) => t.id), ["b", "c", "d", "e"]);
  globalThis.fetch = async () => { throw new Error("offline"); };
  store.toggleEpisode(track("c"));
  assert.deepEqual(store.playerState().queue.map((t) => t.id), ["d", "e"]);
  const end = () => { made[0].paused = true; made[0].dispatchEvent(new Event("ended")); };
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const wait = (seconds) => { for (let i = 0; i < seconds; i++) t.mock.timers.tick(1000); };
  end();
  assert.deepEqual([store.playerState().track.id, store.playerState().ended], ["c", { next: store.PAUSE_BEFORE_NEXT }]);
  wait(3);
  assert.deepEqual(store.playerState().ended, { next: store.PAUSE_BEFORE_NEXT - 3 });
  wait(store.PAUSE_BEFORE_NEXT - 3);
  assert.deepEqual([store.playerState().track.id, store.playerState().playing, store.playerState().ended], ["d", true, null]);
  // Sharing stops the count: the next one waits to be asked for.
  end();
  store.holdNext();
  wait(20);
  assert.deepEqual([store.playerState().track.id, store.playerState().ended], ["d", { next: null }]);
  // A locked phone goes straight on.
  store.toggleEpisode(track("d"));
  document.visibilityState = "hidden";
  end();
  document.visibilityState = "visible";
  assert.deepEqual([store.playerState().track.id, store.playerState().playing, store.playerState().queue.length], ["e", true, 0]);
  // Nothing follows the last one: only the question.
  end();
  wait(20);
  assert.deepEqual([store.playerState().track.id, store.playerState().playing, store.playerState().ended], ["e", false, { next: null }]);
});

test("NEON Live: the sign is lit only while a song is really on", async () => {
  const now = Date.now();
  const song = (started, seconds) => ({ on: true, at: new Date(now).toISOString(), dj: "Ruby Reed", now: { title: "Lamplight", src: "/songs/1.mp3", seconds, started_at: new Date(now - started * 1000).toISOString() } });
  answers(song(40, 180));
  store.toggleStation();
  assert.equal(store.playerState().station.on, false, "dark until it answers");
  await soon();
  let state = store.playerState();
  assert.deepEqual([state.station, state.track.title, state.playing], [{ on: true, dj: "Ruby Reed" }, "Lamplight", true]);
  made[0].at(0, 180);
  assert.ok(made[0].currentTime >= 40 && made[0].currentTime < 42, "joins mid-song");
  // The song ended and nothing has taken its place.
  answers(song(200, 180));
  made[0].dispatchEvent(new Event("ended"));
  await soon();
  state = store.playerState();
  assert.deepEqual([state.station.on, state.playing, state.track.title], [false, false, "Off the air right now"]);
  // An episode takes over.
  answers({ episodes: [] });
  store.toggleEpisode(track("a"));
  assert.equal(store.playerState().station, null);
});

test("NEON Live: names what's on, moves on by the clock, and stays in line", async () => {
  const now = Date.now(), iso = (seconds) => new Date(now + seconds * 1000).toISOString();
  const cue = (at, title, kind = "song") => ({ at, title, by: null, dj: "Dot", kind });
  const next = { src: "/reel-2.mp3", seconds: 100, started_at: iso(0.1), until: iso(100.1), cues: [cue(0, "Second reel")] };
  let asked = 0;
  answers({ on: true, at: iso(0), dj: "Dot", now: { title: "Lamplight", src: "/reel-1.mp3", seconds: 200, started_at: iso(-50), until: iso(60), cues: [cue(0, "Hello", "talk"), cue(20, "Lamplight"), cue(51, "Porch Light")] }, next });
  const reply = globalThis.fetch;
  globalThis.fetch = (...args) => { asked += 1; return reply(...args); };
  store.toggleStation();
  await soon();
  const el = made[0];
  el.at(50.2, 200);
  assert.equal(store.playerState().track.title, "Lamplight");
  el.at(51.2, 200);
  assert.equal(store.playerState().track.title, "Porch Light", "named from the list, without asking");
  assert.equal(asked, 1);
  // Three tenths of a second behind the others: a touch faster, never a jump.
  const real = Date.now;
  try {
    Date.now = () => real() + 2000;
    el.currentTime = 50 + (Date.now() - now) / 1000 - 0.3;
    el.dispatchEvent(new Event("timeupdate"));
    assert.equal(el.playbackRate, 1.03);
    // The reel gives way before its end, and the next one starts with no question asked first.
    Date.now = () => real() + 60_000;
    el.dispatchEvent(new Event("timeupdate"));
    assert.deepEqual([el.src, store.playerState().track.title, store.playerState().playing, asked], ["/reel-2.mp3", "Second reel", true, 1]);
  } finally { Date.now = real; }
});

test("the place is kept in this browser, except for an episode only its maker can hear", () => {
  globalThis.localStorage = memory();
  store.toggleEpisode({ ...track("a"), src: "/api/episodes/a/audio?feed=x" });
  made[0].at(75);
  store.pauseEpisode();
  const saved = JSON.parse(localStorage.getItem("neon-player"));
  assert.deepEqual([saved.track.id, saved.time, saved.playing], ["a", 75, false]);
  store.closeEpisode();
  assert.equal(localStorage.getItem("neon-player"), null);
  store.toggleEpisode({ ...track("draft"), src: "/api/episodes/draft/audio" });
  store.pauseEpisode();
  assert.equal(localStorage.size(), 0);
  delete globalThis.localStorage;
});

test("the player goes to the nearest corner, by hand or by arrow key", () => {
  const { nearestCorner, cornerByKey } = require("../lib/player-place.ts");
  const screen = { width: 1000, height: 700 };
  const at = (left, top) => nearestCorner({ left, top, width: 340, height: 64 }, screen);
  assert.deepEqual([at(0, 0), at(600, 10), at(20, 600), at(640, 610)], ["top-left", "top-right", "bottom-left", "bottom-right"]);
  assert.deepEqual(["ArrowUp", "ArrowLeft", "ArrowRight", "Tab"].map((k) => cornerByKey("bottom-right", k)), ["top-right", "bottom-left", "bottom-right", null]);
});

test("public episodes play through the site-wide player, not a page's own audio", () => {
  const read = (path) => readFileSync(path, "utf8");
  assert.match(read("app/layout.tsx"), /<MiniPlayer \/>/);
  for (const page of ["components/EpisodePlayer.tsx", "components/EpisodeAudio.tsx", "app/[show]/page.tsx"]) {
    assert.doesNotMatch(read(page), /<audio/, page);
  }
});
