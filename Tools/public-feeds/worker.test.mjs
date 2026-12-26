import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.js";

const SITE = "https://needlesslyengineeredonlinenetwork.com";
const ID = "cfdba437-2707-42b3-94c3-6e3e90c9f7bd";
const env = { FEED_TOKENS: JSON.stringify({ "5w-usa": "tok" }) };
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

function website(body = "website", headers = { "content-type": "text/html" }) {
  const asked = [];
  globalThis.fetch = async (req) => { asked.push(req.url ?? String(req)); return new Response(body, { headers }); };
  return asked;
}

test("the Fix a sentence page goes to the website", async () => {
  for (const path of [`/episodes/${ID}/edit`, `/episodes/${ID}/edit?saved=1&fixed=2`, "/episodes", "/episodes/abc"]) {
    const asked = website();
    const res = await worker.fetch(new Request(SITE + path), env);
    assert.equal(res.status, 200, path);
    assert.deepEqual(asked, [SITE + path]);
  }
});

test("a form posted under /episodes/ goes to the website too", async () => {
  const asked = website();
  const res = await worker.fetch(new Request(`${SITE}/episodes/${ID}/edit`, { method: "POST", body: "a=1" }), env);
  assert.equal(res.status, 200);
  assert.equal(asked.length, 1);
});

test("5W episode pages still get the Atlas banner", async () => {
  website("<body>5W USA</body>");
  const res = await worker.fetch(new Request(`${SITE}/episodes/${ID}`), env);
  assert.match(await res.text(), /The 5W Global Atlas/);
});

test("feeds still hide the token, and unknown feeds are still 404", async () => {
  website("<rss><channel><link>/feed/tok</link></channel></rss>");
  const res = await worker.fetch(new Request(`${SITE}/5w-usa/feed.xml`), env);
  assert.doesNotMatch(await res.text(), /tok/);
  assert.equal((await worker.fetch(new Request(`${SITE}/nope/feed.xml`), env)).status, 404);
});
