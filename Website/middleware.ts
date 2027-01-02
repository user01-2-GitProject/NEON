import { NextResponse, type NextFetchEvent, type NextMiddleware, type NextRequest } from "next/server";
import NextAuth from "next-auth";
import authConfig from "@/auth.config";
import { sql } from "@/lib/db";
import { effectiveRole, roleForEmail } from "@/lib/auth";
import { sessionState } from "@/lib/account-settings";
import { GENRES } from "@/lib/genres";
import { isLegacyPublicPath } from "@/lib/legacy-feeds";
import { bearerForbiddenPath, bearerToken, bearerRequestAllowed, isCreatorPath, isSelfServicePath, isStaffPath, tokenHash, type ApiTokenScope } from "@/lib/api-tokens";

const GENRE_PATHS = new Set(GENRES.map(({ slug }) => `/${slug}`));
const PUBLIC_PREFIXES = ["/login", "/signup", "/art", "/episode-art", "/privacy", "/terms", "/email-choices", "/api/email-list", "/api/auth", "/api/cron", "/feed", "/listen", "/_next", "/favicon.ico", "/sw.js", "/manifest.webmanifest", "/brand", "/icon-192.png", "/icon-512.png", "/about", "/robots.txt", "/sitemap.xml", "/og-image.png", "/apple-touch-icon.png", "/5w", "/5W", "/blog", "/atlas", "/5w-atlas.html", "/5w.html", "/google951da3ab6a76f288.html", "/embed", "/embed-files", "/widget.js", "/oembed", "/qr", "/share-art"];
// The only addresses another website may show in a frame (next.config.mjs).
const PLAYER_PATH = /^\/embed\/(?:(?:episode|show)\/[0-9a-f-]{36}|live(?:\/now)?|preview)$/;
// Pages anyone can read without signing in (signing in is optional for
// listening). Creating, editing, profile and settings still need an account.
function isGuestPage(pathname: string, method: string): boolean {
  if (method !== "GET" && method !== "HEAD") return false;
  if (pathname === "/" || pathname === "/browse" || pathname === "/ask" || pathname === "/subscriptions" || pathname === "/plans" || pathname === "/live" || pathname === "/forum" || pathname.startsWith("/forum/") || GENRE_PATHS.has(pathname)) return true;
  // Making a clip uses only what the episode's own page already shows and plays.
  if (/^\/episodes\/[0-9a-f-]{36}(?:\/clip)?$/i.test(pathname)) return true;
  return /^\/shows\/[^/]+$/.test(pathname) && pathname !== "/shows/new";
}
// Decode the v5 session with Auth.js while keeping Node-only password code out of Edge.
const { auth } = NextAuth(authConfig);

const PUBLIC_CLIP = /^\/clips\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.mp4$/i;

