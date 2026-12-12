# Sentinel 🛡️ — security journal

Critical learnings only. Routine fixes are not journaled.

## 2026-11-16 - Site shipped with no security headers; CSP cannot go hash-only yet

**Vulnerability:** The production site served no security headers at all —
no CSP, no `X-Frame-Options`, no `X-Content-Type-Options`, no
`Referrer-Policy`, no `Permissions-Policy`. Any site could frame the NEON
site (clickjacking), and MIME sniffing was unmitigated. Verified live
2026-11-16: only Vercel's default `Strict-Transport-Security:
max-age=63072000` was present.

**Learning:** The fix (a `headers` block in `site/vercel.json`) has a hard
constraint: every page carries an inline theme script in `<head>` plus
inline JSON-LD blocks, and the JSON-LD differs per page. A hash-only
`script-src` would silently block the JSON-LD (and the theme script) on
any page whose markup changes, so the CSP keeps `script-src 'self'
'unsafe-inline'` deliberately. The other directives (`object-src 'none'`,
`base-uri 'self'`, `frame-ancestors 'none'`, `form-action 'none'`,
`upgrade-insecure-requests`) still apply.

**Prevention:** If the inline theme script and JSON-LD ever move to
external files, drop `'unsafe-inline'` from `script-src` and re-verify
with the CSP coverage check (enumerate every fetched origin first).
Never "tighten" this CSP by removing `'unsafe-inline'` while inline
scripts remain — dark mode and the SEO schema break silently.

## 2026-11-16 - CSP blocked the site's only third-party frame; frames need enumerating too

**Vulnerability:** The morning's CSP (PR #40) set `default-src 'self'` with no `frame-src`, which silently blocks the TuneIn player iframe on every show page — and that iframe had no `sandbox` attribute, so had the CSP ever been loosened the embed could navigate the top page.

**Learning:** The CSP coverage check enumerated fetches, scripts, styles, fonts, images, and media — but not frames. `frame-src` falls back to `default-src`, so a missing directive is a deny, not a gap. A blocked embed makes no noise in the build; only a browser console shows the violation.

**Prevention:** Enumerate every `<iframe>` src host before shipping a CSP change, and add an explicit `frame-src` for each one. Sandbox every third-party frame even when the CSP already confines it — the CSP is the fence, the sandbox is the lock on the frame itself.

## 2026-11-18 - Hash-only script-src was possible all along; JSON-LD is not a script

**Vulnerability:** The CSP kept `script-src 'self' 'unsafe-inline'` because the 2026-11-16 entry claimed a hash-only policy "would silently block the JSON-LD (and the theme script)". With `'unsafe-inline'` present, any injected inline script runs — the CSP's main XSS mitigation was effectively off for inline code.

**Learning:** A `<script type="application/ld+json">` block is a data block, not executable code: the browser never executes it, so `script-src` does not govern it (confirmed against two independent write-ups of strict-CSP static sites). The only executed inline script on the site is the theme script, and it is byte-identical on all nine HTML pages — one SHA-256 hash (`'sha256-jiiNhIrO7F9veG/cT6sHPik7btwKG3qpRYjdOI+dgvQ='`) covers every page. The 2026-11-16 constraint was wrong about JSON-LD; the theme script was the only real blocker, and it hashes.

**Prevention:** Before declaring a CSP tightening impossible, check which inline blocks actually execute (plain `<script>` only — data blocks and external `src` scripts don't count) and whether the executed ones are identical across pages (one hash each). If any page's theme script ever changes, recompute its hash and update the CSP in the same PR, or dark mode breaks on that page. Never re-add `'unsafe-inline'` to `script-src` while the hash covers the only inline script.

## 2026-11-24 - CSP hash guard listed pages by hand; the new upload page slipped past it

**Vulnerability:** PR #140 added `site/upload/index.html` by copying another page, with the theme script's comment lines indented two spaces deeper. Same code, different bytes — so its SHA-256 (`'sha256-Jik3SQ8RBmjv9oD0tF3ruA9AztygTEeuoetzEB+WDOE='`) did not match the CSP hash, and the CSP blocks the theme script on every `/upload/` visit (dark-mode visitors get the light flash the script exists to prevent). The `csp-hash.test.ts` guard that is supposed to pin the hash to every page hardcoded its page list (`index.html`, `about/`, `archive/`, `dashboard/`, `shows/*`), so it never looked at `upload/` and the suite stayed green while a page shipped out of compliance.

**Learning:** A guard that enumerates its subjects by hand fails the same way the code it guards does: copy-paste a page and the list is stale. The 2026-11-18 entry's "one hash covers every page" invariant held only for the pages the test knew about — the eleventh page was never checked.

**Prevention:** Enumerate pages from the filesystem (top-level `*/index.html` plus `shows/*/index.html`), never a hardcoded list — a new page must land in the check automatically. Keep the theme script byte-identical across pages; an indentation-only change breaks the hash. Never "fix" a mismatch by adding a second hash or re-adding `'unsafe-inline'` — restore byte-identity instead.

## 2026-11-27 - CSP connect-src 'self' silently broke the 4SP episode list; the feed URL pointed at the feed host

**Vulnerability:** 4 Season Parenting's feed URL in `App.tsx` (and the dashboard snapshot in `stats.ts`) pointed at `https://neon.pawating.com/...`, while the live CSP pins `connect-src 'self'`. The browser blocked the in-page fetch, so the live show page rendered only the fallback ("The episode list could not be loaded…") with no episodes — verified live 2026-11-27, while the feed itself was current. The suite stayed green: the CSP guards pinned the script hash and img-src, but nothing read the feed URLs.

**Learning:** A CSP directive is a deny for the origins it doesn't name, and a fetch to the network's own feed host is still a third-party fetch. The failure was invisible because the page falls back to a working link and the only signal is a console event nobody watches.

**Prevention:** Feed URLs stay same-origin; the Vercel rewrite is what serves them from the feed host. `feed-origin.test.ts` pins all three legs — connect-src stays 'self', every feed URL is same-origin, and every feed path is covered by a rewrite. Never "fix" a blocked feed fetch by adding the feed host to connect-src — route it same-origin instead.

## 2026-11-28 - npm audit is blind to the Vite dev-server RCE; pin the floor in a test

**Vulnerability:** GHSA-p4f5-76q4-ffq7 (Critical, CVSS 9.1, Nov 2026) — a dev-server RCE in Vite 4.0.0–8.3.6, fixed in 8.3.7 (which needs rolldown 1.2.17+). This repo already runs vite 8.3.8 / rolldown 1.2.19, so nothing was exploitable — but nothing was pinning that either: `npm audit` returns 0 vulnerabilities for affected vite (the advisory never reached the audit feed), and the audit endpoint is blocked outright in this sandbox. A lockfile regen or a widened `^` range could have reintroduced the vulnerable dev server with a green audit.

**Learning:** The team's standard dependency check cannot see this CVE class. The repo already pins security invariants in tests (CSP hash, feed origin) — the dependency floor belongs in the same suite, as `dependency-versions.test.ts`: vite ≥ 8.3.7 and rolldown ≥ 1.2.17 in the lockfile, plus the `package.json` range floor.

**Prevention:** When a Critical toolchain CVE lands, don't just bump the version — pin the patched floor in `dependency-versions.test.ts` and prove the guard fails on the vulnerable version before merging. Never treat a clean `npm audit` as proof a Vite/React advisory is covered.

## 2026-12-05 - Page gates don't cover sibling API reads; audit every reader of a gated table

**Vulnerability:** The show page gated briefings, pronunciations, and the setup spec to owners (#212's page-side fix), but three API GETs behind the owner-only panels (`/api/shows/[id]/briefings`, `/pronunciations`, `/spec`) returned the same rows to any signed-in member — and any Google account can self-register as a member. The page gate was no gate at all for those reads (PR #253).

**Learning:** In this codebase the middleware only gates API *writes* to owners; GETs are open to any session and each handler must enforce ownership itself. A page-side fix creates a false sense of coverage — the panels fetch through API routes, and those routes are separate enforcement points.

**Prevention:** Whenever a data class is gated on a page (or anywhere), grep every API route that selects from the same tables and gate each read with the same predicate (`callerCanManageShow` in `lib/show-access.ts`). The `draft-visibility.test.cjs` suite now pins the three reads; extend it whenever a new owner-only read is added.

## 2026-12-08 - An upsert that reassigns user_id on conflict transfers ownership

**Vulnerability:** `POST /api/me/push-token` stored Expo tokens with
`on conflict (expo_push_token) do update set user_id = excluded.user_id` —
any signed-in member who submitted another user's token silently took over
that device's push row, so the victim's pushes went to the attacker. Expo
tokens are device identifiers, not secrets, and membership is open to any
Google account, so obtaining one (shared device, leaked log) is plausible.

**Learning:** An `ON CONFLICT DO UPDATE` that writes the owner column is a
cross-user transfer, not an idempotency trick: the conflict path runs for
whoever submits the key, not just its owner. The same shape appears in
`play_subscriptions`, but there the code checks the bound owner (409) before
the upsert — push-tokens skipped that check.

**Prevention:** Before any upsert that touches an owner column, look up the
row's current owner and refuse (409) when it belongs to someone else; keep
a `WHERE <table>.user_id = excluded.user_id` guard on the `DO UPDATE` so a
concurrent registration cannot win the race. Reuse the ownership-lookup fake
in `push-token.test.cjs` when a new token-bound table lands.

## 2026-12-09 - Page gates read the session role; the owner predicate lives in the DB

**Vulnerability:** The "view as" chain (`resolveViewAs`, `viewForSession` / `viewingAsOwner`, `POST /api/me/view-as`, `GET /api/me`) gated on the session's `role` alone, while every other owner check in the codebase requires role + `owner_approved` (`isLiveOwner`, `callerCanManageShow`, `ownerId`). A stored owner who has not been approved — mobile and email-code sign-ins leave `owner_approved` at its `false` default — therefore got the owner view: the episode edit page renders draft scripts server-side behind `viewingAsOwner` alone, while the sibling script API 404s the same caller. One page (`app/live/[sessionId]/page.tsx`) already worked around it with an inline `owner_approved` lookup.

**Learning:** The NextAuth session carries `role` but not `owner_approved`, and the JWT is minted at sign-in, so any gate built on the session alone is role-only by construction — including for a stale token after an owner is removed from `OWNER_EMAILS`. The approval flag has to be re-read from the users table on each gated decision, the way the API routes already do through `currentCaller`.

**Prevention:** Owner gates on pages must go through `viewForSession` / `viewingAsOwner` (which now reads `owner_approved` fresh and fails closed) or `ownerId()` — never the raw session role. If a new page needs an owner check, use one of those; if a new sign-in flow mints users, it must set `owner_approved` explicitly like the Google flow does, not rely on the column default.

## 2026-12-10 - Upload routes stored the caller's Content-Type; audio served it back

**Vulnerability:** `POST /api/episodes/[id]/audio` stored the
caller-supplied `Content-Type` (the multipart file's type, or the raw
body's header) verbatim in `audio_content_type`, and the audio GET served
the stored type back — so a `text/html` upload would render as a page on
the NEON origin (stored XSS) for anyone who can fetch the audio URL
(signed-in users for published episodes, the public via the `?feed=`
token). The body was also buffered with no size limit. The upload is
owner-only, so this needed an owner session — but covers and avatars
already validated magic bytes and pinned their types, and audio was the
one upload route that didn't.

**Learning:** Every upload route that stores bytes must pin the served
type to a detected one; trusting the caller's type is a stored-XSS hole
even when the route itself is owner-only, because the served bytes reach
every signed-in user (and the public feed). The fix follows the
cover/avatar pattern: `detectAudioType` / `checkAudioUpload` in
`lib/mp3.ts`, plus `safeAudioContentType` on the GET so older rows with a
stored hostile type are served as `audio/mpeg`.

**Prevention:** When a new upload route lands, check it against the
cover/avatar/audio trio: magic-byte validation, a size cap, and a pinned
served type — never store or serve a caller-supplied Content-Type.

## 2026-12-11 - SSRF guard checked IPv6 by string prefix; mapped/link-local forms slipped past

**Vulnerability:** `isPrivateAddress` in `lib/fetch-page.ts` (the guard on
the owner-pasted source-material URL fetch) checked IPv6 by string prefix:
`fc`/`fd`/`fe80`/`ff`, plus a dotted `::ffff:` strip. But `new URL()`
normalizes `http://[::ffff:127.0.0.1]/` to hostname `::ffff:7f00:1`, which
matched no prefix and was treated as public — as were `fe90::1`/`febf::1`
(link-local is fe80::/10, not just fe80:), NAT64 `64:ff9b::a9fe:a9fe`
(embeds 169.254.169.254), and 6to4 `2002:7f00:1::` (embeds 127.0.0.1).
The route is owner-only, so this needed an owner to paste a hostile link,
but the guard existed precisely for pasted links and did not hold.

**Learning:** Address checks must parse, not prefix-match: the same address
has many spellings, and URL/DNS layers normalize to forms the string check
never sees. Embedded-IPv4 transition forms (mapped, NAT64, 6to4) carry the
real destination inside the IPv6 groups.

**Prevention:** `isPrivateAddress` now parses the eight IPv6 groups and
checks ranges by mask (fc00::/7, fe80::/10, fec0::/10, ff00::/8, 100::/64,
2001:db8::/32), recursing into the embedded IPv4 for mapped/6to4 and
refusing NAT64 outright. `tests/source-material.test.cjs` pins the bypass
spellings. Any future address guard gets parsed-range checks plus a test
per spelling, never a prefix list.

## 2026-12-12 - API routes sanitized errors; public pages rendered them raw

**Vulnerability:** Every API route funnels server errors through
`sanitizeError`, but the home, browse, and library pages rendered the raw
database error message in a "Technical details" disclosure — home and
browse are guest-readable, so a DB outage would show table/column/
connection details to anyone.

**Learning:** The sanitization funnel only covers the surfaces that call
it. Server-component pages that catch their own load errors are a separate
surface, and a friendly headline above a raw-details block is still a
raw-details block.

**Prevention:** Pages that catch load errors log through `sanitizeError`
and render only the friendly copy (a boolean flag, never the message).
`tests/errors.test.cjs` pins the three pages; extend it when a new page
catches its own load error.
