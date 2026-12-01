# NEON — single-serving tasks through LAUNCH

2026-11-27 · @jimmy

Pick one, paste the whole task block into a new thread (Claude Code, omp, opencode, hermes), and let it run. Everything here is **scoped to one PR**, with files named and a done test. Nothing below needs Claude to drive — Claude is the plan-keeper, not the builder.

Section A unblocks TestFlight/Play. B is the "airport setup wizard" bar you + Matt set. E is the brand redesign. F is fact-check council. Q is Qwen fine-tune. Phase 9+ covers subscriptions, infra, and app store submission — see `docs/LAUNCH-PLAN.md` for the full phased plan with dependencies and critical path.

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

**Open, pickable — PRIORITY: Fact-check (F series first)**

- **F1 Migration: `runs.fact_check` column — needs jimmy's OK**
- **F2 Wire fact-check into `generateEpisode`**
- **F3 Show fact-check notes + verdict + grade in UI**
- **F4 Tests for `lib/fact-check.ts`**
- **F5 `POST /api/episodes/:id/fact-check` council endpoint**
- **F5b `mergeAgentNotes()` — unanimous rule, verdict field**
- **F5c `GET /api/council/pending` — episodes needing council check**
- **F7 Council leader script (Claude on the Rig)**
- **F8 `docs/fact-check-agents.md`**
- **F10 Script grading and tagging**
- **Q1 Download + prepare training data (FEVER, LIAR)**
- **Q2 Generate synthetic podcast claims**
- **Q3 Fine-tune env + train.py**
- **Q4 Run training + evaluate**
- **Q5 Integrate Qwen into council**
- **F9 "Fact-check with…" manual fallback buttons (lower priority)**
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

### B5 — "Preview first episode" on the wizard
**Files:** `app/shows/new/preview/page.tsx` (new), `lib/wizard-steps.ts`.
**Do:** on the wizard's last step, before saving, render a 60-second TTS clip from the chosen voice reading the first paragraph the writer would write. Uses a canned script template per format so cost is pennies.
**Done when:** wizard's review step plays a real preview in the chosen voice.

## E. UI redesign — Spotify / Amazon style on the NEON brand

**Reference:** `~/NeedlesslyEngineeredOnlineNetwork/Research-Development-Department/BRAND.md`. Palette comes straight from the logo. Never redraw the mark — use the files on iggy's branding shelf. Two themes:

- **Light:** cream canvas `#F9F2E2`, navy headings `#183341`, slate accent `#3D5A7E`, antique-gold hairlines `#A8895E` (never body text), gold-ink text on cream `#7A5C2E`.
- **Dark:** navy canvas `#183341`, cream text `#F9F2E2`, soft-gold accent `#D9C79A`, gold-ink text on cream when it falls on a cream card.

Display type: Didone / Bodoni. Specimen: `neon-font-specimen-2026-10-28.png`. Body text: current UI's sans is fine for now.

### E1 — Design tokens + theme switch
**Files:** `app/globals.css`, `lib/theme.ts` (new), `app/layout.tsx`, `components/ThemeToggle.tsx` (new).
**Do:** add CSS variables for both themes keyed on `:root[data-theme="light"]` and `[data-theme="dark"]`. Replace every existing hard-coded color in `globals.css` with a var. Theme toggle in the header, stored in `localStorage` + `prefers-color-scheme`.
**Done when:** flipping the toggle recolors the whole app with no missed pockets of the old palette.
**Note:** every C-series badge and the QA pill should also read against both themes.

### E2 — Home: Spotify-style rails
**Files:** `app/page.tsx`, `components/ShowRail.tsx` (new), `app/api/browse/route.ts`.
**Do:** replace the plain list with horizontal scrolling rails: "Your shows" → "NEON Official" (shows with `is_official = true`, badge visible) → "Fresh episodes" → "Browse everything". Each card is cover-art + title + one-line meta, Didone/Bodoni for the title. The circle-N orbit gif sits beside official titles.
**Done when:** `/` looks like the Spotify home on mobile and desktop, scrolls smoothly, and the rails fetch in one API call.

