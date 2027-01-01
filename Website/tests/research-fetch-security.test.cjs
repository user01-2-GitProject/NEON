// These are synthetic responses, not requests to any real private endpoint.
const { test, mock, after } = require("node:test");
const assert = require("node:assert/strict");
const dns = require("node:dns/promises");
const { syncBuiltinESMExports } = require("node:module");
mock.method(dns, "lookup", async (host) => host === "internal.test"
  ? [{ address: "10.0.0.5", family: 4 }]
  : host === "mixed.test"
    ? [{ address: "93.184.216.34", family: 4 }, { address: "192.168.1.2", family: 4 }]
    : [{ address: "93.184.216.34", family: 4 }]);
syncBuiltinESMExports();
after(() => { mock.restoreAll(); syncBuiltinESMExports(); });
const { getText, readPages } = require("../lib/free-sources.ts");
const headline = (url) => ({ title: "Story", url, from: "News", date: "2027-01-01", summary: "Public headline summary." });
const article = "<p>" + "This is the legitimate text from a public story. ".repeat(15) + "</p>";

test("private, mixed-DNS, and non-HTTPS sources never reach the request function", async () => {
  let calls = 0;
  const fake = async () => { calls++; return new Response("not public"); };
  for (const url of ["https://127.0.0.1/", "https://[::ffff:7f00:1]/", "https://internal.test/", "https://mixed.test/", "http://news.test/", "https://name:secret@news.test/", "https://news.test:8443/"]) {
    assert.equal(await getText(url, fake), null, url);
  }
  assert.equal(calls, 0);
});

test("public redirect is accepted, but a private redirect is never fetched", async () => {
  const seen = [];
  const fake = async (url, init) => {
    seen.push(url);
    assert.equal(init.redirect, "manual");
    if (url.endsWith("/public")) return new Response(null, { status: 302, headers: { location: "https://other.test/story" } });
    if (url.endsWith("/blocked")) return new Response(null, { status: 302, headers: { location: "https://internal.test/story" } });
    return new Response("public text");
  };
  assert.equal(await getText("https://news.test/public", fake), "public text");
  assert.equal(await getText("https://news.test/blocked", fake), null);
  assert.deepEqual(seen, ["https://news.test/public", "https://other.test/story", "https://news.test/blocked"]);
});

test("a response without a length header is canceled at the byte ceiling", async () => {
  let chunks = 0;
  let canceled = false;
  const stream = new ReadableStream({
    pull(controller) {
      if (++chunks > 12) controller.close();
      else controller.enqueue(new Uint8Array(1024 * 1024));
    },
    cancel() { canceled = true; },
  });
  assert.ok((await getText("https://news.test/story", async () => new Response(stream))) === null);
  assert.equal(canceled, true);
  assert.ok(chunks < 12);
});

test("robots lookup errors do not permit reading the article; 404 still does", async () => {
  const seen = [];
  const fake = async (url) => {
    seen.push(url);
    if (url.endsWith("robots.txt")) return new Response("", { status: url.includes("outage") ? 503 : 404 });
    return new Response(article);
  };
  const docs = await readPages([headline("https://outage.test/story"), headline("https://open.test/story")], fake);
  assert.equal(docs[0].text, "Public headline summary.");
  assert.match(docs[1].text, /legitimate text/);
  assert.ok(!seen.includes("https://outage.test/story"));
});

test("an article redirect checks the new destination's robots rules before reading", async () => {
  const seen = [];
  const fake = async (url) => {
    seen.push(url);
    if (url === "https://news.test/robots.txt") return new Response("", { status: 404 });
    if (url === "https://news.test/story") return new Response(null, { status: 302, headers: { location: "https://closed.test/story" } });
    if (url === "https://closed.test/robots.txt") return new Response("User-agent: *\nDisallow: /");
    return new Response(article);
  };
  const [doc] = await readPages([headline("https://news.test/story")], fake);
  assert.equal(doc.text, "Public headline summary.");
  assert.ok(seen.includes("https://closed.test/robots.txt"));
  assert.ok(!seen.includes("https://closed.test/story"));
});

test("robots wildcard patterns are matched without backtracking, with prefix and end-anchor semantics", () => {
  const { allowedBy } = require("../lib/free-sources.ts");
  const rule = "User-agent: *\nDisallow: /" + "a*".repeat(200) + "never$";
  assert.equal(allowedBy(rule, "/" + "a".repeat(300)), true);
  assert.equal(allowedBy(rule, "/" + "a".repeat(300) + "never"), false);
  assert.equal(allowedBy("User-agent: *\nDisallow: /*.pdf$", "/a.pdf?x=1"), true);
  assert.equal(allowedBy("User-agent: *\nDisallow: /private*", "/private/long/route"), false);
});
