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

test("the public show page lists published episodes only for non-owners", () => {
  assert.match(page, /and \(\$\{owner\}::boolean or status = 'published'\)/);
  // Briefings and run history are owner-only on the same page.
  assert.match(page, /from show_briefings where show_id = \$\{id\} and \$\{owner\}::boolean/);
  assert.match(page, /from runs where show_id = \$\{id\} and \$\{owner\}::boolean/);
  assert.match(page, /where show_id = \$\{id\} and episode_id is not null and \$\{owner\}::boolean/);
});

test("the script download serves drafts to the owner only", () => {
  assert.match(scriptRoute, /select title, script, show_notes, status from episodes/);
  assert.match(scriptRoute, /if \(row\.status !== "published"\)/);
  assert.match(scriptRoute, /currentCaller\(\{/);
  assert.match(scriptRoute, /caller\.role === "owner" && caller\.ownerApproved/);
});

test("episode audio without a feed token streams drafts to the owner only", () => {
  assert.match(audioRoute, /select e\.title, e\.status/);
  assert.match(audioRoute, /if \(!feedToken && row\.status !== "published"\)/);
  assert.match(audioRoute, /currentCaller\(\{/);
  assert.match(audioRoute, /caller\.role === "owner" && caller\.ownerApproved/);
  // The public feed path is unchanged: published + matching rss token.
  assert.match(audioRoute, /e\.status = 'published' and s\.rss_token = \$\{feedToken\}/);
});
