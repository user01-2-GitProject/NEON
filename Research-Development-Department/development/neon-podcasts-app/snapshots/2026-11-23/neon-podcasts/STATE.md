# STATE — neon-podcasts (web app) snapshot

- Snapshot date: 11-23-26
- Source: /home/jimmy/Projects/neon-podcasts (Rig, working tree copied as-is, incl. uncommitted changes)
- Git branch: feat/scheduler
- Last commit: 310edea33c5797da11e2f4a25498b6870e843daa | fix: use Hobby-compatible scheduler cron | 2026-11-21 08:59:28 -0500

## git status --porcelain (at snapshot time)
```
 M lib/claude.ts
?? package-lock.json
```

## Exclusions applied
node_modules, .git, .next, dist, build, .expo, out, .turbo, .cache, .env, .env.* (all variants, incl. .env.local and .env.example), *.pem, *.key, tsconfig.tsbuildinfo (regenerable build-info cache)

Secrets (.env*, *.pem, *.key) were excluded without exception — the vault syncs to Bat + VPS + Drive.
