/* The CSP hash must match the inline theme script — a silent break.
   vercel.json pins script-src to one SHA-256 hash, but nothing pins
   that hash to the script bytes: edit the theme script without
   updating vercel.json and the CSP blocks it on every page.
   Run with `npm test`. */

/// <reference types="node" />
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const SITE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
function pagePaths(): string[] {
  const pages = ['index.html', 'about/index.html', 'archive/index.html', 'dashboard/index.html', 'upload/index.html']
  const shows = readdirSync(join(SITE_ROOT, 'shows'), { withFileTypes: true }).filter((e) => e.isDirectory())
  return [...pages, ...shows.map((e) => `shows/${e.name}/index.html`)]
}

/* The inline <script> body — the exact bytes the browser hashes. */
function themeScript(html: string): string | null {
  return html.match(/<script>([\s\S]*?\/\* NEON theme[\s\S]*?)<\/script>/)?.[1] ?? null
}

function cspScriptSrc(): string {
  const vercel = JSON.parse(readFileSync(join(SITE_ROOT, 'vercel.json'), 'utf8')) as {
    headers: { headers: { key: string; value: string }[] }[]
  }
  const csp = vercel.headers.flatMap((e) => e.headers).find((h) => h.key === 'Content-Security-Policy')
  if (!csp) throw new Error('vercel.json has no Content-Security-Policy header')
  return csp.value
}

describe('CSP theme-script hash', () => {
  it('matches the inline theme script on every page', () => {
    const csp = cspScriptSrc()
    const hash = csp.match(/script-src[^;]*'sha256-([^']+)'/)?.[1]
    assert.ok(hash, 'CSP script-src has no sha256 hash for the theme script')
    assert.ok(!csp.includes("'unsafe-inline'"), 'CSP script-src re-admits unsafe-inline')
    for (const rel of pagePaths()) {
      const script = themeScript(readFileSync(join(SITE_ROOT, rel), 'utf8'))
      assert.ok(script, `${rel}: no inline theme script`)
      const actual = createHash('sha256').update(script).digest('base64')
      assert.equal(actual, hash, `${rel}: CSP hash is stale — update vercel.json in the same PR as the theme script`)
    }
  })
})
