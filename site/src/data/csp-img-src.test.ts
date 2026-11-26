/* The CSP's img-src must admit blob: URLs — the upload page's cover-art
   preview mints one per chosen file (App.tsx, URL.createObjectURL).
   'self' does not match blob: URLs, so without the token the CSP blocks
   the preview on every /upload/ visit: a broken image, no error, and
   the suite stays green — the same silent-break class as the 2026-11-24
   theme-hash gap. blob: is safe here: only page script can mint a blob:
   URL, and the policy already admits data: images. The guard ties the
   directive to the code that needs it — drop createObjectURL and the
   blob: requirement goes with it. Run with `npm test`. */

/// <reference types="node" />
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const SITE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

function cspImgSrc(): string {
  const vercel = JSON.parse(readFileSync(join(SITE_ROOT, 'vercel.json'), 'utf8')) as {
    headers: { headers: { key: string; value: string }[] }[]
  }
  const csp = vercel.headers.flatMap((e) => e.headers).find((h) => h.key === 'Content-Security-Policy')
  if (!csp) throw new Error('vercel.json has no Content-Security-Policy header')
  const imgSrc = csp.value.match(/img-src ([^;]*)/)?.[1]
  if (!imgSrc) throw new Error('CSP has no img-src directive')
  return imgSrc
}

describe('CSP img-src', () => {
  it('admits blob: while the upload preview mints blob: URLs', () => {
    const imgSrc = cspImgSrc()
    assert.ok(!imgSrc.includes('*'), 'img-src must not admit a wildcard host')
    const app = readFileSync(join(SITE_ROOT, 'src', 'App.tsx'), 'utf8')
    if (app.includes('URL.createObjectURL')) {
      assert.ok(
        imgSrc.split(/\s+/).includes('blob:'),
        'img-src must admit blob: — the upload preview mints blob: URLs (App.tsx)',
      )
    }
  })
})
