/* The README palette table is a mirror, not a source (journal
   2026-11-16): it restated `--bg #f7f3ea` / `--gold #c9a227` long after
   PR #29 aligned the live site to the logo canon. This test makes the
   table's "change the values there, not here" true: every hex/rgba in
   the table must equal the same-named light-theme token in the `:root`
   block of src/index.css, and `npm test` fails the moment one drifts.
   The dark-theme block is not pinned — it re-maps the same tokens.
   Run with `npm test` — Node's built-in runner, no new dependencies. */

/// <reference types="node" />
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SITE_ROOT } from './site-root.ts'

/* Collapse whitespace so `rgba(168, 137, 94, 0.10)` in the README matches the same value written with different spacing in CSS. */
function normalise(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

/* Light-theme tokens: the `:root` block of index.css, cut before the
   `[data-theme='dark']` block re-maps them. */
function lightTokens(): Map<string, string> {
  const css = readFileSync(join(SITE_ROOT, 'src', 'index.css'), 'utf8')
  const root = css.slice(css.indexOf(':root {'), css.indexOf("[data-theme='dark']"))
  assert.ok(root.includes('--bg:'), 'no :root block found in src/index.css')
  const tokens = new Map<string, string>()
  for (const [, name, value] of root.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
    tokens.set(name, normalise(value))
  }
  return tokens
}

describe('README palette table mirrors src/index.css', () => {
  it('every token in the table equals its :root value', () => {
    const readme = readFileSync(join(SITE_ROOT, 'README.md'), 'utf8')
    const rows = [...readme.matchAll(/\|\s*`(--[\w-]+)`\s*\|\s*`([^`]+)`\s*\|/g)]
    assert.ok(rows.length > 0, 'no palette rows found in README.md')
    const tokens = lightTokens()
    for (const [, name, value] of rows) {
      assert.ok(tokens.has(name), `README lists ${name} but src/index.css :root has no such token`)
      assert.equal(normalise(value), tokens.get(name),
        `README ${name} is ${value} but src/index.css says ${tokens.get(name)} — change the value in index.css, then update the table`)
    }
  })
})
