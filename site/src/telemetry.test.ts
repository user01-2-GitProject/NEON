/* Behavior tests for the telemetry writer in ./telemetry.
   recordEvent is the funnel's only writer — every outbound click and
   feed failure flows through it — but it had no committed tests: the
   verification Compass ran was an ad-hoc harness that never landed in
   the repo. These tests pin its contract: the stored entry shape, the
   page-path-only rule, the 50-event ring buffer, and the swallow when
   storage is unavailable. The module reads window/sessionStorage at
   call time, so the test stubs those two browser globals — no DOM
   library, no new dependency.
   Run with `npm test` — Node's built-in runner. */

/// <reference types="node" />
import { afterEach, describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { recordEvent } from './telemetry.ts'

type StoredEntry = {
  event: string
  at: string
  page: string
  [key: string]: string | number | boolean
}

const KEY = 'neon:telemetry'

/* Minimal browser-global stubs: recordEvent only touches
   window.location, sessionStorage, and console.info. */
function memoryStorage() {
  const store = new Map<string, string>()
  return {
    store,
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value)
    },
  }
}

type StorageLike = ReturnType<typeof memoryStorage>

function installGlobals(
  pathname: string,
  storage: { getItem: (key: string) => string | null; setItem: (key: string, value: string) => void },
) {
  const globals = globalThis as unknown as Record<string, unknown>
  globals.window = {
    location: {
      pathname,
      href: `https://www.needlesslyengineeredonlinenetwork.com${pathname}?utm_source=test`,
      search: '?utm_source=test',
    },
  }
  globals.sessionStorage = storage
}

function captureConsole(): string[] {
  const lines: string[] = []
  console.info = (...args: unknown[]) => {
    lines.push(args.map(String).join(' '))
  }
  return lines
}

function setup(pathname = '/dashboard') {
  const storage = memoryStorage()
  installGlobals(pathname, storage)
  return { storage, lines: captureConsole() }
}

function setupThrowingStorage(pathname = '/dashboard') {
  const throwing = {
    getItem: (_key: string): string | null => {
      throw new Error('denied')
    },
    setItem: (_key: string, _value: string): void => {
      throw new Error('denied')
    },
  }
  installGlobals(pathname, throwing)
  return { lines: captureConsole() }
}

function readEntries(storage: StorageLike): StoredEntry[] {
  return JSON.parse(storage.store.get(KEY) ?? '[]') as StoredEntry[]
}

/* Every test captures console.info so the suite stays quiet; restore
   it after each test even when one fails. */
const originalInfo = console.info
afterEach(() => {
  console.info = originalInfo
})

describe('recordEvent', () => {
  it('stores the event with its page, timestamp and fields', () => {
    const { storage, lines } = setup()
    recordEvent('outbound_click', { destination: 'spotify', show: 'district-daily-dose' })
    const entries = readEntries(storage)
    assert.equal(entries.length, 1)
    assert.equal(entries[0].event, 'outbound_click')
    assert.equal(entries[0].page, '/dashboard')
    assert.equal(entries[0].destination, 'spotify')
    assert.equal(entries[0].show, 'district-daily-dose')
    assert.ok(!Number.isNaN(Date.parse(entries[0].at)), 'at is not an ISO timestamp')
    assert.equal(lines.length, 1)
    assert.ok(lines[0].startsWith('[neon] '))
    assert.equal((JSON.parse(lines[0].slice('[neon] '.length)) as StoredEntry).event, 'outbound_click')
  })

  it('records the page path only, never the query string', () => {
    const { storage } = setup()
    recordEvent('feed_load_failed', { show: '501-diamond-hands', reason: 'http_404' })
    const entries = readEntries(storage)
    assert.equal(entries[0].page, '/dashboard')
    assert.ok(!entries[0].page.includes('?'), 'page must not carry a query string')
  })

  it('keeps only the last 50 events', () => {
    const { storage } = setup()
    for (let i = 0; i < 55; i++) recordEvent(`event-${i}`)
    const entries = readEntries(storage)
    assert.equal(entries.length, 50)
    assert.equal(entries[0].event, 'event-5')
    assert.equal(entries[49].event, 'event-54')
  })

  it('still logs to the console when storage is unavailable', () => {
    const { lines } = setupThrowingStorage()
    assert.doesNotThrow(() => recordEvent('js_error', { message: 'boom' }))
    assert.equal(lines.length, 1)
    assert.ok(lines[0].includes('js_error'))
  })
})
