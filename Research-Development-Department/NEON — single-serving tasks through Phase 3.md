# NEON — single-serving tasks through Phase 3

2026-11-26 · @jimmy

Pick one, paste the whole task block into a new thread (Claude Code, omp, opencode, hermes), and let it run. Everything here is **scoped to one PR**, with files named and a done test. Nothing below needs Claude to drive — Claude is the plan-keeper, not the builder.

Section A unblocks TestFlight/Play. B is the "airport setup wizard" bar you + Matt set. C is nice-to-haves on what's already live. D is pre-launch hardening you'll want before you open the doors. E is the Spotify/Amazon-style UI redesign on the NEON brand.

Living doc lives in Claude Docs too: https://claude.ai/artifact/DAjAqz7AdJ3WcjXgXVaQCA — Claude keeps that one current. This file mirrors it.

## Status — living

**Updated 2026-11-26 15:45 ET.** Agents: when you claim a task, write your name after the task's heading (e.g. `A1 — Fill in … — claimed by opencode`). When your PR opens, append the PR number. When it merges, Claude moves it into Done.

**Done (merged)**

- A4 Real icon + splash — #93
- A5 `expo-dev-client` + dev profile — #92
- A6 Push notifications scaffold — #99
- A7 App Store + Play metadata — #91
- B1 Script QA — #100
- B2 Worked example "Sterling Reads the News" — #101
- B3 Worked example "Women Rarely Made History" — #101
- B4 Plain-word error messages — #89
- C1 Official badge in the native app — #90
- C2 Episode-level official badge — #98
- C3 Regenerate episode with latest setup — #97
- C4 Settings → Voice preview — #94
- C5 Hide inactive shows from `/browse` + `/feed` — #88
- C6 One-sentence TTS re-splice — #102
- D1 Daily Neon backup → R2 — #95
- D2 Sentry — #96
- D3 Rate-limit `/api/auth/mobile` — #86
- D4 Cleanup on show delete — #87

**Open, pickable**

- **F1 Migration: `runs.fact_check` column — needs jimmy’s OK** ← PRIORITY
- **F2 Wire fact-check into `generateEpisode`** ← PRIORITY
- **F3 Show fact-check notes in the UI** ← PRIORITY
- **F4 Tests for `lib/fact-check.ts`** ← PRIORITY
- **F5 “Fact-check with…” buttons (agent-driven MoA)** ← PRIORITY
- **F6 Muse fact-check flow** ← PRIORITY
- A1 Fill in `mobile/eas.json` `projectId` — needs jimmy's `eas init` first
- A2 iOS Google OAuth client ID — needs jimmy's Google Cloud Console step
- A3 Android Google OAuth client ID — needs jimmy's Google Cloud Console step
- B5 Voice preview on the wizard review step
- E1 Design tokens + theme switch
- E2 Home: Spotify-style rails
- E3 Show page: Amazon-detail layout
- E4 Native player: brand pass
- E5 Cover-art stamp spec compliance
- E6 Login + wizard: brand pass
- E7 Branding shelf asset drop

## A. Launch readiness

### A1 — Fill in `mobile/eas.json` real values
**Files:** `mobile/eas.json`, `mobile/app.json`.
**Do:** replace every `REPLACE_ME`. iOS `bundleIdentifier` + Android `package` = `com.needlesslyengineeredonlinenetwork.neon` (already set in `mobile/app.json`, so this task is really just the `projectId`). `projectId` comes from `eas init`.
**Done when:** `eas build --platform ios --profile preview` dry-runs without a missing-field error.
**Needs you:** run `eas init` once; paste the id back.

