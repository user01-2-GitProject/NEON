const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

// Drafts are the owner's working copy. The show page is public (guests may
// read it), so the queries behind it must filter by status — owner-gating the
// buttons in the panels is not access control, the rows would still ship in
// the page payload. The script and audio routes need the same gate, because
// a member could otherwise fetch a draft by id.
const page = readFileSync("app/shows/[id]/page.tsx", "utf8");
const scriptRoute = readFileSync("app/api/episodes/[id]/script/route.ts", "utf8");
const audioRoute = readFileSync("app/api/episodes/[id]/audio/route.ts", "utf8");
// The show page gates briefings, the pronunciation lexicon and the setup
// spec to owners — but the API reads behind the owner panels did not, so
// any signed-in member could fetch another show's workbench data by id.
const briefingRoute = readFileSync("app/api/shows/[id]/briefings/route.ts", "utf8");
const pronunciationRoute = readFileSync("app/api/shows/[id]/pronunciations/route.ts", "utf8");
const specRoute = readFileSync("app/api/shows/[id]/spec/route.ts", "utf8");
// The two plain show reads were missed by that fix: the list returned every
// show's full row, and the single-show read did too, so any signed-in member
// could harvest every show's setup guide and feed token in one call.
const showsRoute = readFileSync("app/api/shows/route.ts", "utf8");
const showRoute = readFileSync("app/api/shows/[id]/route.ts", "utf8");

test("the public show page lists published episodes only, except to the owner and the show's maker", () => {
  assert.match(page, /and \(\$\{manager\} or status = 'published'\)/);
  assert.match(page, /const manager = owner \|\| canManageOwnShow\(session, show\);/);
  // Briefings and check notes are owner-only on the same page.
  assert.match(page, /from show_briefings where show_id = \$\{id\} and \$\{owner\}/);
  assert.match(page, /from runs where show_id = \$\{id\} and \$\{manager\}/);
  // The run rows reach the maker's browser, so they carry no owner-only columns.
  assert.doesNotMatch(page, /select \* from runs/);
  assert.match(page, /where show_id = \$\{id\} and episode_id is not null and \$\{owner\}/);
});

test("the script download serves drafts to the owner and the show's maker only", () => {
  assert.match(scriptRoute, /select e\.title, e\.script, e\.show_notes, e\.status, s\.user_id/);
  assert.match(scriptRoute, /if \(row\.status !== "published"\)/);
  assert.match(scriptRoute, /currentCaller\(\{/);
  assert.match(scriptRoute, /runsShows\(caller\) \|\| \(row\.user_id && row\.user_id === caller\.userId\)/);
});

test("episode audio without a feed token streams drafts to the owner and the show's maker only", () => {
  assert.match(audioRoute, /select e\.title, e\.status, s\.user_id/);
  assert.match(audioRoute, /if \(!feedToken && row\.status !== "published"\)/);
  assert.match(audioRoute, /currentCaller\(\{/);
  assert.match(audioRoute, /runsShows\(caller\) \|\| \(row\.user_id && row\.user_id === caller\.userId\)/);
  // The public feed path is unchanged: published + matching rss token.
  assert.match(audioRoute, /e\.status = 'published' and s\.rss_token = \$\{feedToken\}/);
});

test("the show list never ships owner workbench fields", () => {
  // No full-row select, and the two fields that matter most — the setup
  // guide and the feed token — appear nowhere in the list route.
  assert.doesNotMatch(showsRoute, /select \* from shows/);
  assert.doesNotMatch(showsRoute, /rss_token/);
  assert.doesNotMatch(showsRoute, /style_guide/);
  assert.match(showsRoute, /select id, title, description, image_url, video_url,/);
});

test("the single-show read gates the full row behind show-manage access", () => {
  // Same gate as the spec route, before the full-row read, answering 404 —
  // never \"not allowed\" — so it never confirms the show exists.
  assert.match(showRoute, /currentCaller\(\{/);
  assert.match(showRoute, /callerCanManageShow\(sql, id, caller\)/);
  assert.match(showRoute, /We couldn't find that show\./);
  assert.ok(showRoute.indexOf("callerCanManageShow") < showRoute.indexOf("select * from shows where id"), "gate runs before the read");
});

test("owner-only show reads (briefings, pronunciations, spec) hide from other members", () => {
  // Each read resolves the caller, checks show-manage access, and answers
  // 404 — never "not allowed", so it never confirms the show exists — all
  // before any owner-only row is read.
  const gated = [
    [briefingRoute, "select * from show_briefings where show_id"],
    [pronunciationRoute, "select * from show_pronunciations where show_id"],
    [specRoute, "select * from shows where id"],
  ];
  for (const [src, read] of gated) {
    assert.match(src, /currentCaller\(\{/);
    assert.match(src, /callerCanManageShow\(sql, id, caller\)/);
    assert.match(src, /We couldn't find that show\./);
    assert.ok(src.indexOf("callerCanManageShow") < src.indexOf(read), "gate runs before the read");
  }
});

test("every show and episode write route checks the caller owns the show", () => {
  const gated = [
    ["app/api/shows/[id]/briefings/route.ts", "POST", /callerCanManageShow\(sql, id, caller\)/],
    ["app/api/shows/[id]/briefings/[briefingId]/route.ts", "PATCH", /callerCanManageShow\(sql, id, caller\)/],
    ["app/api/shows/[id]/briefings/[briefingId]/route.ts", "DELETE", /callerCanManageShow\(sql, id, caller\)/],
    ["app/api/shows/[id]/pronunciations/route.ts", "POST", /callerCanManageShow\(sql, id, caller\)/],
    ["app/api/shows/[id]/pronunciations/[pid]/route.ts", "DELETE", /callerCanManageShow\(sql, id, caller\)/],
    ["app/api/episodes/[id]/narrate/route.ts", "POST", /runsShows\(caller\)/],
    ["app/api/episodes/[id]/splice/route.ts", "POST", /runsShows\(caller\)/],
    ["app/api/episodes/[id]/regenerate/route.ts", "POST", /runsShows\(caller\)/],
  ];
  for (const [file, fn, gate] of gated) {
    const src = readFileSync(file, "utf8");
    const start = src.indexOf(`export async function ${fn}`);
    assert.ok(start >= 0, `${file} has ${fn}`);
    assert.match(src.slice(start), gate, `${file} ${fn} checks show ownership`);
  }
  // The fact-check fix route treats an unapproved owner like a member too.
  const fix = readFileSync("app/api/episodes/[id]/fact-check/fix/route.ts", "utf8");
  assert.doesNotMatch(fix, /caller\.role !== "owner"/);
  assert.match(fix, /!runsShows\(caller\)/);
});

test("a member manages only the show they made", async () => {
  const { canManageOwnShow } = await import("../lib/show-access.ts");
  assert.equal(canManageOwnShow({ user: { id: "u1" } }, { user_id: "u1" }), true);
  assert.equal(canManageOwnShow({ user: { id: "u2" } }, { user_id: "u1" }), false);
  // Guests, and shows with no maker, never match.
  assert.equal(canManageOwnShow(null, { user_id: null }), false);
  assert.equal(canManageOwnShow({ user: {} }, { user_id: null }), false);
  assert.equal(canManageOwnShow({ user: { id: "u1" } }, { user_id: null }), false);
});
