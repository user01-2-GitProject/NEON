// NEON's own play counter (lib/plays.ts) and the show's Listen-on links
// (lib/listen-links.ts), jimmy 2026-12-15.
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { playSource, startsPlayback, recordPlay, episodePlayStats, playsLabel } = require("../lib/plays.ts");
const { parseListenLink } = require("../lib/listen-links.ts");

test("plays are credited to the app that fetched the audio", () => {
  assert.equal(playSource({ userAgent: "Mozilla/5.0 Chrome/131", tag: "web" }), "website");
  assert.equal(playSource({ userAgent: "AppleCoreMedia/1.0.0.21E236 (iPhone)" }), "apple");
  assert.equal(playSource({ userAgent: "Podcasts/1650.20 CFNetwork/1.0" }), "apple");
  assert.equal(playSource({ userAgent: "Mozilla/5.0 Safari", referer: "https://embed.podcasts.apple.com/us/podcast/x/id1" }), "apple");
  assert.equal(playSource({ userAgent: "Spotify/8.9.0 Android" }), "spotify");
  assert.equal(playSource({ userAgent: "Overcast/3.0" }), "overcast");
  assert.equal(playSource({ userAgent: "Mozilla/5.0", referer: "https://neon.example/episodes/1", siteHost: "neon.example" }), "website");
  assert.equal(playSource({ userAgent: "Mozilla/5.0" }), "other");
  assert.equal(playSource({ userAgent: "Googlebot/2.1" }), null);
});

test("only the fetch that starts a listen counts", () => {
  assert.equal(startsPlayback(null), true);
  assert.equal(startsPlayback("bytes=0-"), true);
  assert.equal(startsPlayback("bytes=0-1"), true);
  assert.equal(startsPlayback("bytes=5000-"), false);
});

test("a play is one row per listener per episode per day, and the IP is never stored", async () => {
  const calls = [];
  const db = async (strings, ...values) => { calls.push({ text: strings.join("?"), values }); return []; };
  const req = new Request("https://neon.example/api/episodes/ep1/audio?feed=t&src=web", {
    headers: { "user-agent": "Mozilla/5.0", "cf-connecting-ip": "203.0.113.9" },
  });
  await recordPlay(db, req, "ep1", new Date("2026-12-15T12:00:00Z"));
  assert.equal(calls.length, 1);
  assert.match(calls[0].text, /insert or ignore into episode_plays/);
  const [episode, day, listener, source] = calls[0].values;
  assert.deepEqual([episode, day, source], ["ep1", "2026-12-15", "website"]);
  assert.match(listener, /^[0-9a-f]{24}$/);
  assert.ok(!calls[0].values.includes("203.0.113.9"));
});

test("counting never breaks the audio, and stats read zero before the migration", async () => {
  const broken = async () => { throw new Error("no such table: episode_plays"); };
  await recordPlay(broken, new Request("https://x/a?feed=t", { headers: { "user-agent": "Spotify/1" } }), "ep1");
  assert.deepEqual(await episodePlayStats(broken, "ep1"), { total: 0, bySource: [] });
  const ok = async () => [{ source: "apple", plays: 3 }, { source: "website", plays: "5" }];
  const stats = await episodePlayStats(ok, "ep1");
  assert.equal(stats.total, 8);
  assert.equal(stats.bySource[0].label, "NEON website");
  assert.equal(playsLabel(1), "1 play");
  assert.equal(playsLabel(1200), "1,200 plays");
});

test("public audio fetches are counted after the response, not before it", () => {
  const route = readFileSync("app/api/episodes/[id]/audio/route.ts", "utf8");
  assert.match(route, /feedToken && req\.method === "GET" && startsPlayback/);
  assert.match(route, /after\(\(\) => recordPlay\(sql, req, id\)\)/);
  // The players load audio only on play, so a page view is never a play.
  assert.match(readFileSync("components/EpisodePlayer.tsx", "utf8"), /preload="none"/);
  assert.match(readFileSync("components/AudioPlayer.tsx", "utf8"), /preload="none"/);
});

test("Listen-on links keep only real Apple Podcasts and Spotify show pages", () => {
  assert.deepEqual(parseListenLink("apple", "https://podcasts.apple.com/us/podcast/booked-and-cooked/id1234567890?uo=4"), {
    value: "https://podcasts.apple.com/us/podcast/booked-and-cooked/id1234567890",
  });
  assert.deepEqual(parseListenLink("spotify", "https://open.spotify.com/show/0123456789abcdefghijkl?si=x"), {
    value: "https://open.spotify.com/show/0123456789abcdefghijkl",
  });
  assert.deepEqual(parseListenLink("apple", ""), { value: null });
  assert.ok("error" in parseListenLink("apple", "https://evil.example/podcast/id1"));
  assert.ok("error" in parseListenLink("spotify", "javascript:alert(1)"));
  assert.ok("error" in parseListenLink("spotify", "https://open.spotify.com/episode/0123456789abcdefghijkl"));
});