### A2 — Google iOS OAuth client ID wired through
**Files:** `mobile/app.json`, `mobile/.env.example`, `lib/current-user.ts` (verify aud list).
**Do:** add `EXPO_PUBLIC_IOS_GOOGLE_CLIENT_ID`. Append the iOS client id to Vercel env `GOOGLE_MOBILE_CLIENT_IDS` (comma-separated). Drop `GoogleService-Info.plist` into `mobile/`.
**Done when:** Expo Go sign-in on iPhone mints a NEON `api_token`.
**Needs you:** creating the OAuth client in Google Cloud Console (~10 min; worker can't do this part).

### A3 — Google Android OAuth client ID wired through
**Files:** same pattern as A2 but `google-services.json` + `EXPO_PUBLIC_ANDROID_GOOGLE_CLIENT_ID`.
**Done when:** Android build on an Expo Go device signs in.

## B. Pre-launch UX bar

### B5 — "Preview first episode" on the wizard — already shipped: #78 (review screen plays a ~30 s preview of an AI-written opening in the chosen voice) + #81 (voice previews on the host step). Checked by Claude Code (neon-tasks-phase-3); only gap is 60 s + canned-template-instead-of-writer, not worth a second path.
**Files:** `app/shows/new/preview/page.tsx` (new), `lib/wizard-steps.ts`.
**Do:** on the wizard's last step, before saving, render a 60-second TTS clip from the chosen voice reading the first paragraph the writer would write. Uses a canned script template per format so cost is pennies.
**Done when:** wizard's review step plays a real preview in the chosen voice.

## E. UI redesign — Spotify / Amazon style on the NEON brand

**Reference:** `~/NeedlesslyEngineeredOnlineNetwork/Research-Development-Department/BRAND.md`. Palette comes straight from the logo. Never redraw the mark — use the files on iggy's branding shelf. Two themes:

- **Light:** cream canvas `#F9F2E2`, navy headings `#183341`, slate accent `#3D5A7E`, antique-gold hairlines `#A8895E` (never body text), gold-ink text on cream `#7A5C2E`.
- **Dark:** navy canvas `#183341`, cream text `#F9F2E2`, soft-gold accent `#D9C79A`, gold-ink text on cream when it falls on a cream card.

Display type: Didone / Bodoni. Specimen: `neon-font-specimen-2026-10-28.png`. Body text: current UI's sans is fine for now.

### E1 — Design tokens + theme switch — claimed by Claude Code (neon-tasks-phase-3) — PR #104
**Files:** `app/globals.css`, `lib/theme.ts` (new), `app/layout.tsx`, `components/ThemeToggle.tsx` (new).
**Do:** add CSS variables for both themes keyed on `:root[data-theme="light"]` and `[data-theme="dark"]`. Replace every existing hard-coded color in `globals.css` with a var. Theme toggle in the header, stored in `localStorage` + `prefers-color-scheme`.
**Done when:** flipping the toggle recolors the whole app with no missed pockets of the old palette.
**Note:** every C-series badge and the QA pill should also read against both themes.

### E2 — Home: Spotify-style rails — claimed by opencode — PR #107
**Files:** `app/page.tsx`, `components/ShowRail.tsx` (new), `app/api/browse/route.ts`.
**Do:** replace the plain list with horizontal scrolling rails: "Your shows" → "NEON Official" (shows with `is_official = true`, badge visible) → "Fresh episodes" → "Browse everything". Each card is cover-art + title + one-line meta, Didone/Bodoni for the title. The circle-N orbit gif sits beside official titles.
**Done when:** `/` looks like the Spotify home on mobile and desktop, scrolls smoothly, and the rails fetch in one API call.

### E3 — Show page: Amazon-detail layout — claimed by opencode — PR #108
**Files:** `app/shows/[id]/page.tsx`, `components/ShowHero.tsx` (new), `components/EpisodesPanel.tsx`.
**Do:** 2-column on desktop (artwork + sticky actions on the left, hero text + episodes on the right), 1-column on mobile. Big Didone/Bodoni title, antique-gold hairline under it, cream-on-navy or navy-on-cream per theme. Primary buttons slate `#3D5A7E`, secondary cream outline.
**Done when:** the show page feels like a product page, actions stay reachable on scroll, and all colors come from the tokens from E1.

### E4 — Native player: brand pass — claimed by opencode — PR #109
**Files:** `mobile/app/(tabs)/_layout.tsx`, `mobile/app/show/[id].tsx`, `mobile/components/Player.tsx`.
**Do:** mirror the two themes in the mobile app (theme defaults to system). Player card: cream card on navy, large Didone title, gold hairlines, circle-N orbit gif for official shows at 18% of card width bottom-right of the artwork (matches BRAND.md's cover-art stamp spec).
**Done when:** the mobile show page and player match the web brand pass above.

### E5 — Cover-art stamp spec compliance
**Files:** `lib/cover.ts`, `scripts/stamp-covers.ts` (new).
**Do:** today's covers that already carry a circle-N (5W, Rarely Make History) are fine. New covers must stamp `neon-logo-circle.png` at **18% of image width, 4% margin, bottom-right, JPEG q90**. Before stamping, check if the bottom-right corner already has one and skip (BRAND.md rule). Script `stamp-covers` dry-runs over all `is_official = true` shows and reports which need a re-stamp.
**Done when:** the script runs green on every current official show and the stamping path on new covers matches the 18% / 4% / q90 numbers exactly.

### E6 — Login + wizard: brand pass — claimed by Claude Code (neon-tasks-phase-3) — PR #105 (stacked on E1 #104)
**Files:** `app/login/page.tsx`, `app/shows/new/*`, `components/WizardChrome.tsx` (new).
**Do:** cream canvas, navy headings, Didone/Bodoni on the wizard question, slate primary button, antique-gold hairline progress bar. The wizard already has the right UX shape — this is color + type only.
**Done when:** every wizard page and the login page uses E1's tokens and the Didone title. No old `--accent` cyan left.

### E7 — Branding shelf asset drop — claimed by opencode — PR #110
**Files:** `public/brand/` (new), `mobile/assets/brand/` (new).
**Do:** pull these from `~/NeedlesslyEngineeredOnlineNetwork/Art Department/` and commit under the new `public/brand/` + `mobile/assets/brand/` paths: `neon-logo-orbit-360-clean.gif` (badge, cream backdrop, 6.8MB — jimmy's canonical pick), `neon-logo-orbit-transparent.webm` (motion fallback, 820KB), `n-removebg-preview.png` (circle-N mark), `NEONspelledout.png` (horizontal wordmark), `ALneonicon.jpg` (favicon source). Update `components/OfficialBadge.tsx` and `mobile/components/OfficialBadge.tsx` to reference `/brand/neon-logo-orbit-360-clean.gif` (with the `.webm` as a motion fallback).
**Done when:** the orbit gif is served from the branded path and the old `public/neon-official.gif` is removed.
**Confirmed filenames** (jimmy, Nov 26): all live in `~/NeedlesslyEngineeredOnlineNetwork/Art Department/`.

## F. Fact-check (Mixture of Agents) — PRIORITY

After each episode's script is written and QA'd, run it through a **Mixture of Agents** fact-check: 3 free OpenRouter models independently compare the script against its source material (briefing docs + research), then an aggregator keeps only claims flagged by 2+ models. Costs $0 on the free models; falls back to gpt-4o-mini (~$0.01) if fewer than 2 free models answer.

Reference implementation already committed: `lib/fact-check.ts` and `db/migrations/016_fact_check.sql`.

### F1 — Migration: `runs.fact_check` column
**Files:** `db/migrations/016_fact_check.sql` (already written).
**Do:** apply `alter table runs add column if not exists fact_check jsonb;` to prod.
**Done when:** `\d runs` shows the `fact_check` column.
**Needs jimmy:** prod migration approval.

### F2 — Wire fact-check into `generateEpisode`
**Files:** `lib/generate.ts`, `lib/types.ts`.
**Do:**
1. `import { runFactCheck, FactCheck } from "@/lib/fact-check";` in `lib/generate.ts`.
2. After the `runScriptQa(...)` call (~line 171), add:
   ```ts
   let factCheck: FactCheck | null = null;
   try {
     factCheck = await runFactCheck({
       script: result.script,
       briefingSnapshot,
       config: { openRouterApiKey: config.openRouterApiKey ?? null },
     });
   } catch (err) { sanitizeError(err, "fact-check"); }
   ```
3. Every code path that writes `script_qa` to the `runs` INSERT/UPDATE must also write `fact_check` as `factCheck ? JSON.stringify(factCheck) : null`.
4. In `lib/types.ts`, add `fact_check: FactCheck | null;` to the `Run` interface (next to `script_qa`), and add `import type { FactCheck } from "@/lib/fact-check";`.
**Done when:** a generated episode has `fact_check` populated in the DB (can be `{"notes":[],"model":null,...}` when briefing is empty — that's correct).

### F3 — Show fact-check notes in the UI
**Files:** `app/shows/[id]/page.tsx`, `components/EpisodesPanel.tsx`.
**Do:**
1. In `app/shows/[id]/page.tsx` (~line 52), add `fact_check` to the columns selected from `runs`.
2. In `components/EpisodesPanel.tsx`:
   - Add a `FACT_CHECK_LABELS` record: `{ wrong: "Contradicts source", unsupported: "Not in sources", outdated: "Outdated", "missing-context": "Missing context" }`.
   - Add a `factCheckForEpisode()` helper (same pattern as `qaForEpisode`).
   - Add a `FactCheckNotes` component (same expandable details/summary pattern as `QaNotes`). Show kind label, message, excerpt (if any), and agreed count (e.g. "2/3 models agreed"). Use amber/warning colors to distinguish from QA's blue.
   - Render it next to the existing QA notes in the episode card, only for show owners.
**Done when:** a generated episode with fact-check notes shows them on the show page; episodes with no notes show nothing extra.

### F4 — Tests for `lib/fact-check.ts`
**Files:** `lib/__tests__/fact-check.test.ts` (new).
**Do:** test these units:
- `buildFactCheckPrompt()` — truncates long scripts/briefings, returns system + user strings.
- `parseFactCheckNotes()` — handles valid JSON, fenced JSON, garbage, empty, too many notes, invalid kinds, deduplication.
- `aggregateNotes()` — 3-model quorum (2 agree = kept, 1 alone = dropped), `agreed` count, dedup via `noteKey`, max notes cap.
- `runFactCheck()` — mock `fetchImpl`: all 3 succeed -> aggregated; 2 succeed -> aggregated; 1 succeeds -> paid fallback called; 0 succeed -> paid fallback; no API key -> empty result; no briefing -> empty result.
**Done when:** all tests pass. Follow the pattern in `lib/__tests__/script-check.test.ts` for structure.

### F5 — "Fact-check with..." buttons (agent-driven MoA)
**Files:** `components/EpisodesPanel.tsx`, `app/api/episodes/[id]/fact-check/route.ts` (new), `lib/fact-check.ts` (add merge helper), `docs/fact-check-agents.md` (new).
**Do:**
1. On each episode card (owner-only), add a row of buttons: **"Fact-check with Claude"**, **"Fact-check with Codex"**, **"Fact-check with Muse"**. Each copies a paste-in prompt to the clipboard (same UX as the Live agent join kit in `docs/live-agents.md`).
2. The prompt includes: the episode script, a snippet of the briefing, and instructions to return JSON `{ notes: [{ kind, message, excerpt }] }` matching the `FactCheckNote` shape.
3. New API route `POST /api/episodes/[id]/fact-check`: accepts `{ notes: FactCheckNote[], model: string }` from an agent token (member auth, same as Live join). Validates notes shape, appends them to the episode's run `fact_check.agent_notes` (new sub-key alongside the automatic `notes`).
4. Update `aggregateNotes` or add a new `mergeAgentNotes()` in `lib/fact-check.ts` that merges automatic + agent notes. Agent notes each count as one "vote" alongside the free-model votes, so a claim flagged by 1 free model + 1 agent = 2 = kept.
5. Write `docs/fact-check-agents.md` (same style as `docs/live-agents.md`) explaining how to run a fact-check agent.
**Done when:** owner clicks "Fact-check with Claude", pastes the prompt into their Claude subscription, the agent POSTs findings back, and the episode's fact-check notes update to include the agent's flags merged with the automatic ones.

### F6 — Muse fact-check flow
**Files:** `app/api/episodes/[id]/fact-check/route.ts` (extend from F5), `components/EpisodesPanel.tsx`.
**Do:**
1. "Fact-check with Muse" button exports the script as a `.md` file (download) instead of copying a prompt, since Muse is file-in/file-out.
2. Add an upload endpoint or extend F5's POST to accept a Muse result file (markdown with the same JSON notes block).
3. Parse the uploaded result into `FactCheckNote[]` and merge the same way as F5.
**Done when:** owner downloads the script .md, feeds it to Muse, uploads the result, and the notes merge into the episode's fact-check.

## How to hand each one off

Paste a single task block into a fresh thread verbatim. Add one line at the top: *"Repo is `user01-2-GitProject/NEON-podcasts`, develop on your own branch, open a draft PR against main."*

For a task marked **Needs you / Needs iggy / Needs me:** stop at the migration or external-account step and ping the right person. Everything else: draft PR on green, Claude merges.