### E3 — Show page: Amazon-detail layout
**Files:** `app/shows/[id]/page.tsx`, `components/ShowHero.tsx` (new), `components/EpisodesPanel.tsx`.
**Do:** 2-column on desktop (artwork + sticky actions on the left, hero text + episodes on the right), 1-column on mobile. Big Didone/Bodoni title, antique-gold hairline under it, cream-on-navy or navy-on-cream per theme. Primary buttons slate `#3D5A7E`, secondary cream outline.
**Done when:** the show page feels like a product page, actions stay reachable on scroll, and all colors come from the tokens from E1.

### E4 — Native player: brand pass
**Files:** `mobile/app/(tabs)/_layout.tsx`, `mobile/app/show/[id].tsx`, `mobile/components/Player.tsx`.
**Do:** mirror the two themes in the mobile app (theme defaults to system). Player card: cream card on navy, large Didone title, gold hairlines, circle-N orbit gif for official shows at 18% of card width bottom-right of the artwork (matches BRAND.md's cover-art stamp spec).
**Done when:** the mobile show page and player match the web brand pass above.

### E5 — Cover-art stamp spec compliance
**Files:** `lib/cover.ts`, `scripts/stamp-covers.ts` (new).
**Do:** today's covers that already carry a circle-N (5W, Rarely Make History) are fine. New covers must stamp `neon-logo-circle.png` at **18% of image width, 4% margin, bottom-right, JPEG q90**. Before stamping, check if the bottom-right corner already has one and skip (BRAND.md rule). Script `stamp-covers` dry-runs over all `is_official = true` shows and reports which need a re-stamp.
**Done when:** the script runs green on every current official show and the stamping path on new covers matches the 18% / 4% / q90 numbers exactly.

### E6 — Login + wizard: brand pass
**Files:** `app/login/page.tsx`, `app/shows/new/*`, `components/WizardChrome.tsx` (new).
**Do:** cream canvas, navy headings, Didone/Bodoni on the wizard question, slate primary button, antique-gold hairline progress bar. The wizard already has the right UX shape — this is color + type only.
**Done when:** every wizard page and the login page uses E1's tokens and the Didone title. No old `--accent` cyan left.

### E7 — Branding shelf asset drop
**Files:** `public/brand/` (new), `mobile/assets/brand/` (new).
**Do:** pull `neon-logo-circle.png`, `dh-lockup-horizontal.png`, favicon glyph set, `neon-logo-orbit.gif`, `neon-logo-spin.webm` from iggy's branding shelf and commit under those paths. Update `components/OfficialBadge.tsx` and `mobile/components/OfficialBadge.tsx` to reference `public/brand/neon-logo-orbit.gif`.
**Done when:** the orbit gif is served from the branded path and the old `public/neon-official.gif` is removed.
**Needs iggy:** worker posts the exact filenames it needs; iggy drops them in `/branding-shelf/` on the Rig for them to pick up.

## F. Fact-check council (Mixture of Agents)

Two layers: (1) **automatic** — 3 free OpenRouter models check every episode's script at $0, built into `generateEpisode`; (2) **council** — Claude on the Rig leads a panel of subagent-capable checkers (Codex, Muse), fans out checks automatically, and POSTs results back via agent token. Both layers merge into one quorum (2+ votes = kept).

**Council design:** Claude (Claude Code, company subscription) is the **leader**. Only agents that can spawn subagents qualify as council members — Claude Code, Codex, Hermes profiles. Each council member can itself fan out claim-level sub-checks, so a single member might internally verify a claim before voting. Muse is file-based (no subagents) but still participates as a voter. The free OpenRouter API models run inside `generateEpisode` as layer 1; the council is layer 2 on top. Full plan: `fact-check-council-plan.md` in project files.

Reference implementation: `lib/fact-check.ts` and `db/migrations/016_fact_check.sql` (PR #112, draft).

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
- `runFactCheck()` — mock `fetchImpl`: all 3 succeed → aggregated; 2 succeed → aggregated; 1 succeeds → paid fallback called; 0 succeed → paid fallback; no API key → empty result; no briefing → empty result.
**Done when:** all tests pass. Follow the pattern in `lib/__tests__/script-check.test.ts` for structure.

### F5 — Council endpoint: `POST /api/episodes/:id/fact-check`
**Files:** `app/api/episodes/[id]/fact-check/route.ts` (new).
**Do:**
1. Auth: bearer agent token (`npt_...`), must be a member of the episode's show.
2. Body: `{ notes: FactCheckNote[], model: string }`.
3. Validate notes shape (kind must be in `FACT_CHECK_KINDS`, message required, max 8 notes).
4. Read the episode's run, get existing `fact_check`.
5. Call `mergeAgentNotes()` (F5b) to merge agent notes with existing free-model notes.
6. Write merged result back to `runs.fact_check`.
7. Return `{ ok: true, merged: FactCheck }`.
**Done when:** a POST with valid agent token and notes updates the run's fact_check with merged results.

### F5b — `mergeAgentNotes()` + unanimous rule
**Files:** `lib/fact-check.ts`.
**Do:**
1. New export: `mergeAgentNotes(existing: FactCheck, agentNotes: FactCheckNote[], agentModel: string): FactCheck`.
2. Uses `noteKey()` for dedup: if an agent note matches an existing note, increment its `agreed` count.
3. New agent-only notes (no free-model match) are added to `agent_notes[]` sub-key.
4. **Unanimous rule:** all 3 council members must agree a script is accurate → `verdict: "pass"`. Any flag that the Lead (Claude) can't dismiss → `verdict: "fail"`. If the Lead dismisses a flag but the original flagger still disagrees, the script fails.
5. Returns updated `FactCheck` with `agent_notes`, `verdict` ("pass" | "fail"), and `added_sources`.
**Done when:** unit tests confirm merging works correctly with the unanimous verdict logic.

### F5c — Episodes needing council check
**Files:** `app/api/council/pending/route.ts` (new).
**Do:**
1. `GET /api/council/pending` — returns episodes whose run has a script and `fact_check` exists but `fact_check->'agent_notes'` is null or has fewer than 2 entries.
2. Auth: agent token, member scope.
3. Returns `[{ episode_id, run_id, script, briefing_snapshot }]` — everything the council leader needs.
**Done when:** the endpoint returns the right episodes, and returns nothing for episodes already council-checked.

### F7 — Council leader script (Claude runs this on the Rig)
**Files:** `scripts/fact-check-council.mjs` (new).
**Do:** Node 20+ script, dependency-free (same style as `scripts/live-agent-example.mjs`).
1. Env vars: `NEON_BASE_URL`, `NEON_TOKEN`, `CODEX_CMD` (default `codex`), `MUSE_INPUT_DIR`, `MUSE_OUTPUT_DIR`, `POLL_INTERVAL_MS` (default 120000).
2. Poll loop: `GET /api/council/pending` → for each episode, fan out to council members in parallel → parse responses → grade script → `POST /api/episodes/:id/fact-check`.
3. **Locked source list:** every council member receives the same sources — the show's briefing docs, the briefing snapshot from the run, and a vetted trusted-sources list. Members may add sources but additions are recorded in `added_sources[]` and reviewed by the Lead before they influence the verdict.
4. **Personas:** Codex = "The Quickdraw" (speed + accuracy, flags concrete errors fast). Muse = "The Scholar" (strict skeptic, checks dates/names/numbers/context, flags misleading claims). Claude = "The Lead" (synthesis, final call). Persona prompt prefixes are in `fact-check-council-plan.md`.
5. **Unanimous rule:** all 3 must agree a script is accurate → pass. Any flag the Lead can't dismiss → fail. Failed scripts stay as drafts with per-persona notes shown to the owner.
6. Codex fan-out: write prompt (with Quickdraw prefix + locked sources) to temp file, run `$CODEX_CMD --prompt "$(cat /tmp/fc-<id>.md)" --output-json`, parse JSON.
7. Muse fan-out: write `fact-check-<id>.md` (with Scholar prefix + locked sources) to `MUSE_INPUT_DIR`, `fs.watch` for `fact-check-<id>-result.md` in `MUSE_OUTPUT_DIR` (5 min timeout), parse markdown for JSON notes block.
8. After verdict, grade the script (A-F) and tag it (see F10).
9. Graceful shutdown on SIGINT.
**Done when:** running the script on the Rig polls for pending episodes, fans out with locked sources + persona prefixes, applies unanimous verdict + grading, and posts merged results back. **Claude is the leader** running this script.

### F8 — Council docs
**Files:** `docs/fact-check-agents.md` (new).
**Do:** document the council architecture (leader + subagent-capable members), how to run the leader script, the prompt template sent to checkers, the expected JSON response shape, and the POST endpoint contract. Same style as `docs/live-agents.md`.
**Done when:** a new agent can read the doc and understand how to participate as a checker.

### F10 — Script grading and tagging
**Files:** `lib/fact-check.ts`, `components/EpisodesPanel.tsx` (F3 component).
**Do:**
1. After council verdict, auto-grade the script. Stored in `runs.fact_check.grade` (inside the existing JSONB — no extra migration).
2. Schema: `{ score: "A"|"B"|"C"|"D"|"F", tags: string[], error_types: string[], caught_by: { quickdraw: N, scholar: N, free_models: N }, notes: string }`.
3. Auto scoring: pass with 0 flags = A, pass after false-positive dismissal = B, fail with 1-2 minor = C, fail with major = D, fail with multiple major = F.
4. Tags: topic, format, error types, which persona caught what.
5. Owner can override grade + add notes in the UI (F3 component).
6. Data feeds Q-series training tasks.
**Done when:** every council-checked script gets a grade + tags stored in the JSONB, and the UI shows them.

### Q1 — Download + prepare training data
**Files:** `fact-check-training/data/`.
**Do:**
1. Download FEVER dataset (train + dev splits) from https://fever.ai/resources.html.
2. Download LIAR dataset from https://github.com/thiagorainmaker77/liar_dataset.
3. Reformat both into JSONL: `{"instruction": "Verify this claim: <claim>", "context": "<evidence>", "output": "{\"verdict\": \"supported|refuted|unverifiable\", \"confidence\": 0.0-1.0, \"reasoning\": \"...\"}"}`.
4. Save to `fact-check-training/data/`.
**Done when:** JSONL files ready, counts match expected (~185K FEVER + ~12.8K LIAR).

### Q2 — Generate synthetic podcast claims
**Files:** `fact-check-training/data/synthetic/`.
**Do:**
1. Generate 2-5K podcast-style claims covering news, science, history, pop culture, sports, tech.
2. Mix: 40% true, 30% false, 20% misleading/partial, 10% unverifiable.
3. Include casual language, hedging, exaggeration typical of podcast scripts.
4. Same JSONL schema as Q1.
**Done when:** 2-5K synthetic claims saved, distribution matches the mix.

### Q3 — Fine-tuning environment + train.py
**Files:** `fact-check-training/train.py`, `eval.py`, `export.py`.
**Do:**
1. Create `fact-check-training/` directory.
2. Install: `pip install unsloth transformers datasets peft bitsandbytes`.
3. `train.py`: Load Qwen3.5-9B with 4-bit quant, QLoRA (r=16, alpha=32, all linear layers), train on FEVER+LIAR then synthetic data, save adapter.
4. `eval.py`: Test on FEVER dev set.
5. `export.py`: Merge adapter + convert to GGUF for Ollama.
**Done when:** scripts run without errors on a test subset.

### Q4 — Run training + evaluate
**Do:**
1. If Rig has 16GB+ GPU: run locally. Otherwise rent A100 (~$1-2/hr, ~3 hours).
2. Run `train.py`, then `eval.py`. Target >85% on FEVER dev.
3. If below target: adjust hyperparams (try r=32, more epochs, more synthetic data).
4. Export to GGUF, load in Ollama, test with sample podcast claims.
**Done when:** model exported to GGUF, loaded in Ollama, >85% on FEVER dev. Costs ~$2-5 if cloud GPU.

### Q5 — Integrate Qwen into council as voter
**Files:** `scripts/fact-check-council.mjs`.
**Do:**
1. Add the Ollama endpoint to the council's model list.
2. Update council voting logic to include the fine-tuned model as a fourth voter.
3. Test with 10 real podcast script paragraphs.
4. Monitor disagreement rate with Claude over first 50 episodes.
**Done when:** Qwen votes alongside the other 3, and disagreement tracking is logged.

### F9 — Manual fallback buttons (lower priority)
**Files:** `components/EpisodesPanel.tsx`.
**Do:** on each episode card (owner-only), add "Fact-check with…" buttons that copy a paste-in prompt to clipboard (same as the council sends). For when the council isn't running.
**Done when:** clicking a button copies the right prompt; pasting it into a subscription and POSTing the result back works via the F5 endpoint.

---

## Phase 9 — Subscriptions & billing

> **BLOCKED on jimmy + Matt decisions (D1–D3).** Do not build until pricing model, free tier, and show cap are decided.

### D1–D3 — Decisions needed (jimmy + Matt)

- **D1 Pricing model:** per-show subscription that pays for continued episode creation (~7/week), includes ~3 content changes + maybe 1 free custom voice. Extra shows discounted. Stop paying = show stops. NOT DECIDED.
- **D2 Free tier:** 1 show + ~3 tweaks. Subscription unlocks listening to everyone's shows. Promo credits. NOT DECIDED.
- **D3 Show cap per account:** Leaning 3–4. NOT DECIDED.

### 9B1 — Subscription data model
**Files:** `db/migrations/0XX_subscriptions.sql`, `lib/types.ts`.
**Do:** `subscriptions` table (user_id, show_id, tier, status, started_at, expires_at, revenucat_id), tier enum based on D1–D3 decisions, usage tracking columns.
**Done when:** migration applies, types updated.
**Needs jimmy:** prod migration OK.

### 9B2 — RevenueCat SDK integration
**Files:** `mobile/`, `lib/billing.ts` (new), `app/api/webhooks/revenucat/route.ts` (new).
**Do:** RevenueCat SDK for iOS + Android + web. Paywall entitlement checks. Webhook handler for subscription events.
**Done when:** test purchase flow works in sandbox.
**Needs jimmy:** RevenueCat account, Apple/Google IAP config in respective consoles.

### 9B3 — Paywall UI
**Files:** `app/subscribe/page.tsx` (new), `mobile/app/subscribe.tsx` (new), `components/Paywall.tsx` (new).
**Do:** subscribe flow, tier selection, usage meter per tier.
**Done when:** user can select a tier and complete payment (sandbox).

### 9B4 — Enforce subscription limits
**Files:** `lib/generate.ts`, `lib/billing.ts`.
**Do:** generation gated by tier, show count capped per D3.
**Done when:** free user blocked after limit, paid user generates freely within tier.

---

## Phase 11 — Infrastructure & app store submission

### 11.1 — Flip audio default to R2/S3
**Files:** `lib/audio.ts`, migration script.
**Do:** change default storage from Postgres to R2/S3. Migrate existing audio rows.
**Done when:** all new audio goes to R2, old audio accessible via URL.

### 11.4 — Directory-ready RSS
**Files:** `app/api/feed/[token]/route.ts`.
**Do:** add itunes:category, itunes:explicit, itunes:owner, itunes:author, language, stable guid, enclosure length+type.
**Done when:** feed validates against Apple Podcasts and Spotify requirements.

### 11.10 — Load test
**Files:** `scripts/load-test.mjs` (new).
**Do:** simulate 50+ concurrent users generating episodes. Measure response times, error rates.
**Done when:** system handles load without degradation.

### 11.11 — CDN + caching
**Files:** Cloudflare config (or `next.config.js` cache headers).
**Do:** Cloudflare in front of audio/image assets. Cache headers on static assets.
**Done when:** audio streams from CDN, not directly from origin.

---

## Jimmy's to-do list (can't delegate)

1. **NOW:** Apple Developer enrollment ($99/yr) — slowest step
2. **NOW:** Google Play Console — start D-U-N-S if going org route (~1–2 weeks)
3. **NOW:** `eas init` in `mobile/`, paste projectId
4. **NOW:** iOS + Android Google OAuth client IDs in Cloud Console
5. **SOON:** Talk to Matt: pricing (D1), free tier (D2), show cap (D3)
6. **WHEN READY:** Approve migration 016 to prod (F1)
7. **WHEN BUILT:** RevenueCat + Stripe accounts
8. **WHEN BUILT:** Submit RSS to Apple/Spotify
9. **WHEN BUILT:** App store submissions
10. **LAUNCH:** Final smoke test + go live

---

## Full plan

See `docs/LAUNCH-PLAN.md` for the complete phased plan with critical path, dependency graph, and agent assignments.

---

## How to hand each one off

Paste a single task block into a fresh thread verbatim. Add one line at the top: *"Repo is `user01-2-GitProject/NEON-podcasts`, develop on your own branch, open a draft PR against main."*

For a task marked **Needs you / Needs iggy / Needs me:** stop at the migration or external-account step and ping the right person. Everything else: draft PR on green, Claude merges.
