/* The inline theme script is the one piece of the "Adding a show"
   checklist (site/README.md, step 2) that no other test pins: every
   page carries its own copy in <head>, and the copies must stay
   identical and agree with src/App.tsx. A copy edited in one place
   fails silently — the page still builds and only a dark-mode visit
   shows the flash. Run with `npm test`. */

/// <reference types="node" />
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const SITE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

function pagePaths(): [string, string][] {
  const pages: [string, string][] = [['home', 'index.html']]
  /* Top-level pages are discovered, not listed — same gap as the CSP
     hash test: upload/ arrived 2026-11-24 and this list never looked
     at it, so a theme-script edit on that page would pass silently. */
  for (const entry of readdirSync(SITE_ROOT, { withFileTypes: true })) {
    if (entry.isDirectory() && existsSync(join(SITE_ROOT, entry.name, 'index.html'))) {
      pages.push([entry.name, `${entry.name}/index.html`])
    }
  }
  for (const entry of readdirSync(join(SITE_ROOT, 'shows'), { withFileTypes: true })) {
    if (entry.isDirectory()) pages.push([`shows/${entry.name}`, `shows/${entry.name}/index.html`])
  }
  return pages
}

/* The inline <script> block whose comment names the theme; compared whitespace-collapsed. */
function themeScript(html: string): string | null {
  const match = html.match(/<script>\s*\/\* NEON theme[\s\S]*?<\/script>/)
  return match ? match[0].replace(/\s+/g, ' ').trim() : null
}

describe('theme script', () => {
  it('is present, in <head>, and identical on every page', () => {
    const pages = pagePaths()
    assert.ok(pages.length > 0, 'no pages found')
    let first: string | null = null
    for (const [label, rel] of pages) {
      const html = readFileSync(join(SITE_ROOT, rel), 'utf8')
      const script = themeScript(html)
      assert.ok(script, `${label}: no inline theme script`)
      assert.ok(html.indexOf('/* NEON theme') < html.indexOf('</head>'), `${label}: theme script is not in <head>`)
      if (first === null) first = script
      assert.equal(script, first, `${label}: theme script differs from the other pages`)
    }
  })

  it('agrees with the theme code in App.tsx', () => {
    const app = readFileSync(join(SITE_ROOT, 'src', 'App.tsx'), 'utf8')
    const script = themeScript(readFileSync(join(SITE_ROOT, 'index.html'), 'utf8'))
    assert.ok(script, 'home page has no inline theme script')
    /* Read the values out of App.tsx instead of asserting fixed strings:
       a bare includes() check is vacuous — the 'neon-theme' comment at the
       top of App.tsx contains the key even when the constant changes. */
    const key = app.match(/const THEME_KEY = '([^']+)'/)?.[1]
    assert.ok(key, 'App.tsx has no THEME_KEY constant — update this test with the new theme code')
    assert.ok(script.includes(`'${key}'`), `theme script uses a different storage key than App.tsx (${key})`)
    const colors = app.match(/theme === 'dark' \? '(#[0-9a-f]{6})' : '(#[0-9a-f]{6})'/)
    assert.ok(colors, 'App.tsx has no dark/light theme-color pair — update this test with the new theme code')
    for (const color of colors.slice(1)) {
      assert.ok(script.includes(color), `theme script is missing ${color} — it disagrees with App.tsx`)
    }
  })
})
