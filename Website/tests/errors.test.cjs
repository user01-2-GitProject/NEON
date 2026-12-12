const { test } = require("node:test");
const assert = require("node:assert/strict");

test("friendlyGenerateError maps a missing show to 404", async () => {
  const { friendlyGenerateError } = await import("../lib/errors.ts");
  assert.deepEqual(friendlyGenerateError(new Error("Show not found: abc")), {
    message: "That show doesn't exist anymore.",
    status: 404,
  });
});

test("friendlyGenerateError maps a missing AI key to 503", async () => {
  const { friendlyGenerateError } = await import("../lib/errors.ts");
  assert.equal(friendlyGenerateError(new Error("API key is not set")).status, 503);
  assert.equal(friendlyGenerateError(new Error("OPENROUTER_API_KEY is not set")).status, 503);
  assert.match(friendlyGenerateError(new Error("API key is not set")).message, /add the AI key/);
});

test("friendlyGenerateError maps provider HTTP failures to 502 or 503", async () => {
  const { friendlyGenerateError } = await import("../lib/errors.ts");
  assert.equal(friendlyGenerateError(new Error("request failed (401)")).status, 502);
  assert.equal(friendlyGenerateError(new Error("request failed (403)")).status, 502);
  assert.equal(friendlyGenerateError(new Error("request failed (402)")).status, 502);
  assert.equal(friendlyGenerateError(new Error("request failed (429)")).status, 503);
  assert.match(friendlyGenerateError(new Error("request failed (402)")).message, /out of credit/);
});

test("friendlyGenerateError falls back to a generic 500 and handles non-Errors", async () => {
  const { friendlyGenerateError } = await import("../lib/errors.ts");
  assert.deepEqual(friendlyGenerateError(new Error("boom")), {
    message: "We couldn't write this episode just now. Nothing was saved. Try again in a minute.",
    status: 500,
  });
  assert.equal(friendlyGenerateError("plain string failure").status, 500);
});

test("sanitizeError hides internals from the client but logs them server-side", async () => {
  const { sanitizeError } = await import("../lib/errors.ts");
  const logged = [];
  const orig = console.error;
  console.error = (...args) => logged.push(args.join(" "));
  try {
    assert.equal(sanitizeError(new Error("secret db password=hunter2"), "ctx"), "Something went wrong on our end. Try again in a minute.");
    assert.equal(sanitizeError("plain failure"), "Something went wrong on our end. Try again in a minute.");
  } finally {
    console.error = orig;
  }
  assert.match(logged.join("\n"), /secret db password=hunter2/);
});

test("public pages never render raw load errors", () => {
  const { readFileSync } = require("node:fs");
  const { join } = require("node:path");
  for (const page of ["app/page.tsx", "app/browse/page.tsx", "app/subscriptions/page.tsx"]) {
    const src = readFileSync(join(__dirname, "..", page), "utf8");
    assert.doesNotMatch(src, /Technical details/, page);
    assert.doesNotMatch(src, /dbError = err/, page);
    assert.match(src, /sanitizeError\(err,/, page);
  }
});