const withAuth = auth(async (req) => {
  const { pathname } = req.nextUrl;
  // The 5W Global Atlas lives at /5w; /5W (as written on the board) lands there too.
  // Permanent, so Google keeps /5w as the one address.
  if (pathname === "/5W") return NextResponse.redirect(new URL("/5w", req.nextUrl), 308);
  if (pathname === "/google951da3ab6a76f288.html") return new NextResponse("google-site-verification: google951da3ab6a76f288.html", { headers: { "content-type": "text/html; charset=utf-8" } });
  // Frames are open under /embed/, so nothing but a player may answer there:
  // not the website's own "not found" page, whatever the address looks like.
  if (/^\/embed(?:\/|$)/i.test(pathname) && !PLAYER_PATH.test(pathname)) return new NextResponse("Not found", { status: 404 });
  if (PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"))) return NextResponse.next();
  if (isLegacyPublicPath(pathname)) return NextResponse.next();
  // Public podcast feeds. The route answers 404 unless an active show owns the slug.
  if ((req.method === "GET" || req.method === "HEAD") && /^\/[a-z0-9]+(?:-[a-z0-9]+)*\/feed\.xml$/.test(pathname)) {
    return NextResponse.next();
  }
  if (isGuestPage(pathname, req.method)) return NextResponse.next();
  // NEON Live channel: guests can watch, send "I'm here" and play aired audio.
  // The routes check everything themselves (owner-only PATCH, aired-only audio).
  // The header on every page: the LIVE chip's on-air check and the profile
  // circle. Both answer guests with a 200, so signed-out pages log no errors.
  // A bearer call to /api/viewer still goes through the token check below, so
  // the token's last-used time stays current.
  if (pathname === "/api/live/status" && req.method === "GET") return NextResponse.next();
  // The four plans are public. The route itself keeps the settings to owners.
  if (pathname === "/api/memberships" && req.method === "GET") return NextResponse.next();
  // One saved clip for each free voice. The route plays nothing else.
  if (pathname === "/api/voices/sample" && req.method === "GET") return NextResponse.next();
  if (pathname === "/api/voice-services" && req.method === "GET" && !req.headers.get("authorization")) return NextResponse.next();
  if (pathname === "/api/viewer" && req.method === "GET" && !req.headers.get("authorization")) return NextResponse.next();
  if (((req.method === "GET" || req.method === "HEAD") &&
      (pathname === "/api/live/channel" || /^\/api\/live\/turns\/[^/]+\/audio$/.test(pathname))) ||
      (req.method === "POST" && pathname === "/api/live/channel/heartbeat")) {
    return NextResponse.next();
  }
  // Recorded lives and the live schedule: anyone can read them. The routes
  // check drafts themselves (owners only), and every write stays owner-only below.
  if ((req.method === "GET" || req.method === "HEAD") && (pathname === "/api/live/replays" || pathname === "/api/live/schedule" || /^\/api\/live\/replays\/[^/]+\/(video|poster)$/.test(pathname))) {
    return NextResponse.next();
  }
  // The share menu: links, embed code and feeds of what anyone can already see.
  // And what plays after a published episode, for the player on every page.
  if (/^\/api\/episodes\/[0-9a-f-]{36}\/queue$/i.test(pathname) && req.method === "GET") return NextResponse.next();
  // The clips on the home page. The route plays only what is up there.
  // /clips/<id>.mp4 is the same video, for schedulers that need a file ending.
  if ((req.method === "GET" || req.method === "HEAD") && (
    /^\/api\/clips\/[0-9a-f-]{36}$/.test(pathname)
    || /^\/clips\/[0-9a-f-]{36}\.mp4$/i.test(pathname)
  )) return NextResponse.next();
  if (pathname === "/api/share" && (req.method === "GET" || req.method === "HEAD")) return NextResponse.next();
  // Google Play's notifications (Pub/Sub push); the route checks its shared secret.
  if (pathname === "/api/billing/play/rtdn" && req.method === "POST") return NextResponse.next();
  // NEON's own machines: ask for a piece to read, and hand it in. The routes
  // check the machine's own key, which opens nothing else.
  if (req.method === "POST" && (pathname === "/api/machine/next" || /^\/api\/machine\/(?:pieces|clips)\/[0-9a-f]{32}$/.test(pathname))) return NextResponse.next();
  // Donated voices, where they are switched on: these pages and routes check
  // everything themselves (lib/voice-donation-door.ts), and take no app key.
  if (process.env.VOICE_DONATIONS && /^\/(?:voices\/(?:donate|donated|check)|api\/voice-donations(?:\/.*)?)$/.test(pathname)) return NextResponse.next();
  // Stripe's notifications; the route checks their signature.
  if (pathname === "/api/billing/stripe/webhook" && req.method === "POST") return NextResponse.next();
  if ((req.method === "GET" || req.method === "HEAD") && /^\/api\/episodes\/[^/]+\/audio$/.test(pathname) && req.nextUrl.searchParams.has("feed")) {
    return NextResponse.next();
  }

  // A published episode's transcript is already on its public page. Google has to
  // be able to open this copy to read its noindex; the route keeps drafts back.
  if ((req.method === "GET" || req.method === "HEAD") && /^\/api\/episodes\/[0-9a-f-]{36}\/script$/i.test(pathname) && !req.headers.get("authorization")) {
    return NextResponse.next();
  }

  const authorization = req.headers.get("authorization");
  if (pathname.startsWith("/api/") && authorization) {
    if (bearerForbiddenPath(pathname, req.method)) {
      return NextResponse.json({ error: "Please sign in on the website to do this. An app key can't." }, { status: 403 });
    }
    const raw = bearerToken(authorization);
    if (!raw) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    try {
      const rows = (await sql`
        update api_tokens set last_used_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
        where token_hash = ${await tokenHash(raw)} and revoked_at is null
          and exists (select 1 from users u where u.id = api_tokens.created_by)
        returning scope,
          (select u.role from users u where u.id = api_tokens.created_by) as role,
          (select u.email from users u where u.id = api_tokens.created_by) as email,
          (select u.owner_approved from users u where u.id = api_tokens.created_by) as owner_approved
      `) as { scope: ApiTokenScope; role: string; email: string | null; owner_approved: boolean }[];
      const row = rows[0];
      if (!row) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
      if (
        !bearerRequestAllowed({
          scope: row.scope,
          role: effectiveRole(row.role, row.email),
          ownerApproved: row.owner_approved,
          method: req.method,
          pathname,
          contentType: req.headers.get("content-type"),
        })
      ) {
        return NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });
      }
      return NextResponse.next();
    } catch {
      return NextResponse.json({ error: "We couldn't check your sign-in just now. Try again in a minute." }, { status: 503 });
    }
  }

  const email = req.auth?.user?.email;
  if (!email) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
    const loginUrl = req.nextUrl.clone();
    // Someone heading to Create is new more often than not: show them sign-up.
    loginUrl.pathname = pathname.startsWith("/shows/new") ? "/signup" : "/login";
    loginUrl.searchParams.set("next", pathname + req.nextUrl.search);
    return NextResponse.redirect(loginUrl);
  }
  // A sign-in ended by "log out everywhere" may change nothing. Reads are
  // checked by auth() in the pages and routes, and so is this if the lookup fails.
  if (pathname.startsWith("/api/") && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const user = req.auth?.user as { id?: string; signedInAt?: unknown } | undefined;
    try {
      const state = user?.id ? await sessionState(sql, user.id, user.signedInAt) : null;
      if (!state || state.ended || state.email.toLowerCase() !== email.toLowerCase()) {
        return NextResponse.json({ error: "Please sign in first." }, { status: 401 });
      }
    } catch {
      return NextResponse.json({ error: "We couldn't check your sign-in just now. Try again in a minute." }, { status: 503 });
    }
  }
  // Any signed-in user (member or owner) may manage their own subscriptions,
  // devices/tokens, and account deletion.
  if (
    (pathname === "/api/assistant" && req.method === "POST") ||
    ((pathname === "/api/me/voice-keys" || pathname === "/api/me/voice-credit") && req.method === "PUT") ||
    isSelfServicePath(pathname) ||
    isCreatorPath(pathname, req.method, req.headers.get("content-type"))
  ) {
    return NextResponse.next();
  }
  if (pathname.startsWith("/api/") && !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
    const user = req.auth?.user as { id?: string; role?: string } | undefined;
    const configured = roleForEmail(email);
    const ownerClaim = user?.role === "owner" && configured === "owner";
    const staffClaim = user?.role === "staff" && configured === "staff" && isStaffPath(pathname, req.method);
    if (!user?.id || (!ownerClaim && !staffClaim)) {
      return NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });
    }
    // Owner approval can be withdrawn after a cookie was minted. Some
    // privileged route handlers rely on middleware for their write guard.
    try {
      const [row] = (await sql`
        select role, owner_approved from users where id = ${user.id} and email = ${email.toLowerCase()} limit 1
      `) as { role: string; owner_approved: boolean }[];
      if (!row || (ownerClaim && !(row.role === "owner" && row.owner_approved === true))) {
        return NextResponse.json({ error: "You don't have permission to do that." }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: "We couldn't check your sign-in just now. Try again in a minute." }, { status: 503 });
    }
  }
  return NextResponse.next();
});

// Schedulers fetch homepage clips as plain files. Auth.js must not run here:
// its CSRF and callback cookies make the video look login-gated.
export default function middleware(req: NextRequest, event: NextFetchEvent) {
  if ((req.method === "GET" || req.method === "HEAD") && PUBLIC_CLIP.test(req.nextUrl.pathname)) {
    return NextResponse.next();
  }
  return (withAuth as unknown as NextMiddleware)(req, event);
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|clips/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\\.mp4$).*)"] };
