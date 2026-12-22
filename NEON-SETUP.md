# Where NEON lives (read this first)

Plain-language map of NEON's setup. Website and mobile app share all of it.
Updated 8 Dec 2026. If you change where something lives, update this file in the same PR.

## One rule
Everything NEON runs in **NEON's own Cloudflare account** (account id `e67e83b7bfef8bed7cfb691b9c9421fc`).
Nothing NEON runs on Vercel, Google Cloud, Neon, Supabase, or jimmy's other Cloudflare account ("James L").
pawating.com is jimmy's personal portfolio: it may show off or link to NEON, never serve it.

## The pieces
| What it does | Where it is | Name |
|---|---|---|
| The website and the app's back end (one shared API) | Cloudflare Worker, code in `Website/` | `neon-website` |
| Web address | needlesslyengineeredonlinenetwork.com and www | DNS in NEON account |
| Records: shows, episodes, accounts, sign-ins | Cloudflare D1 database | `neon` |
| Big files: audio, cover art, podcast feeds | Cloudflare R2 storage | `neon-audio` |
| Nightly copy of the records (4 AM UTC) | Cloudflare R2 storage | `neon-backups` |
| Site page cache | Cloudflare R2 storage | `neon-next-cache` |
| Background work (episode making) | Cloudflare Queues, two so two episodes are made at once | `neon-jobs`, `neon-jobs-2` |
| Audio editing and free voices | Cloudflare Container, code in `Website/containers/audio` | `AudioTools` |
| Email for the domain | Cloudflare Email Routing | NEON account |
| Google sign-in | Google OAuth client "NEON web (Cloudflare)" | sign-in only, no hosting |

Settings and bindings: `Website/wrangler.jsonc`. Secrets (API keys) live on the `neon-website` Worker, never in the repo.

## Mobile app
- Talks only to `https://www.needlesslyengineeredonlinenetwork.com` (`MobileApp/app.json` → `apiUrl`).
- Uses the same accounts, shows and episodes as the website. No separate database or back end.
- New features that need server work (for example cloned voices) go into `Website/` as API routes on the same Worker,
  store files in `neon-audio` and records in `neon`. Don't create a second Worker, bucket or database for the app.

## Feeds
- Served from your domain: `www.needlesslyengineeredonlinenetwork.com/<show>/feed.xml`, files in `neon-audio` under `feeds/`.
- `neon.pawating.com` only forwards (301) to the address above.

## Retired (don't use or revive)
Vercel project `neon-website` (paused), Google Cloud Run `neon-podcasts-app` and its GitHub jobs (off),
Neon database (locked), Supabase projects (empty), `neon-podcasts.vercel.app` (gone).

## Publishing a new episode
From `Website/`: `npm run publish:episode -- --show <show> --mp3 <file> --art <cover> --title "..." --description "..."`
(add `--dry-run` to preview). It uploads the audio and art to `neon-audio`, adds the episode to the top of
that show's feed, and keeps everything on your domain. The old `deploy_pages.py neon-feeds` step is retired.
