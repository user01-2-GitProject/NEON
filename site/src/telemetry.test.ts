/* Behavior tests for the telemetry helpers in ./telemetry.
   Run with `npm test` — Node's built-in runner, no new dependencies.
   The module reads browser globals at call time, so the tests stub
   window, sessionStorage, performance, and console.info. */

/// <reference types="node" />
import { afterEach, describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { recordEvent, recordJsError, recordPageLoad, recordPlayAbandoned } from './telemetry.ts'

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

describe('recordJsError', () => {
  it('records js_error with kind and a truncated message', () => {
    const { storage, lines } = setup()
    recordJsError('error', 'x'.repeat(200))
    const entries = readEntries(storage)
    assert.equal(entries.length, 1)
    assert.equal(entries[0].event, 'js_error')
    assert.equal(entries[0].kind, 'error')
    assert.equal((entries[0].message as string).length, 120)
    assert.ok(lines[0].includes('js_error'))
  })

  it('drops repeats of the same message', () => {
    const { storage } = setup()
    recordJsError('rejection', 'same failure')
    recordJsError('rejection', 'same failure')
    recordJsError('error', 'same failure')
    assert.equal(readEntries(storage).length, 1)
  })
})

describe('recordPlayAbandoned', () => {
  it('records episode_play_abandoned with show, depth, length and reason', () => {
    const { storage, lines } = setup()
    recordPlayAbandoned('https://example.com/ep1.mp3', 'district-daily-dose', 137, 600, 'pagehide')
    const entries = readEntries(storage)
    assert.equal(entries.length, 1)
    assert.equal(entries[0].event, 'episode_play_abandoned')
    assert.equal(entries[0].show, 'district-daily-dose')
    assert.equal(entries[0].listenedSeconds, 137)
    assert.equal(entries[0].durationSeconds, 600)
    assert.equal(entries[0].reason, 'pagehide')
    assert.ok(lines[0].includes('episode_play_abandoned'))
  })

  it('omits durationSeconds when the episode length is unknown', () => {
    const { storage } = setup()
    recordPlayAbandoned('https://example.com/ep2.mp3', 'rarely-make-history', 12, null, 'closed')
    const entries = readEntries(storage)
    assert.equal(entries[0].event, 'episode_play_abandoned')
    assert.equal('durationSeconds' in entries[0], false)
  })

  it('drops a second abandonment of the same episode', () => {
    const { storage } = setup()
    recordPlayAbandoned('https://example.com/ep3.mp3', '501-diamond-hands', 30, 660, 'switched')
    recordPlayAbandoned('https://example.com/ep3.mp3', '501-diamond-hands', 90, 660, 'pagehide')
    const entries = readEntries(storage)
    assert.equal(entries.length, 1)
    assert.equal(entries[0].listenedSeconds, 30)
    assert.equal(entries[0].reason, 'switched')
  })
})
