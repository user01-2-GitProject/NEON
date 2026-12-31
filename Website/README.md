# NEON Podcasts

Generate podcast episodes from Markdown briefings. Owners create
shows, upload `.md` briefings, and generate a downloadable episode (script via
Claude → audio via hosted TTS → mp3 + show notes).

> **Code home:** this app lives in [`user01-2-GitProject/NEON`](https://github.com/user01-2-GitProject/NEON)
> under `Website/` (formerly the `neon-podcasts` repo root). The Expo app is the sibling
> `MobileApp/` folder. Run the commands below from `Website/`. The Cloud Run service
> and GCP project keep the `neon-podcasts` name.

For public routes, search metadata, and release checks, see the [Website and SEO maintainer guide](docs/website-seo.md).

See [`docs/PLAN.md`](docs/PLAN.md) for the full plan. The single-user MVP has
shipped (multiple shows, `.md` upload, script + TTS generation); the **scheduler**
is the one remaining MVP piece. `docs/PLAN.md` now also lays out the forward
**Native App & Product Roadmap** — real accounts, audio on a CDN, a token-based
JSON API, in-app publishing + players, nudges/steering, a React Native (Expo) app,
and subscriptions.

## Stack

- **Next.js 16** (App Router, TypeScript) — deployed to Cloudflare Workers via OpenNext (`wrangler.jsonc`, `worker.ts`)
- **Cloudflare D1** (SQLite) — the `DB` binding in `wrangler.jsonc`
- **Script LLM** — Claude via `@anthropic-ai/sdk`, **or OpenRouter** (one key for
  Claude + OpenAI + more). Pick with `LLM_PROVIDER`.
- **TTS** — OpenAI, ElevenLabs, or a **local / self-hosted** OpenAI-compatible
  engine (Kokoro, Piper via openedai-speech, LocalAI). See "Local voices" below.
- Audio is stored in D1 by default (`episode_audio` table); set `STORAGE_PROVIDER=s3` for R2/S3
- Auth.js email/password accounts stored in D1; owner/member roles share all shows

## Setup

1. **Install**
   ```bash
   npm install
   ```

2. **Configure env** — copy `.env.example` to `.env.local` and fill in:
   - No database env var: D1 is bound as `DB` in `wrangler.jsonc` (local dev serves it through wrangler; see `.env.example`)
   - `OWNER_EMAILS` — comma-separated owner email addresses; other accounts are read-only
   - `OWNER_SIGNUP_SECRET` — private one-time owner enrollment secret; keep it from members
   - `AUTH_SECRET` — a long random Auth.js session secret
   - Script LLM: `LLM_PROVIDER=anthropic` + `ANTHROPIC_API_KEY`, **or**
     `LLM_PROVIDER=openrouter` + `OPENROUTER_API_KEY` (+ optional `OPENROUTER_MODEL`)
   - TTS: `TTS_PROVIDER` = `openai` (`OPENAI_API_KEY`), `elevenlabs` (`ELEVENLABS_API_KEY`), or `local` (see Local voices)

3. **Create the local schema**
   ```bash
   npm run db:migrate:local
   ```
   This applies the `db/d1` migrations to the local D1 database. Production uses `npm run db:migrate` (`--remote`).

4. **Seed the worked examples (optional, repeatable)**
   ```bash
   npm run seed:examples
   ```
   Adds two inactive, NEON-owned example shows with a published three-minute
   sample episode each: "Sterling Reads the News" (news brief) and "Rarely Made
   History" (narrative essay). They appear first on `/browse` with an Example
   chip; re-running updates the same rows. The silent mp3 fixture and its
   ffmpeg command are documented in `scripts/fixtures/README.md`.

5. **Run**
   ```bash
   npm run dev
   ```
   Open http://localhost:3000, create an account with an email in `OWNER_EMAILS` and the owner enrollment secret, sign in, create a show, upload a
   `.md` briefing, and click **Generate now**.

Accounts use Auth.js Credentials with scrypt password hashes in `users`; no external
auth provider keys are needed. On sign-up and sign-in, the role is set from
`OWNER_EMAILS` after the account has supplied `OWNER_SIGNUP_SECRET` once. This
prevents public sign-up from claiming an owner address. A newly added owner signs
in again to get the role; removing an email from `OWNER_EMAILS` blocks writes
immediately.
Run `npm run db:migrate` before deploying this change. The old `APP_PASSWORD`
cookie cannot authenticate to the new app. The cron endpoint still uses
`CRON_SECRET`, and RSS/listen pages and feed-token audio remain public.

### Fixing QA and fact-check notes

**Fix these issues** and **Make these changes** ask Rockefeller first and cost
nothing. With a staff key, Rockefeller reads `GET /api/staff/fixes` (each request
has its instructions and material) and sends the edits to
`POST /api/episodes/<episode_id>/fact-check/fix` as
`{"edits":[{"find":"...","replace":"..."}]}`. The site can't call Rockefeller, so
they have to check. **Don't wait, use paid AI** uses the OpenRouter key instead.

### Edit an episode's transcript (TTS re-splice)

On a show page, an owner can open **✏️ Fix a sentence** on an episode with a script.
They save one sentence, or every changed sentence with **Save all**. Without
audio, only the transcript is saved. With audio, the app re-reads once from the
first changed sentence to the end in the show's voice, then uses ffmpeg to
join the untouched beginning to the new reading with a short crossfade. The
corrected text is saved back into the episode's script; the episode keeps its
published/draft status.

This needs the `ffmpeg` executable on the server (and `ffprobe` for an exact
input length; without it the length is estimated from the script). Both are
installed in the current Linux dev container (`/usr/bin/ffmpeg`,
`/usr/bin/ffprobe`); in production they live in the `containers/audio`
sidecar (see `wrangler.jsonc`). In a runtime with no ffmpeg reachable, this
endpoint will answer 502 — no script or audio is changed when the splice fails.

**Accuracy limit:** the current TTS providers return audio bytes but no
per-sentence timestamps, so the join point is *stubbed*: the stored script is
split into sentences and the word count before the chosen sentence is used to
estimate where it starts in the mp3. Pauses, numbers and unusual pacing can move
the join by a fraction of a second. The API response includes
`"stubbed": true` and the page shows the same warning. Listen to the result
before publishing. A provider that returns word timings can replace the
word-count estimate without changing the splice.

Neon Auth was considered first, but its SDK required Next.js 16 while the app
was still on Next.js 15. The app has since moved to Next.js 16; Auth.js
remains the auth stack.

### Google sign-in

Create a Google Cloud OAuth 2.0 **Web application** client. Configure the Google
Auth Platform branding and audience; if the app is in testing, add intended users
as test users. Add these exact Authorized redirect URIs:

- `https://www.needlesslyengineeredonlinenetwork.com/api/auth/callback/google`
- `http://localhost:3000/api/auth/callback/google`

Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` as Worker secrets and in `.env.local`
for local development. Google sign-in requires a verified Google email, creates
or updates the matching user, and grants owner access only when that email is in
`OWNER_EMAILS`. It does not use `OWNER_SIGNUP_SECRET`. Signing in with Google
clears any old password hash on that email account, so the password cannot later
take over its Google-verified owner role. Password sign-in remains available to
accounts that have not switched to Google. No schema migration is needed because
`users.password_hash` is already nullable.

## Checks

Before opening a PR, run these from `Website/`:

```bash
npm run typecheck   # tsc --noEmit
npm test            # node test runner over tests/*.test.cjs
npm run check:sql   # compile every SQL tagged template against the D1 schema
npm run build       # next build
```

`npm run lint` does not work right now: Next.js 16 removed `next lint`
and the repo has no ESLint setup yet, so run `typecheck` + `test` + `check:sql` instead.

## API tokens

After signing in as an owner, create a token with `POST /api/tokens` using JSON
`{"label":"My client","scope":"read_only"}` or `"read_write"`. The response
contains the raw `token` once; save it securely. For example, in the browser
console while signed in:

```js
await fetch("/api/tokens", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ label: "My client", scope: "read_only" }),
}).then((response) => response.json());
```

Send the returned token with `Authorization: Bearer <token>` to existing `/api/*`
show, briefing, episode, and settings routes. `read_only` permits GET requests;
`read_write` also permits mutations and generation. A bearer header takes
precedence over a browser cookie. `GET /api/tokens` lists metadata without raw
tokens; `DELETE /api/tokens/<id>` revokes one. Token management requires an owner
browser session. Cron still uses `CRON_SECRET`; RSS, listen pages, and feed-token
audio remain separate public paths. No new environment variable is required.

```bash
curl -H "Authorization: Bearer $NEON_API_TOKEN" https://your-app.example/api/shows
```

## Generation limits

Generation is capped per user over a rolling 24 hours. Usage is the runs on shows
the user owns (`shows.user_id`, set when a show is created). An on-demand generate
checks the caller; the scheduler checks the show's owner. Approved owners are
unlimited, as are shows created before ownership was recorded. Everyone else gets
the caps from `app_settings`:

| Key | Default | Meaning |
|---|---|---|
| `gen_limit_episodes_per_day` | `5` | finished or in-flight runs per 24 h (`0` blocks generation) |
| `gen_limit_cost_cents_per_day` | `100` | summed `runs.cost_cents` per 24 h |

Over a cap, `POST /api/shows/<id>/generate` returns **429** with the reason, and
the scheduler marks that slot's run `skipped` (reason in `runs.error`) and moves
the show to its next slot. `GET /api/me/usage` returns the caller's usage and caps;
the dashboard shows it.

Owners edit both caps under **Settings → Generation limits**, which uses
`GET /api/limits` and `POST /api/limits {"episodes_per_day": 5, "cost_cents_per_day": 100}`
(non-negative integers; owner browser session only).

## Local voices (self-hosted TTS)

Set `TTS_PROVIDER=local` and point `LOCAL_TTS_URL` at any **OpenAI-compatible**
`/v1/audio/speech` endpoint. Tested shapes:

- **[Kokoro-FastAPI](https://github.com/remsky/Kokoro-FastAPI)** — fast, high-quality local voices
- **[openedai-speech](https://github.com/matatonic/openedai-speech)** — wraps Piper / Coqui / XTTS

### Quickstart with Kokoro-FastAPI (local, free)

```bash
# 1. Start the local TTS engine (Docker). CPU image shown; GPU image also exists.
docker run -it --rm -p 8880:8880 ghcr.io/remsky/kokoro-fastapi-cpu:latest

# 2. In .env.local, point the app at it:
TTS_PROVIDER=local
LOCAL_TTS_URL=http://localhost:8880/v1/audio/speech
LOCAL_TTS_VOICE=af_sky        # try: af_bella, am_adam, bf_emma, bm_george ...
# LOCAL_TTS_MODEL and LOCAL_TTS_API_KEY are optional

# 3. Run the app locally and generate — it will narrate with the local voice.
npm run dev
```

Prefer Piper/Coqui/XTTS voices? Run
[openedai-speech](https://github.com/matatonic/openedai-speech) instead (same
OpenAI-compatible API) and set `LOCAL_TTS_URL` to its `/v1/audio/speech` URL.

⚠️ **Reachability:** the deployed app runs on Cloudflare Workers and
**cannot reach your machine's `localhost`.** Local voices work when you (a) run the
app locally (`npm run dev`), or (b) expose the TTS engine at a URL the Worker can
reach (a tunnel like cloudflared/ngrok, or a self-hosted box). Hosted providers
(OpenAI / ElevenLabs) have no such constraint.

## NEON Live channel

`/live` is one persistent channel. It wakes when someone opens the page and
idles about a minute after the last viewer leaves. No viewers means no model
calls.

- **Lead-in:** a station ID, up to three show promos and today's topic, in
  free Edge voices. It plays while the hosts write their opener.
- **Hosts:** Rex and Nova, on free OpenRouter models. They need an OpenRouter
  key (Settings or `OPENROUTER_API_KEY`). A second model checks every segment,
  and unchecked lines never air. Without a key, the channel plays the latest
  episodes ("NEON Replay").
- **Delay:** lines queue up ahead of air time. Owners can drop queued lines,
  change the genre or delay, or use the kill switch, all on `/live`.
- **Joining:** people and agents join the channel's room like any live
  session (same API). The hosts answer them within about 30 seconds.

### Running it locally

Local dev uses the same D1 database as production, served locally by
wrangler — there is no separate local database to configure. Apply the
schema once with `npm run db:migrate:local` (Setup step 3), then run the
channel with canned hosts:

```bash
LIVE_CHANNEL_DEMO_HOSTS=1 npm run dev -- --port 3001
```

`LIVE_CHANNEL_DEMO_HOSTS=1` swaps in canned hosts when there is no model
key. It only works outside production; to hear the real hosts locally,
set `OPENROUTER_API_KEY` instead.

## When the main OpenRouter key runs out

Every OpenRouter request goes through `openRouterSend()`
(`lib/openrouter-backup.ts`). When OpenRouter says the main key is out of
credit, the same request is sent again on the backup key, the switch in
Settings moves to the backup once, and everyone on `OWNER_EMAILS` gets one
email. If both keys are out, nothing moves and the email says so. The site
never moves back by itself: an owner tops up the main key and presses the swap
button. Busy models, rate limits and outages never cause a swap. "Check both
keys" in Settings says whether the two keys share an account (and so one
balance).

## Deploy (Cloudflare Workers)

Production is the `neon-website` Worker (`wrangler.jsonc`): it owns both
custom domains, the D1/R2/queue/container bindings, and the cron triggers.
From `Website/`:

```bash
npm run db:migrate   # apply db/d1 migrations to production D1 (--remote)
npm run cf:deploy    # opennextjs-cloudflare build && deploy
```

Non-secret config lives in `wrangler.jsonc` `vars`; secrets are set on the
Worker itself (`wrangler secret put`, or the Secret Drop page), never committed. Note `npm run secrets:push` still sends
`SECRETS.env` to the old Vercel project — it does not update the Worker.
Scheduled episodes dispatch hourly (`5 * * * *`) and the D1 backup runs at
04:00 UTC, both from the Worker's cron triggers in `wrangler.jsonc`.

## Project layout

```
app/                     # App Router pages + API routes
  api/auth/              # login / logout
  api/shows/             # show CRUD, briefings, generate
  api/episodes/[id]/audio# streams / downloads the stored mp3
  shows/[id]/            # show detail (briefings, generate, episodes)
components/              # client components (forms, panels)
lib/                     # db, auth, claude, tts, generation orchestrator
db/d1/                  # D1 migrations (applied by `npm run db:migrate`)
```

## Design rules (apply to every agent and contributor)

- **Mobile first.** Design and check the phone view before anything else.
- **Clean artwork.** Show and feature/live player artwork carries no lettering: no titles,
  subtitles or words baked into or laid over the image. The art is mainly for Apple Podcasts
  and Spotify, which show their own text. Put any needed text outside the image (or in
  accessibility labels only). A small LIVE badge on the live player is the one exception.
