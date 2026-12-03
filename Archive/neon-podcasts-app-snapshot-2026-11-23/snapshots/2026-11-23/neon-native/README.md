# NEON — native app (Expo)

iOS + Android listener app for NEON Podcasts (roadmap Phase 3, `neon-podcasts/docs/PLAN.md` §5).

**v0 reads each show's public RSS feed** (`GET /feed/<rss_token>`, neon-podcasts PR #6), so it needs no accounts or
token API yet. When the foundation work lands (accounts + token JSON API + audio on a CDN), swap `src/lib/rss.ts`
for an API client that returns the same `Show` / `Episode` types in `src/lib/types.ts`.

## What works
- Add a show by pasting its RSS link; list of shows (pull to refresh, long-press to remove), saved on device.
- Episode list per show (date, duration, notes).
- Player: play/pause, tap-to-seek bar, −15 / +30, speed 1–2×, background playback + lock-screen controls (expo-audio).
- Resume: picks up where you left off (3 s rewind); episodes show "Played" or time left.

## Run
```bash
npm install
npx expo start          # scan the QR with Expo Go for a quick look
npx expo run:android    # dev build (background audio and lock screen need a dev build, not Expo Go)
npm test                # RSS parser tests (node:test)
npm run typecheck
```

## Before a real release
- Bundle ID `com.needlesslyengineeredonlinenetwork.neon` in `app.json` is based on the official domain (needlesslyengineeredonlinenetwork.com). It is permanent once published to the stores.
- Feed audio must be reachable from the phone: the web app has to be on a public URL (not only on the Rig's localhost).
- Lint: `npm run lint` (eslint-config-expo). ESLint was installed with `--legacy-peer-deps` because of an existing react / react-dom 19.3 peer conflict.
