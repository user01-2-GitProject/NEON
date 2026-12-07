const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

const home = readFileSync("app/page.tsx", "utf8");
const homeCss = readFileSync("app/neon-home.css", "utf8");
const genre = readFileSync("app/[show]/page.tsx", "utf8");
const genreCss = readFileSync("app/[show]/genre.css", "utf8");
const globalCss = readFileSync("app/globals.css", "utf8");

test("the publication shell stays blue with cream selected navigation", () => {
  assert.match(globalCss, /\.site-header \{[\s\S]*background: var\(--navy\)/);
  assert.match(homeCss, /\.genre-carousel \{[\s\S]*background: #183341/);
  assert.match(homeCss, /\.genre-chip-active \{[\s\S]*background: #F9F2E2/);
});

test("home uses one cream feature card inside the gold latest section", () => {
  assert.match(home, /blend-gold home-band home-latest/);
  assert.match(home, /index === 0 \? " home-card-featured"/);
  assert.match(homeCss, /\.blend-gold \{[\s\S]*background: #A8895E/);
  assert.match(homeCss, /\.home-card-featured \{[\s\S]*background: #F9F2E2/);
});

test("featured shows use the brand cream field", () => {
  assert.match(home, /blend-cream home-band home-band-tight home-featured-shows/);
  assert.match(homeCss, /\.blend-cream \{[^}]*background: #F9F2E2/);
  assert.match(homeCss, /\.blend-cream::after \{[^}]*neon-monogram\.jpg[^}]*opacity: 0\.12/);
  assert.match(homeCss, /\.home-featured-shows \.home-card:first-child \{ grid-column: 1 \/ -1/);
  assert.match(home, /home-section-kicker">Network selections/);
});

test("featured shows end with one silent editorial art placeholder", () => {
  assert.doesNotMatch(home, /gridShows\.flatMap/);
  assert.match(home, /className="home-art-filler"/);
  assert.match(home, /show-placeholder\.webp/);
  assert.match(home, /aria-hidden="true"/);
  assert.match(homeCss, /\.home-art-filler \{[\s\S]*aspect-ratio: 1/);
});

test("blue sections carry a faint architectural print", () => {
  assert.match(home, /home-newest-band/);
  assert.match(homeCss, /\.home-masthead::before,[\s\S]*satellite-campus\.webp[\s\S]*repeat[\s\S]*opacity: \.08/);
});

test("editorial cards use the spinning satellite official marker", () => {
  assert.equal((home.match(/<OfficialBadge size=\{22\}/g) || []).length, 2);
  assert.doesNotMatch(home, /<OfficialBadge size=\{16\}/);
});

test("episode rows carry newspaper numbering and print texture", () => {
  assert.match(home, /home-section-kicker">Latest from the desks/);
  assert.match(homeCss, /counter-reset: latest-story/);
  assert.match(homeCss, /counter-increment: latest-story/);
  assert.match(homeCss, /\.home-latest::before \{[\s\S]*neon-logo-orbit-still\.png/);
  assert.match(homeCss, /mix-blend-mode: multiply/);
});

test("home places a permanent cream 16:9 LIVE feature before featured shows", () => {
  const live = home.indexOf('className="home-live-feature"');
  const featured = home.indexOf("Featured shows");
  assert.ok(live > -1 && live < featured);
  assert.match(homeCss, /\.home-live-feature \{[\s\S]*aspect-ratio: 16 \/ 9/);
  assert.match(homeCss, /\.home-live-feature \{[\s\S]*background:[\s\S]*#F9F2E2/);
  assert.match(homeCss, /@media \(min-width: 720px\) \{[\s\S]*\.home-live-feature \{ width: calc\(50% - 12px\)/);
});

test("genre desks share the blue and cream editorial layout at three sizes", () => {
  assert.match(genre, /genre-card-featured/);
  assert.match(genreCss, /\.genre-page \{[^}]*background: #183341/);
  assert.match(genreCss, /\.genre-card-featured \{ background: #f9f2e2/);
  assert.match(genreCss, /@media \(min-width: 700px\)/);
  assert.match(genreCss, /@media \(min-width: 1100px\)/);
  assert.match(genreCss, /grid-template-columns: repeat\(3/);
  assert.match(genre, /data-desk=\{genre.slug\}/);
});

test("genre pages reuse the navy architectural print and the cream NEON wallpaper", () => {
  assert.match(genre, /genre-masthead neon-blue-print/);
  assert.match(genre, /blend-cream genre-paper/);
  assert.match(homeCss, /\.neon-blue-print::before \{[^}]*satellite-campus\.webp/);
  assert.match(homeCss, /\.blend-cream::after \{[^}]*neon-monogram\.jpg[^}]*0\.12/);
  assert.match(homeCss, /\.blend-cream::after \{ background-position: 64px 64px; \}/);
});

test("the front page, wire and comics use different episode arrangements", () => {
  assert.match(genre, /featured textOnly=\{genre\.slug === "news"\}/);
  assert.match(genre, /<ol className="genre-lineup">/);
  assert.match(genre, /<ul className="genre-comic-strip"/);
  assert.match(genreCss, /\.genre-comic-strip \{[^}]*scroll-snap-type: x proximity/);
});
