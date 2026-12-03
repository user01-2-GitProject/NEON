const { test, mock } = require("node:test");
const assert = require("node:assert/strict");

mock.module(require.resolve("../../MobileApp/node_modules/expo-constants"), {
  exports: { default: { expoConfig: { extra: { apiUrl: "https://api.example.test" } } } },
});

test("mobile API reads browse, shows, profile, following, and show details with the bearer token", async () => {
  const { api, showByToken } = await import("../../MobileApp/lib/api.ts");
  const calls = [];
  const originalFetch = global.fetch;
  global.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    const body = calls.at(-1).url.endsWith("/api/me")
      ? { user: { id: "user-1", email: "fan@example.com", role: "member" } }
      : calls.at(-1).url.endsWith("/api/shows")
        ? { shows: [{ id: "show-1", title: "NEON", rss_token: "token_12345678" }] }
        : calls.at(-1).url.includes("/api/following")
          ? { episodes: [{ id: "episode-1", title: "Episode" }] }
          : calls.at(-1).url.includes("/api/browse/token_")
            ? { show: { id: "show-1", title: "NEON" }, episodes: [] }
            : { shows: [{ id: "show-1", title: "NEON" }] };
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  try {
    assert.equal((await api.browse("npt_test"))[0].id, "show-1");
    assert.equal((await api.shows("npt_test"))[0].id, "show-1");
    assert.equal((await api.me("npt_test")).email, "fan@example.com");
    assert.equal((await api.following("npt_test"))[0].id, "episode-1");
    assert.equal((await showByToken("npt_test", "token_12345678")).show.id, "show-1");
    assert.deepEqual(calls.map((call) => new URL(call.url).pathname), [
      "/api/browse", "/api/shows", "/api/me", "/api/following", "/api/browse/token_12345678",
    ]);
    assert.ok(calls.every(({ init }) => init.headers.Authorization === "Bearer npt_test"));
  } finally {
    global.fetch = originalFetch;
  }
});

test("mobile API reports unauthorized responses as UnauthorizedError", async () => {
  const { api, UnauthorizedError } = await import("../../MobileApp/lib/api.ts");
  const originalFetch = global.fetch;
  global.fetch = async () => new Response(JSON.stringify({ error: "Please sign in first." }), { status: 401 });
  try {
    await assert.rejects(api.me("revoked"), UnauthorizedError);
  } finally {
    global.fetch = originalFetch;
  }
});
