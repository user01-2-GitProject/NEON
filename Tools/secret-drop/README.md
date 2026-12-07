# NEON Secret Drop

A private page for pasting API keys. Open it, paste, press Enter. The key goes
straight to where it's used:

- **GitHub Actions secrets** on `user01-2-GitProject/NEON` (sealed with the repo's public key, the same libsodium sealed box GitHub requires)
- **Worker secrets** on `neon-website` (the NEON site)
- **This vault's own tokens**, so you can rotate them from the same page

The page recognises common key formats (`sk-ant-…`, `sk-or-…`, `GOCSPX-…`, `github_pat_…`, Google client ids) and picks the right name for you. Anything else: pick from the list, or choose "Other name…" and type one.

## How it stays safe

- **Two locks.** Cloudflare Access sits in front (login once, then it remembers you for a month). The Worker also checks the Access token itself (issuer, audience, signature, and that the email is in `ALLOWED_EMAILS`), so a wrong Access setting can't open it. With no Access settings at all it refuses every request.
- **Write-only.** Values are never shown back, never logged (Workers logs are off), and never stored here. The page only lists the *names* that are already set.
- **No other way in.** No `workers.dev` URL and no preview URLs, only `vault.needlesslyengineeredonlinenetwork.com`.
- **Same-origin only.** Saves must be JSON with this page's own `Origin`, so another site can't post to it. Strict CSP, `no-store`, no framing.
- **Narrow tokens.** The GitHub token can only touch secrets on the NEON repo. The Cloudflare token can edit Workers on the NEON account (Cloudflare can't narrow it to one Worker), so it is the most powerful thing here: keep the Access policy to your email only.

Saving a website secret makes Cloudflare roll the site's current version with the new value, the same as `wrangler secret put`. No code is redeployed.

## One-time setup (about 10 minutes)

Do this from `Tools/secret-drop` on your computer, signed in to the **NEON** Cloudflare account (not James L).

### 1. Deploy the Worker

```sh
cd Tools/secret-drop
npm ci
npx wrangler login        # pick the NEON account
npx wrangler deploy
```

It's live at `https://vault.needlesslyengineeredonlinenetwork.com` but answers "Locked" to everyone until step 4.

### 2. Put Cloudflare Access in front (free)

1. Cloudflare dashboard → **Zero Trust**. First time only: choose a team name (for example `neon`, giving `neon.cloudflareaccess.com`) and the **Free** plan.
2. **Access → Applications → Add an application → Self-hosted.**
   - Name: `NEON Secret Drop`
   - Domain: `vault.needlesslyengineeredonlinenetwork.com`
   - Session duration: `1 month` (this is what makes it one click after the first time)
3. Add a policy: Action **Allow**, Include → **Emails** → your email. Nothing else.
4. Login method: **One-time PIN** is on by default (a code arrives by email). Add GitHub or Google under Settings → Authentication if you'd rather click a button.
5. Save, then open the application again and copy its **Application Audience (AUD) Tag**.

### 3. Make the vault's two tokens

- **GitHub:** github.com → Settings → Developer settings → **Fine-grained tokens** → Generate.
  Resource owner `user01-2-GitProject`, Repository access **Only select repositories → NEON**, Repository permissions → **Secrets: Read and write**. Expiry: up to a year.
- **Cloudflare:** dash.cloudflare.com → My Profile → **API Tokens → Create Token → Custom token**.
  Permissions: **Account → Workers Scripts → Edit**. Account resources: **NEON** only.

### 4. Give them to the vault

```sh
npx wrangler secret put ACCESS_TEAM_DOMAIN   # e.g. neon.cloudflareaccess.com
npx wrangler secret put ACCESS_AUD           # the AUD tag from step 2
npx wrangler secret put GITHUB_TOKEN
npx wrangler secret put CF_API_TOKEN
```

Open `https://vault.needlesslyengineeredonlinenetwork.com`, log in once, bookmark it. Done.

## Everyday use

Open the bookmark → paste → Enter. A green line says where it went. A name marked "(set, will replace)" already exists and will be overwritten.

When a vault token expires, make a new one and paste it in: it's recognised (`github_pat_…`) or pick `CF_API_TOKEN → This vault`.

## Adding a secret to the list

Add one line to `src/catalog.ts` and `npm run deploy`. To change who can get in, edit `ALLOWED_EMAILS` in `wrangler.jsonc` **and** the Access policy.

## Development

```sh
npm test         # sealed box checked against libsodium, Access checks, saving, guessing
npm run typecheck
```
