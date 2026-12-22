const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

// Purely static checks: these tests never import the Sentry SDKs, never make a
// network request, and do not require node_modules to contain @sentry/*.
const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const json = (file) => JSON.parse(read(file));

test("Sentry SDKs are declared for web and mobile", () => {
  assert.match(json("package.json").dependencies["@sentry/nextjs"], /^\^/);
  assert.match(json("../MobileApp/package.json").dependencies["@sentry/react-native"], /^\^/);
});

test("browser config inits only in production with a DSN from the env", () => {
  const src = read("sentry.client.config.ts");
  assert.match(src, /process\.env\.NODE_ENV === "production"/, "production gate");
  assert.match(src, /process\.env\.NEXT_PUBLIC_SENTRY_DSN/, "DSN env name");
  assert.match(src, /Sentry\.init\(/, "init call");
  assert.ok(src.indexOf('NODE_ENV === "production"') < src.indexOf("Sentry.init("), "init must come after the production gate");
  assert.doesNotMatch(src, /dsn:\s*"https:/, "no hardcoded DSN");
  assert.match(src, /__neonClientCapture = Sentry\.captureException/, "exposes the client capture hook");
  assert.match(read("instrumentation-client.ts"), /import "\.\/sentry\.client\.config"/);
});

test("server errors go to Sentry only through the Workers SDK hook in worker.ts", () => {
  const worker = read("worker.ts");
  assert.match(worker, /import \* as Sentry from "@sentry\/cloudflare"/);
  assert.match(worker, /Sentry\.withSentry\(/);
  assert.match(worker, /__neonCaptureException = Sentry\.captureException/);
  assert.match(worker, /enabled: Boolean\(env\.NEXT_PUBLIC_SENTRY_DSN\)/);
  assert.match(worker, /tracesSampleRate: 0/);
  const server = read("sentry.server.config.ts");
  assert.match(server, /__neonCaptureException/);
  assert.match(server, /if \(!capture\) return;/);
  assert.match(server, /capture\(err, \{ tags: \{ context:/);
});

// Dec 7 2026: Cloudflare rejected two deploys with "startup exceeded CPU
// limit"; @sentry/nextjs (with OpenTelemetry) was bundled four times into the
// worker through sentry.server.config.ts, instrumentation.ts and a client
// helper rendered on the server. Only the browser entry may import it now.
test("@sentry/nextjs is imported only by the browser config, never by server code", () => {
  const allowed = new Set(["sentry.client.config.ts"]);
  const offenders = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (["node_modules", ".next", ".open-next", "tests", "e2e", ".git"].includes(entry.name)) continue;
        walk(rel);
      } else if (/\.(ts|tsx|mjs|js)$/.test(entry.name) && !allowed.has(rel)) {
        if (/from "@sentry\/nextjs"|import\("@sentry\/nextjs"\)|require\("@sentry\/nextjs"\)/.test(read(rel))) offenders.push(rel);
      }
    }
  };
  walk(".");
  assert.deepEqual(offenders, []);
  assert.equal(fs.existsSync(path.join(root, "instrumentation.ts")), false, "no server instrumentation hook loading Sentry");
});

test("env examples use empty DSN placeholders, never a real DSN", () => {
  const web = read(".env.example");
  assert.match(web, /^NEXT_PUBLIC_SENTRY_DSN=""$/m);
  assert.doesNotMatch(web, /ingest\.sentry\.io/);
  const mobile = read("../MobileApp/.env.example");
  assert.match(mobile, /^EXPO_PUBLIC_SENTRY_DSN=""$/m);
  assert.doesNotMatch(mobile, /ingest\.sentry\.io/);
});

test("mobile init is production-only and wired into the root layout", () => {
  const src = read("../MobileApp/sentry.ts");
  assert.match(src, /NODE_ENV === "production"/);
  assert.match(src, /EXPO_PUBLIC_SENTRY_DSN/);
  assert.match(src, /Sentry\.init\(/);
  assert.match(read("../MobileApp/app/_layout.tsx"), /import "\.\.\/sentry"/);
});

test("sanitizeError reports every server error to Sentry, so routes never capture twice", () => {
  const errors = read("lib/errors.ts");
  assert.match(errors, /import \{ captureServerException \} from "@\/sentry\.server\.config"/);
  const fn = errors.match(/export function sanitizeError\(err: unknown, context\?: string\): string \{([\s\S]*?)\n\}/);
  assert.ok(fn, "sanitizeError exists");
  assert.match(fn[1], /captureServerException\(err, context\)/);
  // The generate route relies on the shared sanitizer instead of its own capture.
  const src = read("app/api/shows/[id]/generate/route.ts");
  assert.doesNotMatch(src, /captureServerException/);
  const caught = src.match(/catch \(err\) \{([\s\S]*?)\n  \}/);
  assert.ok(caught, "generate route has a catch block");
  assert.match(caught[1], /sanitizeError\(err, "generateEpisode"\)/);
  assert.match(caught[1], /friendlyGenerateError\(err\)/);
  assert.match(caught[1], /NextResponse\.json\(\{ error: message \}, \{ status \}\)/);
});

test("background generation failures reach Sentry from the shared funnel, not the routes", () => {
  const src = read("lib/run-generation.ts");
  assert.match(src, /import \{ captureServerException \} from "@\/sentry\.server\.config"/);
  const caught = src.match(/catch \(err\) \{([\s\S]*?)\n  \}/);
  assert.ok(caught, "run-generation has a catch block");
  assert.match(caught[1], /captureServerException\(err, "background generation"\)/);
  // Both routes answer 202 and hand the work to the funnel, so neither may
  // capture — the funnel owns the signal and a second capture would double it.
  // The generate route hands off through runJob (lib/run-job.ts), which runs the funnel.
  assert.match(read("lib/run-job.ts"), /runGenerationInBackground\(/, "run-job: hands off to the funnel");
  for (const [route, handoff] of [
    ["app/api/shows/[id]/generate/route.ts", /runJob\(/],
    ["app/api/episodes/[id]/regenerate/route.ts", /runGenerationInBackground\(/],
  ]) {
    const routeSrc = read(route);
    assert.doesNotMatch(routeSrc, /captureServerException/, `${route}: no direct capture`);
    assert.match(routeSrc, handoff, `${route}: hands off to the funnel`);
  }
});

test("manual voice failures reach Sentry from generate.ts, not the routes", () => {
  const src = read("lib/generate.ts");
  assert.match(src, /import \{ captureServerException \} from "@\/sentry\.server\.config"/);
  const caught = src.match(/catch \(voiceErr\) \{([\s\S]*?)\n    \}/);
  assert.ok(caught, "voice catch exists");
  // Scheduled runs rethrow before the capture, so the background funnel owns
  // them and a manual failure is never reported twice.
  assert.ok(
    caught[1].indexOf("if (scheduledRun) throw voiceErr;") <
      caught[1].indexOf('captureServerException(voiceErr, "manual voice")'),
    "scheduled runs rethrow before the capture",
  );
  assert.match(caught[1], /captureServerException\(voiceErr, "manual voice"\)/);
});

test("failed scheduled generations reach Sentry from the dispatch route", () => {
  const src = read("app/api/cron/dispatch/route.ts");
  assert.match(src, /import \{ captureServerException \} from "@\/sentry\.server\.config"/);
  // Promise.allSettled swallows the reason, and the response counts are not
  // kept anywhere: the rejected branch must report or the failure is invisible.
  assert.match(src, /result\.status === "rejected"/);
  assert.match(src, /captureServerException\(result\.reason, "scheduled generation"\)/);
  // Stable context only: a per-run value would explode Sentry tag cardinality.
  assert.doesNotMatch(src, /captureServerException\([^)]*\$\{/);
});

test("reaped stuck runs reach Sentry from the reaper and the dispatch route", () => {
  // A worker that dies mid-run throws nothing: neither the background
  // funnel nor the dispatch settled loop can see it. The only record was
  // the runs row the reaper (manual runs) and the dispatch stale update
  // (scheduled runs) write — so both must capture, or a dead worker is
  // invisible in Sentry. Fixed message and context in both: Sentry groups
  // the timeouts into one issue per path and counts them.
  const reaper = read("lib/reap-runs.ts");
  assert.match(reaper, /import \{ captureServerException \} from "@\/sentry\.server\.config"/);
  assert.match(reaper, /returning id/);
  assert.match(reaper, /captureServerException\(new Error\("Generation timed out"\), "stuck run reaped"\)/);
  assert.doesNotMatch(reaper, /captureServerException\([^)]*\$\{/);
  const dispatch = read("app/api/cron/dispatch/route.ts");
  assert.match(dispatch, /captureServerException\(new Error\("Generation attempt timed out"\), "stale scheduled run"\)/);
  assert.doesNotMatch(dispatch, /captureServerException\([^)]*\$\{/);
});

test("live channel pass failures reach Sentry from the runtime funnel, not the routes", () => {
  const src = read("lib/live-channel-runtime.ts");
  assert.match(src, /import \{ captureServerException \} from "@\/sentry\.server\.config"/);
  // runChannel swallows every pass failure (wake, top-up, voicing) and the
  // queue job route answers { ok: true } regardless, so the funnel's catch
  // must report or a dead NEON Live channel is invisible in Sentry.
  assert.match(src, /captureServerException\(err, "live channel pass"\)/);
  // Stable context only: a per-session or per-lease value would explode
  // Sentry tag cardinality.
  assert.doesNotMatch(src, /captureServerException\([^)]*\$\{/);
  const job = read("app/api/cron/job/route.ts");
  assert.doesNotMatch(job, /captureServerException/, "job route: no direct capture");
  assert.match(job, /runChannel\(/, "job route: hands off to the funnel");
});

test("the Worker upload stays minified, so startup stays under Cloudflare's CPU limit", () => {
  // Without it wrangler uploads the server code re-expanded, and deploys fail now and then with error 10021.
  assert.match(read("wrangler.jsonc"), /^\s*"minify": true,$/m);
});
