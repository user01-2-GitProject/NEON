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
