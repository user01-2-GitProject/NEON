# NEON Mobile App — Home/Browse Redesign Plan (Phase 8)

> **Author:** Claude (plan-keeper), 2026-11-28. For opencode/pop/agents building the native app.
> **Builds on:** `neon-native` (Expo, `master`) — today `src/app/index.tsx` (RSS-list home), `src/app/show.tsx`, `src/player/*` (mini-player), Stack nav. The app's own `src/lib/types.ts` already says v0 reads RSS and "later this will come from the token JSON API" — this plan makes that move.

## 1. Intent & vision
A mobile home that feels like **Spotify / Amazon Music**: awash with cover art (carousels + art-tile rows), a clear home for **live shows**, and room for **video players** later. Browse-and-listen, not a utility. iOS first. Brand: cream / navy / Didone (the E6 brand pass).

**Goals:** art-forward discovery of the real NEON catalog; live shows have an obvious front door; smooth listening with a persistent player; a video slot ready to light up.
**Non-goals (v1):** creating/editing shows on mobile (stays on web for now), video *generation* (Phase 10), offline downloads.
**Anti-goal:** the current "paste an RSS URL into a list" model as the primary experience.

## 2. The one real decision (made — correct me)
**Move the app from RSS to the NEON token JSON API, with sign-in.** "Awash with cover art" needs a real catalog, which RSS-you-pasted can't give. Endpoints already exist on the web app:
- `GET /api/browse` (+ `/api/browse/[token]`) — discovery catalog (official + community).
- `GET /api/following` — shows the user follows.
- `GET /api/shows`, `GET /api/shows/[id]` — show + episodes.
- `GET /api/me`, `/api/me/usage` — the signed-in user.
- Per-show `GET /feed/<rss_token>` stays — RSS becomes **import-only** (add an outside podcast), not the home.

Auth: Google sign-in via the mobile OAuth client IDs (Jimmy to-dos **6A2/6A3** in LAUNCH-PLAN). Until those exist, the app can run browse read-only against public endpoints and gate "your shows/library" behind sign-in.

## 3. Information architecture — bottom tab bar
Replace the Stack-only nav with a **bottom tab bar** (iOS-native feel):

```
[ Home ]  [ Browse ]  [ ● Live ]  [ Library ]
   └─ mini-player docked directly above the tab bar, expands to full player
```

- **Home** — merchandised, art-forward (below).
- **Browse** — search + categories/vibes, grid of cover art.
- **Live** — active rooms + schedule (ties to `live-voice-architecture.md`). Tab shows a live dot when something's on air.
- **Library** — your shows, followed shows, recently played, + "Add by RSS" (import).

## 4. Home screen spec (the centerpiece)
Vertical scroll of horizontally-scrolling rows, Spotify-style. Text wireframe:

```
╔══════════════════════════════════════╗
║  NEON                         (avatar)║   ← Didone wordmark, cream on navy
║ ┌──────────────────────────────────┐ ║
║ │   FEATURED  (full-bleed cover)   │ ║   ← hero carousel, swipeable
║ │   “5:01 Diamond Hands”   ▶       │ ║     (video hero slot later)
║ └──────────────────────────────────┘ ║
║  ● LIVE NOW                     see → ║   ← pinned ONLY when a session is live
║  [●live][●live][ upcoming ]           ║     pulsing cards → live room
║  Continue listening            see → ║
║  [art][art][art][art] …               ║   ← resume (progress.ts already tracks)
║  Your shows                    see → ║
║  [art][art][art] …                    ║
║  NEON Official                 see → ║
║  [art][art][art] …                    ║
║  Fresh episodes                see → ║
║  [art][art][art] …                    ║
║  Browse by vibe                see → ║
║  [News][Markets][True-crime] …        ║
╚══════════════════════════════════════╝
```

- **Hero carousel:** featured/official shows, full-bleed `itunes:image`/`image_url` cover, title in Didone over a navy scrim, ▶ to play latest.
- **LIVE strip:** rendered only when `GET /api/live/sessions` has a `status:'live'` session; pulsing "● LIVE" cards → live room. Collapses to "Upcoming live" or hides when nothing's on.
- **Art rows:** Continue listening (from `progress.ts`), Your shows (`/api/following`), NEON Official (`/api/browse` filtered official), Fresh episodes (newest across catalog), Browse by vibe (categories). Each tile = cover art + title; tap → show screen.

## 5. Player (mini → full → video)
- Keep the docked **mini-player** (`src/player/MiniPlayer.tsx`); it rides above the tab bar on every screen.
- Tapping it opens the **full player**: big cover art, scrubber, show/episode, speaker/transcript later.
- **Video slot:** when an episode has `video_url` (Phase 10), the full player swaps the cover for an `expo-video` surface. Design the full-player layout now with that slot reserved so video is a drop-in, not a rebuild.

## 6. Brand application
Cream (`#…`) backgrounds, navy (`#…`) surfaces/scrims, Didone display for the wordmark + row/section headers, system sans for body. Pull exact tokens from `BRAND.md` (see `neon-brand-sheet` memory). Cover art does the heavy lifting; chrome stays quiet.

## 7. Build milestones (task the agents)
| # | Milestone | Agent | Dep | Acceptance |
|---|-----------|-------|-----|-----------|
| M1 | **API data layer** — `src/lib/api.ts` client for `/api/browse`, `/api/following`, `/api/shows`, `/api/me`; map to the app's `Show`/episode types; keep `rss.ts` as import-only | opencode/codex | — | home rows populate from the live NEON catalog; RSS import still works |
| M1b | **Sign-in** — Google OAuth (mobile client IDs 6A2/6A3); `/api/me`; gate Library behind auth, Browse works signed-out | codex | 6A2/6A3 (Jimmy) | signed-in user sees their shows; signed-out sees browse |
| M2 | **Tab-bar nav + Home** — bottom tabs (Home/Browse/Live/Library), hero carousel, art-tile rows, mini-player docked above tabs | opencode/pop | M1 | home matches §4 wireframe at iPhone sizes, art-forward, 60fps scroll |
| M3 | **Browse + Library** — search, category grid; Library = your/followed/recent + Add-by-RSS | opencode | M1 | can discover and follow a show, find it in Library |
| M4 | **Live tab + LIVE strip** — active rooms + schedule; Home strip when live | opencode | M2, live 7.x | a live session shows on Home and in the Live tab, opens the room |
| M5 | **Full player + video slot** — expand mini→full; reserve `expo-video` slot behind `video_url` | opencode | M2 | full player plays audio; video slot ready (dark until Phase 10) |

## 8. Open questions (defaults set, non-blocking)
1. **Signed-out experience** — browse-only with a sign-in wall for Library (default), or require sign-in to open the app at all? Default: browse-only, friendlier.
2. **Create-on-mobile** — keep show *creation* web-only for v1 (default), or add a Create tab later? Default: web-only now; the wizard is heavy.
3. **Category taxonomy** — do "vibes/categories" exist in the data yet, or do we derive them from show metadata? If not present, M3 needs a small `category` field (migration) or client-side grouping.
