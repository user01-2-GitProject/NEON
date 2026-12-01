/* Play/pause toggles are the one control whose state a screen reader
   cannot get from the label alone: the label flips Play/Pause, which
   announces the action, not the state — so Palette #180 put
   aria-pressed on all three toggles (the "Play latest" button in
   App.tsx, the player bar's main button, and the episode-row button in
   Player.tsx), bound to the same playing-state variable as the label.
   Nothing enforces it: a refactor that drops the attribute, binds it
   to a literal, or adds a fourth toggle without it ships silently.
   These tests pin the agreement — every Play/Pause toggle carries
   aria-pressed tracking the label's own condition — and the count, so
   a toggle the extractor cannot see fails loudly instead of slipping
   past. Run with `npm test`. */

/// <reference types="node" />
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const SITE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

/* Every <button> opening tag in the two files that render play/pause
   toggles. A toggle is a button whose label has a Pause branch — the
   skip, rate, close, theme, and submit buttons have none. The tag
   regex must swallow `=>` in onClick props: a bare [^>]* stops at the
   arrow and truncates the tag before aria-pressed. */
function playToggleButtons(): { file: string; tag: string }[] {
  const found: { file: string; tag: string }[] = []
  for (const file of ['src/App.tsx', 'src/Player.tsx']) {
    const src = readFileSync(join(SITE_ROOT, file), 'utf8')
    for (const tag of src.matchAll(/<button(?:=>|[^>])*?>/g)) {
      if (tag[0].includes(`'Pause'`) || tag[0].includes('`Pause')) {
        found.push({ file, tag: tag[0] })
      }
    }
  }
  return found
}

describe('Play/pause toggles', () => {
  it('expose the playing state with aria-pressed, bound to the label state', () => {
    const toggles = playToggleButtons()
    assert.ok(toggles.length > 0, 'no play/pause toggles found — the extraction regex is stale')
    for (const { file, tag } of toggles) {
      const pressed = tag.match(/aria-pressed=\{([A-Za-z_$][\w$]*)\}/)
      assert.ok(
        pressed,
        `${file}: play/pause toggle has no aria-pressed — a screen reader hears no pressed state: ${tag}`,
      )
      const labelState = tag.match(/([A-Za-z_$][\w$]*) \? (?:'Pause'|`Pause)/)
      assert.ok(
        labelState,
        `${file}: play/pause label has no Pause branch — the extraction regex is stale: ${tag}`,
      )
      assert.equal(
        pressed[1],
        labelState[1],
        `${file}: aria-pressed={${pressed[1]}} must track the same state as the Play/Pause label (${labelState[1]}), or the announced pressed state disagrees with the label`,
      )
    }
  })

  it('are exactly the three toggles Palette #180 covered', () => {
    assert.equal(
      playToggleButtons().length,
      3,
      'a play/pause toggle was added, removed, or relabeled so the extractor no longer sees it — pin its aria-pressed here, or update the count',
    )
  })
})
