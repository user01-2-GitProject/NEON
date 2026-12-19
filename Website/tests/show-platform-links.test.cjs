const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createElement } = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { readFileSync } = require("node:fs");
const ShowPlatformLinks = require("../components/ShowPlatformLinks.tsx").default;

const apple = "https://podcasts.apple.com/us/podcast/example-show/id123456789";
const spotify = "https://open.spotify.com/show/0123456789abcdefghijkl";
const render = (props) => renderToStaticMarkup(createElement(ShowPlatformLinks, props));

test("show links render both saved destinations, stripping tracking parameters", () => {
  const html = render({ apple: apple + "?uo=4", spotify: spotify + "?si=tracking" });
  assert.ok(html.includes(`href="${apple}"`));
  assert.ok(html.includes(`href="${spotify}"`));
  assert.match(html, /Listen on Apple Podcasts/);
  assert.match(html, /Listen on Spotify/);
  assert.doesNotMatch(html, /tracking|uo=4/);
});

test("one valid link appears without a placeholder; invalid or unset links stay hidden", () => {
  const html = render({ apple, spotify: "https://example.com/show/0123456789abcdefghijkl" });
  assert.match(html, /Listen on Apple Podcasts/);
  assert.doesNotMatch(html, /Spotify|example\.com/);
  assert.equal(render({}), "");
  assert.equal(render({ apple: "https://podcasts.apple.com/podcast", spotify: null }), "");
});

test("canonical show and shareable listen pages both render provider links", () => {
  for (const path of ["components/ShowHero.tsx", "app/listen/[token]/page.tsx"]) {
    const source = readFileSync(path, "utf8");
    assert.match(source, /<ShowPlatformLinks apple={show\.apple_podcasts_url} spotify={show\.spotify_url} \/>/);
  }
});
