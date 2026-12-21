const { test } = require("node:test");
const assert = require("node:assert/strict");

function fakeFetch(content, status = 200) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status });
  };
  fn.calls = calls;
  return fn;
}

test("parseModeration: allowed, refused with reason, and unreadable answers", async () => {
  const { parseModeration } = await import("../lib/moderation.ts");
  assert.deepEqual(parseModeration('{"allowed":true}'), { ok: true });
  assert.deepEqual(parseModeration('Sure: {"allowed":false,"reason":"Sexual content."}'), { ok: false, reason: "Sexual content." });
  assert.equal(parseModeration('{"allowed":false}').ok, false);
  assert.equal(parseModeration("not json").ok, false);
  assert.deepEqual(parseModeration('{"allowed":true} (checked {title})'), { ok: true });
});

test("moderate sends text and image to the model and returns its verdict", async () => {
  const { moderate } = await import("../lib/moderation.ts");
  const ok = fakeFetch('{"allowed":true}');
  assert.deepEqual(await moderate({ text: "A cozy cooking show", apiKey: "k", fetchImpl: ok }), { ok: true });
  assert.equal(ok.calls[0].body.messages[1].content[0].text, "A cozy cooking show");

  const no = fakeFetch('{"allowed":false,"reason":"Graphic gore."}');
  const res = await moderate({ image: { bytes: Buffer.from("png"), contentType: "image/png" }, apiKey: "k", fetchImpl: no });
  assert.deepEqual(res, { ok: false, reason: "Graphic gore." });
  assert.match(no.calls[0].body.messages[1].content[0].image_url.url, /^data:image\/png;base64,/);
});

test("moderate fails closed when it can't check", async () => {
  const { moderate } = await import("../lib/moderation.ts");
  assert.equal((await moderate({ text: "hi", apiKey: null })).ok, false);
  assert.equal((await moderate({ text: "hi", apiKey: "k", fetchImpl: fakeFetch("", 500) })).ok, false);
  assert.deepEqual(await moderate({ apiKey: "k", fetchImpl: fakeFetch("") }), { ok: true }); // nothing to check
});

test("an inappropriate reputation note holds the episode with grade F", async () => {
  const { parseReputationResult } = await import("../lib/reputation-check.ts");
  const r = parseReputationResult('{"grade":"B","verdict":"pass","notes":[{"kind":"inappropriate","severity":"blocking","message":"Sexual content."}],"rewrite_guidance":"tone it down"}');
  assert.equal(r.grade, "F");
  assert.equal(r.verdict, "hold");
  assert.equal(r.rewrite_guidance, undefined);
});
