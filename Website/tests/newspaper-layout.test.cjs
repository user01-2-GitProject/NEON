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

test("only the genre bar sticks after the masthead leaves the viewport", () => {
  const header = readFileSync("components/SiteHeader.tsx", "utf8");
  assert.match(header, /<\/header>\s*<div className="site-header site-header-desks"/);
  assert.match(globalCss, /\.site-header\.site-header-desks \{[^}]*position: sticky;[^}]*top: 0;/);
  assert.doesNotMatch(globalCss, /\.site-header \{[^}]*position: sticky/);
  assert.match(header, /href="\/shows\/new"/);
});

test("the pictures lead, then the white boxes, then the covers", () => {
  // The pictures carry the section, so its heading is for screen readers only.
  assert.match(home, /id="community-title" className="studio-unseen"/);
  assert.match(readFileSync("app/studio-home.css", "utf8"), /\.studio-unseen \{[^}]*clip-path: inset\(50%\)/);
  // A real italic face, so the browser never fakes one.
  assert.match(home, /style: "italic"[\s\S]*<em className=\{playfairItalic\.className\}>/);
  // Straight from the boxes into the covers, with nothing in between.
  assert.match(home, /\{boxes\.map\([\s\S]*?<\/section>\s*<\/div>\s*\{featured\.length > 0 \?/);
  assert.doesNotMatch(home, /href="#memberships"/);
  assert.match(home, /id="memberships"[\s\S]*?<\/section>\}\s*<\/main>/);
  assert.match(home, /\{memberships && <section className="studio-plans"/);
  const order = [
    "<IdeaBox ", 'id="discover"',
    'id="community-title"', "Community forum", "{boxes.map(",
    "home-featured-band", "<HomeVideo ", "home-gallery-band", 'id="memberships"',
  ];
  let previous = -1;
  for (const marker of order) {
    assert.ok(home.indexOf(marker) > previous, marker);
    previous = home.indexOf(marker);
  }
  assert.match(home, /home-featured-tall/);
  assert.match(home, /featured\.map\([\s\S]*?\)\)\}\s*<Link href="\/5w" className="home-featured-card home-featured-atlas">/);
  assert.ok(home.indexOf("home-featured-band") < home.indexOf("<HomeSquareCarousel"));
  assert.match(homeCss, /\.home-featured-tall \{ grid-row: 1 \/ span 2/);
  assert.match(homeCss, /\.blend-cream \{[^}]*background: #F9F2E2/);
});

test("the home page retains NEON TV and its YouTube link", () => {
  assert.match(home, /href=\{YOUTUBE_CHANNEL_URL\}/);
  assert.match(home, /src=\{homeVideoSrc\(\)\}/);
  // The covers follow the white boxes directly, so TV sits under them (Jimmy, 2026-12-30).
  assert.ok(home.indexOf("home-featured-band") < home.indexOf("<HomeVideo "));
});

test("the gold bar under the carousel is the slider, with a glowing handle", () => {
  const carousel = readFileSync("components/HomeSquareCarousel.tsx", "utf8");
  assert.match(carousel, /home-square-slider-bar/);
  assert.match(carousel, /home-square-slider-handle/);
  assert.match(carousel, /type="range"/);
  assert.match(homeCss, /\.home-square-slider-handle \{[\s\S]*box-shadow: 0 0 10px/);
});

test("blue sections carry a faint architectural print", () => {
  assert.match(home, /home-newest-band/);
  assert.match(homeCss, /\.home-masthead::before,[\s\S]*satellite-campus\.webp[\s\S]*repeat[\s\S]*opacity: \.08/);
});

test("editorial cards use the spinning satellite official marker", () => {
  assert.ok((home.match(/<OfficialBadge size=\{22\}/g) || []).length >= 1);
  assert.doesNotMatch(home, /<OfficialBadge size=\{16\}/);
});

test("episode rows carry newspaper numbering and print texture", () => {
  assert.match(home, /home-section-kicker">Latest from the desks/);
  assert.match(homeCss, /counter-reset: latest-story/);
  assert.match(homeCss, /counter-increment: latest-story/);
  assert.match(homeCss, /\.home-latest::before \{[\s\S]*neon-logo-orbit-still\.png/);
  assert.match(homeCss, /mix-blend-mode: multiply/);
});

test("home shows the network name and logo between the carousel and the live player", () => {
  const carousel = home.indexOf("<HomeSquareCarousel");
  const network = home.indexOf('className="blend-navy home-network-band"');
  const live = home.indexOf("home-live-desk-link");
  assert.ok(carousel > -1 && carousel < network && network < live);
  assert.match(home, /home-network-name">Needlessly Engineered Online Network/);
  assert.match(home, /neon-logo-orbit-still\.png/);
});

test("genre desks keep the editorial colors and responsive square covers", () => {
  assert.match(genre, /className="genre-squares"/);
  assert.match(genre, /s.id in \(select value from json_each\(\$\{ids\}\)\)[\s\S]*limit 60/);
  assert.match(genre, /<EpisodeSquare[\s\S]*?isOfficial=\{episode.is_official\}[\s\S]*?corrections=\{parseCorrections\(episode.corrections\)\}/);
  assert.match(genre, /genre-card genre-lead-card/);
  assert.match(genreCss, /\.genre-page \{[^}]*background: #183341/);
  assert.match(genreCss, /\.genre-lead-card, \.genre-card-featured \{ background: #F9F2E2/);
  assert.match(genreCss, /\.genre-squares \{[^}]*grid-template-columns: repeat\(2,/);
  assert.match(genreCss, /@media \(min-width: 700px\) \{ \.genre-squares \{[^}]*grid-template-columns: repeat\(3,/);
  assert.match(genreCss, /@media \(min-width: 1100px\) \{ \.genre-squares \{[^}]*grid-template-columns: repeat\(4,/);
  assert.match(genreCss, /\.episode-square-art \{[^}]*aspect-ratio: 1 \/ 1/);
  const square = readFileSync("components/EpisodeSquare.tsx", "utf8");
  assert.match(square, /<PlayButton/);
  assert.match(square, /<CorrectionFlag compact/);
  assert.match(square, /isOfficial \? <OfficialBadge/);
});

test("animated playback remains a native accessible button", () => {
  const play = readFileSync("components/PlayButton.tsx", "utf8");
  const playerCss = readFileSync("app/player.css", "utf8");
  assert.match(play, /<button type="button"[^>]*data-playing=\{playing\}[^>]*aria-label=\{label\}[^>]*onClick=\{onToggle\}/);
  assert.doesNotMatch(play, /type="checkbox"/);
  assert.match(playerCss, /\.play-button:focus-visible/);
  assert.match(playerCss, /@media \(prefers-reduced-motion: reduce\) \{\s*\.play-button-triangle, \.play-button-bar, \.play-button\[aria-busy="true"\] \{ animation: none; \}/);
});
