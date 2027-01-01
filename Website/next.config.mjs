import { readFileSync } from "node:fs";
// Local secrets vault (../SECRETS.env, git-ignored). Values already set in the
// environment or .env.local win. Missing on Vercel, which has its own copy
// (npm run secrets:push).
try {
  process.loadEnvFile(new URL("../SECRETS.env", import.meta.url));
} catch {
  /* no vault on this machine */
}

// The Cloudflare build (NEON_WORKER_BUILD=1, set by the deploy and preview
// workflows and the cf:* scripts) swaps packages that never run there for an
// empty module. Startup time tracks bundle size, and the Worker sits close to
// Cloudflare's startup CPU limit. Local `next dev`/`next build` keep them.
const workerBuild = process.env.NEON_WORKER_BUILD === "1";
const workerUnused = "./lib/worker-unused.ts";

// Addresses the old website used. Google still knows them, and each show's
// podcast feed gives its old show page as the show's website. Without these
// they answered "not found" or the sign-in page.
const OLD_SHOW_PAGES = {
  "501-diamond-hands": "c311cb0e-cea5-47dc-af10-26dce371ed51",
  "district-daily-dose": "f3f0fc02-dac5-4310-b25a-163fa8b6b861",
  "four-season-parenting": "345925cc-0982-410c-9709-dac134f042c5",
  "never-hurt-a-fly": "f6f1d1e2-af6e-482a-8a76-38103f1f8e73",
  "rarely-make-history": "d2d90acd-7d69-4d19-83b8-3dfaa3236129",
};
// These were in vercel.json, which the website's current host doesn't read.
const OLD_FEEDS = [...Object.keys(OLD_SHOW_PAGES), "the-going-rate"];

const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Shown in Settings, so someone writing to us can say which version they have.
  env: { NEON_VERSION: [pkg.version, process.env.GITHUB_SHA?.slice(0, 7)].filter(Boolean).join(" · ") },
  ...(workerBuild
    ? { turbopack: { resolveAlias: { "@aws-sdk/client-s3": workerUnused, "msedge-tts": workerUnused } } }
    : {}),
  // Free Edge voices talk over a WebSocket (msedge-tts -> ws). Load it from
  // node_modules at runtime rather than bundling, so ws's optional native
  // add-ons don't break the build.
  async redirects() {
    return [
      // The Money desk closed; its shows are on News.
      { source: "/business", destination: "/news", permanent: true },
      { source: "/money", destination: "/news", permanent: true },
      { source: "/culture", destination: "/parenting", permanent: true },
      { source: "/blog/one-shot-atlas", destination: "/atlas", permanent: true },
      { source: "/archive", destination: "/browse", permanent: true },
      { source: "/dashboard", destination: "/browse", permanent: true },
      // The Going Rate has a feed but no show page of its own today.
      { source: "/shows/the-going-rate", destination: "/news", permanent: false },
      { source: "/the-going-rate", destination: "/news", permanent: false },
      // Unsuspected Killers has no show page today either; Justice is its desk.
      { source: "/shows/unsuspected-killers", destination: "/true-crime", permanent: false },
      { source: "/unsuspected-killers", destination: "/true-crime", permanent: false },
      // Closed sections Google still lists.
      { source: "/opinion", destination: "/browse", permanent: true },
      { source: "/home-and-garden", destination: "/browse", permanent: true },
      ...Object.entries(OLD_SHOW_PAGES).map(([slug, id]) => ({ source: `/shows/${slug}`, destination: `/shows/${id}`, permanent: true })),
      // The exact address only: the podcast feeds live under these names.
      ...Object.entries(OLD_SHOW_PAGES).map(([slug, id]) => ({ source: `/${slug}`, destination: `/shows/${id}`, permanent: true })),
      ...OLD_FEEDS.map((slug) => ({ source: `/feed-${slug}.xml`, destination: `/${slug}/feed.xml`, permanent: true })),
    ];
  },
  // The 5W Global Atlas is one standalone page (public/5w.html), open to
  // everyone. On Cloudflare the assets layer serves it at /5w before the
  // worker runs; this rewrite does the same under `next dev` and `next start`.
  async rewrites() {
    return { beforeFiles: [{ source: "/5w", destination: "/5w.html" }] };
  },
  // Security headers the live app was missing entirely. Verified live
  // 2026-12-02 on neon-podcasts.vercel.app: only Vercel's default HSTS
  // was present — no CSP, no X-Frame-Options, no X-Content-Type-Options,
  // no Referrer-Policy, no Permissions-Policy. Any site could frame the
  // app (clickjacking against the signed-in owner session) and MIME
  // sniffing was unmitigated. The Nov 2026 headers fix lived in the old
  // static site's vercel.json; they never followed the code into
  // Website/ when the repo was restructured (PR #203, Dec 1). They live
  // here now so they travel with the app code, not the host config.
  // Next loads exactly ONE config file: this .mjs wins over any
  // next.config.ts, which would be silently ignored (verified 2026-12-04:
  // a parallel .ts with these headers built green but served none).
  //
  // Deliberately no script-src / style-src / img-src / connect-src here:
  // Next.js serves inline runtime scripts, and the app talks to Sentry
  // and same-origin audio, so those directives need a nonce design first
  // (see .jules/sentinel.md, 2026-12-02). Every directive below is safe
  // by construction — none of them can break a fetch, script, or style.
  // The app frames nothing, captures no mic/camera (but on /voices/donate, below), and posts forms
  // same-origin only (verified 2026-12-02).
  //
  // Deliberately no upgrade-insecure-requests (removed 2026-12-05): in the
  // plain-HTTP local smoke test (http://127.0.0.1:3000) Chromium upgrades
  // subresource fetches to https, which fails against the HTTP dev server
  // with ERR_SSL_PROTOCOL_ERROR and reddened the web-smoke check on
  // /privacy and /terms. Production is HTTPS-only behind HSTS, so the
  // directive buys nothing there. Re-add it only alongside an HTTPS
  // smoke-test setup.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
      // The one page that records: people read four lines to donate their voice.
      {
        source: "/voices/donate",
        headers: [{ key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" }],
      },
      // No other site may show a NEON page in a frame, except the players under
      // /embed/ (Jimmy, 2026-12-30). Those carry their own, stricter policy
      // (lib/embed-page.ts), and middleware.ts keeps every other page out of there.
      {
        source: "/((?!embed/).*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Content-Security-Policy",
            value:
              "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
          },
        ],
      },
    ];
  },
  serverExternalPackages: workerBuild ? [] : ["msedge-tts"],
  experimental: {
    // Allow larger request bodies for .md uploads and generated audio handling.
    serverActions: {
      bodySizeLimit: "10mb",
    },
  },
};

export default nextConfig;

// Lets `next dev` read Cloudflare bindings (D1, R2) through wrangler.
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
if (process.env.NODE_ENV === "development") initOpenNextCloudflareForDev();
