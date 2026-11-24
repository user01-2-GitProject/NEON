/* Behavior tests for the theme decision in ./theme.
   The rule is duplicated in the inline <head> script of every page
   (it must run before first paint), so a quiet edit on either side
   can flip what a visitor sees on load — a stored choice ignored, or
   a flash of the wrong theme. These tests pin the rule the copies
   must match: a stored choice always wins, an unusable stored value
   falls through to the OS, and light is the default.
   Run with `npm test` — Node's built-in runner, no new dependencies. */

/// <reference types="node" />
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { resolveTheme, type Theme } from './theme.ts'

describe('resolveTheme', () => {
  it('lets a stored choice win over the OS preference', () => {
    assert.equal(resolveTheme('dark', false), 'dark')
    assert.equal(resolveTheme('light', true), 'light')
  })

  it('falls back to the OS preference with no stored choice', () => {
    assert.equal(resolveTheme(null, true), 'dark')
    assert.equal(resolveTheme(null, false), 'light')
  })

  it('ignores a stored value that is not a theme', () => {
    const cases: [string, boolean, Theme][] = [
      ['', true, 'dark'],
      ['banana', false, 'light'],
      ['Dark', true, 'dark'],
      ['DARK', false, 'light'],
    ]
    for (const [stored, prefersDark, expected] of cases) {
      assert.equal(resolveTheme(stored, prefersDark), expected, JSON.stringify(stored))
    }
  })
})
