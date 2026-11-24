/* Behavior tests for the telemetry helpers in ./telemetry.
   Run with `npm test` — Node's built-in runner, no new dependencies.
   The module reads browser globals at call time, so the tests stub
   window, sessionStorage, performance, and console.info. */

/// <reference types="node" />
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { recordPageLoad } from './telemetry.ts'

/* Stub the browser globals telemetry reads: the page path, the
   sessionStorage ring buffer, and the clock. Returns the captured
   console lines and the last stored entry, plus a console.info restore. */
function stubBrowser(pathname: string, nowMs: number) {
  const store = new Map<string, string>()
  const lines: string[] = []
  const g = globalThis as unknown as Record<string, unknown>
  g.window = { location: { pathname } }
  g.sessionStorage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
  }
  g.performance = { now: () => nowMs }
  const origInfo = console.info
  console.info = (...args: unknown[]) => {
    lines.push(String(args[0]))
  }
  return {
    lines,
    restore: () => {
      console.info = origInfo
    },
    lastEntry: () => {
      const raw = store.get('neon:telemetry')
      assert.ok(raw, 'telemetry was stored')
      const entries = JSON.parse(raw) as { event: string; page: string; durationMs: number }[]
      return entries[entries.length - 1]
    },
  }
}

describe('recordPageLoad', () => {
  it('records page_load with the rounded load time and the page path', () => {
    const browser = stubBrowser('/dashboard', 1234.6)
    try {
      recordPageLoad()
      const entry = browser.lastEntry()
      assert.equal(entry.event, 'page_load')
      assert.equal(entry.durationMs, 1235)
      assert.equal(entry.page, '/dashboard')
      assert.ok(browser.lines.some((line) => line.includes('"event":"page_load"')))
    } finally {
      browser.restore()
    }
  })
})
