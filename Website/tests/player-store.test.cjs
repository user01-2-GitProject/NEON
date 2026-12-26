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

test("public episodes play through the site-wide player, not a page's own audio", () => {
  const read = (path) => readFileSync(path, "utf8");
  assert.match(read("app/layout.tsx"), /<MiniPlayer \/>/);
  for (const page of ["components/EpisodePlayer.tsx", "components/EpisodeAudio.tsx", "app/[show]/page.tsx"]) {
    assert.doesNotMatch(read(page), /<audio/, page);
  }
});
