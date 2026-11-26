import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { clampTime, formatClock, nextRate, parseSaved } from './player.ts'

const allow = (url: string) => url.startsWith('https://www.needlesslyengineeredonlinenetwork.com/')
const track = {
  src: 'https://www.needlesslyengineeredonlinenetwork.com/rarely-make-history/episodes/a.mp3',
  title: 'Mata Hari',
  show: 'rarely-make-history',
  showName: 'Rarely Make History',
  art: null,
}

describe('player helpers', () => {
  it('cycles playback speed and wraps to 1×', () => {
    assert.equal(nextRate(1), 1.25)
    assert.equal(nextRate(1.5), 2)
    assert.equal(nextRate(2), 1)
    assert.equal(nextRate(3), 1)
  })

  it('formats clock times', () => {
    assert.equal(formatClock(7), '0:07')
    assert.equal(formatClock(245), '4:05')
    assert.equal(formatClock(3729), '1:02:09')
    assert.equal(formatClock(NaN), '0:00')
    assert.equal(formatClock(-4), '0:00')
  })

  it('keeps seeks inside the episode', () => {
    assert.equal(clampTime(-10, 100), 0)
    assert.equal(clampTime(130, 100), 100)
    assert.equal(clampTime(40, NaN), 40)
  })

  it('restores a saved episode and position', () => {
    const saved = parseSaved(JSON.stringify({ track, time: 61.5, rate: 1.5 }), allow)
    assert.deepEqual(saved, { track, time: 61.5, rate: 1.5 })
  })

  it('rejects saved state pointing off the network or malformed', () => {
    assert.equal(parseSaved(JSON.stringify({ track: { ...track, src: 'https://evil.example/x.mp3' }, time: 1 }), allow), null)
    assert.equal(parseSaved('{not json', allow), null)
    assert.equal(parseSaved(null, allow), null)
    assert.equal(parseSaved(JSON.stringify({ track: { src: track.src } }), allow), null)
  })

  it('drops a bad time, rate, or art from saved state', () => {
    const saved = parseSaved(JSON.stringify({ track: { ...track, art: 'https://evil.example/a.jpg' }, time: 'x', rate: 9 }), allow)
    assert.deepEqual(saved, { track, time: 0, rate: 1 })
  })
})
