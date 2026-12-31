const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

const page = readFileSync("app/shows/[id]/page.tsx", "utf8");
const hero = readFileSync("components/ShowHero.tsx", "utf8");
const css = readFileSync("app/shows/[id]/show-detail.css", "utf8");
const episodes = readFileSync("components/EpisodesPanel.tsx", "utf8");

test("the show page delegates its product-page layout to ShowHero", () => {
  assert.match(page, /import ShowHero from "@\/components\/ShowHero"/);
  assert.match(page, /import "\.\/show-detail\.css"/);
  assert.match(page, /<ShowHero show=\{show\} manager=\{manager\} justSaved=\{justSaved\} plays=\{plays\}>/);
  assert.match(page, /<EpisodesPanel[\s\S]*<\/ShowHero>/);
  // No second copy of the old hero panel left behind.
  assert.doesNotMatch(page, /<img className="show-art"/);
  assert.doesNotMatch(page, /<OfficialToggle showId=\{id\}/);
});

test("the hero puts artwork + owner actions in a sticky column beside the content", () => {
  assert.match(hero, /<section className="show-detail"/);
  assert.match(hero, /<div className="show-detail-aside">/);
  assert.match(hero, /<div className="show-detail-main">/);
  assert.match(hero, /\{children\}/);
  assert.match(hero, /manager \? \([\s\S]*Change anything[\s\S]*ShowArtworkForm[\s\S]*ShowArtworkForm/);
  assert.match(hero, /show\.is_official \? <OfficialBadge size=\{40\}/);
  assert.match(css, /\.show-detail \{[\s\S]*grid-template-columns: minmax\(260px, 360px\) minmax\(0, 1fr\)/);
  assert.match(css, /\.show-detail-aside \{[\s\S]*position: sticky/);
  assert.match(css, /@media \(max-width: 860px\)[\s\S]*grid-template-columns: minmax\(0, 1fr\)/);
});

test("the hero uses the brand tokens: Didone title, gold hairline, slate primary", () => {
  assert.match(css, /\.show-detail-title \{[\s\S]*font-family: var\(--font-display/);
  assert.match(css, /border-bottom: 1px solid var\(--hairline, #a8895e\)/);
  assert.match(css, /\.show-detail \.btn\.primary \{[\s\S]*background: #3d5a7e/);
  assert.match(css, /\.show-detail \.btn\.secondary \{[\s\S]*border: 1px solid var\(--hairline/);
  assert.match(css, /color: var\(--show-title-color, var\(--heading, var\(--text/);
});

test("episodes are part of the right-hand column", () => {
  assert.match(episodes, /className="panel episodes-panel"/);
  assert.match(css, /\.episodes-panel \{ margin-bottom: 18px; \}/);
});

test("friendlyTime formats a schedule slot for humans", async () => {
  const { friendlyTime } = await import("../components/ShowHero.tsx");
  assert.equal(friendlyTime("18:00"), "6:00 PM");
  assert.equal(friendlyTime("09:05"), "9:05 AM");
  assert.equal(friendlyTime("00:30"), "12:30 AM");
  assert.equal(friendlyTime("bogus"), "bogus");
});

test("the show page fires its independent reads in parallel, not one per round-trip", () => {
  // `sql` is Neon's serverless HTTP driver: each query is its own HTTPS
  // round-trip, so the five reads that only depend on the show id must ride
  // one Promise.all instead of five sequential awaits.
  assert.match(page, /await Promise\.all\(\[/);
  assert.match(
    page,
    /select \* from show_briefings[\s\S]*select \* from show_pronunciations[\s\S]*select \* from episodes[\s\S]*from runs where show_id[\s\S]*select episode_id, script_qa/,
  );
  // No sequential top-level `await sql` read left outside the batch.
  assert.doesNotMatch(page, /const (briefings|pronunciations|episodes|runs|qaRunRows) = \(await sql/);
});

test("the show row is fetched once per request and shared with metadata", () => {
  // Raw `sql` calls are not deduped the way `fetch` is: generateMetadata
  // and the page used to read the same row twice. React cache() makes it
  // one round-trip per request.
  assert.match(page, /const getShow = cache\(async \(id: string\)/);
  assert.match(page, /return showMetadata\(await getShow\(id\)\)/);
  assert.match(page, /const show = await getShow\(id\);/);
});

test("everything a first episode doesn't need is under Advanced options, and none of it is gone", () => {
  const settings = readFileSync("components/ShowSettings.tsx", "utf8");
  const [, inside] = page.match(/<AdvancedOptions>([\s\S]*)<\/AdvancedOptions>/);
  for (const part of ["ShowSettings", "BriefingsPanel", "ShowSpecPanel", "SteeringPanel", "VoiceClonesPanel", "ShowRecords"]) assert.match(inside, new RegExp(`<${part} `), part);
  for (const part of ["Edit show", "#schedule", "#genres", "OfficialToggle", "ListenLinksForm", "DeleteShowButton"]) {
    assert.match(settings, new RegExp(part), part);
    assert.doesNotMatch(hero, new RegExp(part), part);
  }
  // The button to make an episode stays outside it.
  assert.match(page, /offerNew \? <GeneratePanel showId=\{id\} place="top"[\s\S]*<ShowHero/);
});
