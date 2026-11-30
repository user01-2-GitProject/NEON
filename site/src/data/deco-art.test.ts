import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

const root = join(import.meta.dirname, '..')
const component = readFileSync(join(root, 'DecoArtwork.tsx'), 'utf8')
const css = readFileSync(join(root, 'index.css'), 'utf8')

test('broken or missing show art falls back to the animated deco plate', () => {
  assert.match(component, /setFailed\(true\)/)
  assert.match(component, /broadcast-palace\.png/)
  assert.match(component, /deco-art-pulse/)
})

test('the broadcast pulse is compositor-only and honors reduced motion', () => {
  assert.match(css, /@keyframes deco-broadcast/)
  assert.match(css, /transform: scale/)
  assert.match(css, /prefers-reduced-motion: reduce[\s\S]*\.deco-art-pulse \{ display: none; \}/)
})
