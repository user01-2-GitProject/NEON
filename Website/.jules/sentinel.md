# Sentinel Security Journal

## [12-03-26] - Owner workbench page doubled as the public show page; drafts leaked to guests
**Vulnerability:** `app/shows/[id]/page.tsx` is both the owner's workbench and the public show page (guests may read it), but its episode/briefing/run queries had no status or owner filter. Every draft's title, full script, show notes, audio links, briefing text, and run history (costs + raw errors) rendered to anyone on the internet — no sign-in at all. The panels owner-gated their buttons (Publish, Regenerate) but not the data. The same gap lived in `app/api/episodes/[id]/script/route.ts` (full script for any id, any signed-in member) and `app/api/episodes/[id]/audio/route.ts` (the published-only check applied only with `?feed=`; without it any member streamed any draft).
**Learning:** Owner-gating UI controls is not access control. In a server component the data crosses to the client in the page payload whether or not a button is rendered, so the filter has to live in the query (or the route handler), not in the panel. The rest of the app already knew this — `/listen` and the catalog filter `status = 'published'` — but the show page was written as the owner's page first and opened to guests later without re-checking its queries.
**Prevention:** Any page or route that serves both owners and the public must filter at the query: `and (${owner}::boolean or status = 'published')` for lists, owner-only for briefings/runs. New public-or-guest surface gets a `draft-visibility`-style guard test that asserts the filter in the source. Never add a guest/public path to middleware without re-reading every query on the pages it opens.

## [11-23-26] - Error Information Leakage in API Endpoints
**Vulnerability:** Two API endpoints (`/api/shows/[id]/generate` and `/api/episodes/[id]/audio`) returned raw error messages directly to clients. These messages could contain sensitive information such as database connection details, API keys, internal file paths, stack traces, or third-party service error details.

**Learning:** The codebase used parameterized queries (preventing SQL injection) and had proper authentication/authorization, but error handling in user-facing API routes leaked internal error details. This is a common oversight where developers prioritize debugging convenience over security in error responses.

**Prevention:** Created a centralized `sanitizeError` utility in `lib/errors.ts` that:
1. Logs full error details (message + stack trace) server-side for debugging
2. Returns only generic messages ("An error occurred. Please try again later.") to clients
3. Accepts a context parameter for better server-side log correlation
Applied this to both vulnerable endpoints. Added `safeErrorMessage` for cases where specific validation errors are intentionally safe to expose.