const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

const source = readFileSync("app/api/episodes/[id]/audio/route.ts", "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS },
}).outputText;

function route() {
  const exports = {};
  const sql = () => [{ title: episodeTitle, show_title: showTitle, status: episodeStatus }];
  const storage = {
    info: async () => ({ size: 10, contentType: "audio/mpeg" }),
    read: async (_key, offset, length) => Buffer.from("0123456789").subarray(offset, offset + length),
  };
  // The route's mp3 import is real: the GET clamps the stored type through it.
  const mp3 = {};
  new Function(
    "require",
    "exports",
    ts.transpileModule(readFileSync("lib/mp3.ts", "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS },
    }).outputText,
  )(() => {
    throw new Error("mp3.ts takes no imports");
  }, mp3);
  new Function("require", "exports", compiled)((name) => {
    if (name === "@/lib/db") return { sql };
    if (name === "@/lib/neon-plug") return require("./helpers/neon-plug.cjs");
    if (name === "@/lib/recording-length") return require("./helpers/recording-length.cjs");
    if (name === "@/lib/storage") return { getStorage: () => storage };
    if (name === "@/lib/errors") return { sanitizeError: String };
    if (name === "@/lib/mp3") return mp3;
    if (name === "@/lib/plays") return { recordPlay: async () => {}, startsPlayback: () => false };
    if (name === "next/server") return { NextResponse: { json: Response.json }, after: () => {} };
    if (name === "@/lib/clone-render") return { startCloneRender: async () => true };
    if (name === "@/lib/script-review") return { scriptReview: async () => "passed" };
    if (name === "@/lib/run-generation") return { runGenerationInBackground: async () => {} };
    if (name === "@/auth") return { auth: async () => null };
    if (name === "@/lib/current-user") return { currentCaller: async () => caller };
    if (name === "@/lib/auth") return { runsShows: (c) => (c.role === "owner" && c.ownerApproved === true) || c.role === "staff" };
    // POST-only import: these GET tests never call it (POST is covered by
    // show-creator.test.cjs), but the module load resolves every import.
    if (name === "@/lib/require-caller") return { requireCaller: async () => caller ?? Response.json({ error: "Please sign in first." }, { status: 401 }) };
    throw new Error(`Unexpected import: ${name}`);
  }, exports);
  return exports;
}

// The range tests stream a published episode. The draft gate below flips
// these to prove a draft needs the owner (and that the owner gets it).
let episodeStatus = "published";
let caller = null;
let episodeTitle = "Range test episode";
let showTitle = "The Test Show";

async function get(headers = {}, url = "https://podcasts.example/api/episodes/episode-1/audio") {
  return route().GET(new Request(url, { headers }), { params: Promise.resolve({ id: "episode-1" }) });
}

test("audio GET returns the full body when no Range header is present", async () => {
  const response = await get();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-length"), "10");
  assert.equal(await response.text(), "0123456789");
});

test("audio GET returns only the requested byte range", async () => {
  const response = await get({ Range: "bytes=0-3" });
  assert.equal(response.status, 206);
  assert.equal(response.headers.get("content-range"), "bytes 0-3/10");
  assert.equal(response.headers.get("content-length"), "4");
  assert.equal(response.headers.get("accept-ranges"), "bytes");
  assert.equal(await response.text(), "0123");
});

test("audio GET defaults an open end and clamps an oversized end", async () => {
  const response = await get({ Range: "bytes=7-" });
  assert.equal(response.status, 206);
  assert.equal(response.headers.get("content-range"), "bytes 7-9/10");
  assert.equal(await response.text(), "789");

  const clamped = await get({ Range: "bytes=5-999999999999999999999999" });
  assert.equal(clamped.status, 206);
  assert.equal(clamped.headers.get("content-range"), "bytes 5-9/10");
  assert.equal(await clamped.text(), "56789");
});

test("audio GET rejects malformed and unsatisfiable ranges", async () => {
  for (const range of ["bytes=bad", "bytes=8-2", "bytes=10-"]) {
    const response = await get({ Range: range });
    assert.equal(response.status, 416);
    assert.equal(response.headers.get("content-range"), "bytes */10");
  }
});

test("audio GET keeps the download disposition on ranged responses", async () => {
  const response = await get(
    { Range: "bytes=0-0" },
    "https://podcasts.example/api/episodes/episode-1/audio?download=1&feed=public-token",
  );
  assert.equal(response.status, 206);
  assert.equal(response.headers.get("content-disposition"), `attachment; filename="The Test Show - Range test episode.mp3"; filename*=UTF-8''The%20Test%20Show%20-%20Range%20test%20episode.mp3`);
});

test("a downloaded episode is named after its show and title, whatever is in them", async () => {
  const name = async (show, title) => {
    [showTitle, episodeTitle] = [show, title];
    return (await get({}, "https://podcasts.example/api/episodes/episode-1/audio?download=1&feed=t")).headers.get("content-disposition");
  };
  const real = (header) => decodeURIComponent(header.split("filename*=UTF-8''")[1]);
  try {
    const odd = await name('Who/What: "Now"?', "Caf\u00e9\r\nX-Evil: 1; it\u2019s 100%");
    assert.equal(real(odd), "Who What Now - Caf\u00e9 X-Evil 1; it\u2019s 100%.mp3");
    assert.match(odd, /^attachment; filename="Who What Now - Cafe X-Evil 1 it's 100\.mp3"; /);
    const other = await name("\u65b0\u805e", "\u4eca\u65e5");
    assert.equal(real(other), "\u65b0\u805e - \u4eca\u65e5.mp3");
    assert.match(other, /filename="NEON episode\.mp3"/);
    assert.equal(real(await name(null, "../..")), "NEON episode.mp3");
    assert.ok(real(await name("S".repeat(400), "\ud83e\udd88".repeat(400))).length < 150);
  } finally {
    [showTitle, episodeTitle] = ["The Test Show", "Range test episode"];
  }
});

test("audio GET refuses a draft to a non-owner when no feed token is present", async () => {
  episodeStatus = "draft";
  caller = null;
  try {
    const response = await get();
    assert.equal(response.status, 404);
  } finally {
    episodeStatus = "published";
  }
});

test("audio GET streams a draft to the owner", async () => {
  episodeStatus = "draft";
  caller = { role: "owner", ownerApproved: true };
  try {
    const response = await get();
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "0123456789");
  } finally {
    episodeStatus = "published";
    caller = null;
  }
});

test("audio GET honours suffix ranges", async () => {
  const response = await get({ Range: "bytes=-3" });
  assert.equal(response.status, 206);
  assert.equal(response.headers.get("content-range"), "bytes 7-9/10");
  assert.equal(await response.text(), "789");
  const whole = await get({ Range: "bytes=-999" });
  assert.equal(whole.headers.get("content-range"), "bytes 0-9/10");
  assert.equal((await get({ Range: "bytes=-0" })).status, 416);
  assert.equal((await get({ Range: "bytes=-" })).status, 416);
});

test("audio HEAD returns GET headers with no body", async () => {
  const response = await route().HEAD(
    new Request("https://podcasts.example/api/episodes/episode-1/audio?feed=public-token", { method: "HEAD" }),
    { params: Promise.resolve({ id: "episode-1" }) },
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-length"), "10");
  assert.equal(response.headers.get("accept-ranges"), "bytes");
  assert.equal(await response.text(), "");
});
