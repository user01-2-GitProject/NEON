const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

// Load the sitemap with its collaborators mocked, the same way
// tests/episode-narrate-report.test.cjs loads the narrate route.
function load(path, modules) {
  const compiled = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function("require", "exports", compiled)((name) => {
    if (name in modules) return modules[name];
    if (name.startsWith("node:")) return require(name);
    throw new Error(`unexpected import ${name}`);
  }, exports);
  return exports;
}

const SHOW_ID = "11111111-1111-4111-8111-111111111111";
const FIVEW_ID = "22222222-2222-4222-8222-222222222222";
const OLD_FIVEW_ID = "33333333-3333-4333-8333-333333333333";

function harness({ failDb = false } = {}) {
  process.env.NEXT_PUBLIC_SITE_URL = "https://example.test";
  const calls = { sanitize: [] };
  const sql = async () => {
    if (failDb) throw new Error("connection refused");
    return [
      { id: SHOW_ID, title: "5:01 Diamond Hands", latest_at: "2026-12-05T12:00:00Z" },
      { id: FIVEW_ID, title: "5W USA", latest_at: "2026-12-26T22:00:00Z" },
      { id: OLD_FIVEW_ID, title: "5W News - Global Edition", latest_at: null },
    ];
  };
  const modules = {
    "@/lib/db": { sql },
    "@/lib/errors": {
      sanitizeError: (err, context) => {
        calls.sanitize.push({ err, context });
        return "Something went wrong on our end. Try again in a minute.";
      },
    },
    "@/lib/genres": {
      GENRES: [{ slug: "news" }, { slug: "money" }, { slug: "comedy" }],
      isFiveWShow: (id) => id === OLD_FIVEW_ID,
    },
  };
  return { sitemap: load("app/sitemap.ts", modules).default, calls };
}

test("a failed show lookup reports to sanitizeError (Sentry) and still serves the base pages", async () => {
  const { sitemap, calls } = harness({ failDb: true });
  const urls = (await sitemap()).map((e) => e.url);
  assert.ok(urls.includes("https://example.test/about"));
  assert.ok(!urls.some((u) => u.includes(`/shows/${SHOW_ID}`)));
  // Without this call the outage would be console-only: crawlers keep
  // getting a 200 with no show URLs and the team has no signal.
  assert.equal(calls.sanitize.length, 1);
  assert.equal(calls.sanitize[0].context, "sitemap");
  assert.match(calls.sanitize[0].err.message, /connection refused/);
});

test("a healthy lookup lists the show and its genres and reports nothing", async () => {
  const { sitemap, calls } = harness();
  const urls = (await sitemap()).map((e) => e.url);
  assert.ok(urls.includes(`https://example.test/shows/${SHOW_ID}`));
  // 5W USA and 5W Global have their own pages; only the retired ones are at /5w.
  assert.ok(urls.includes(`https://example.test/shows/${FIVEW_ID}`));
  assert.ok(!urls.includes(`https://example.test/shows/${OLD_FIVEW_ID}`));
  assert.ok(urls.includes("https://example.test/news"));
  assert.ok(urls.includes("https://example.test/money"));
  assert.ok(urls.includes("https://example.test/comedy"));
  assert.equal(calls.sanitize.length, 0);
});
