/* Dependency floors for known-critical toolchain CVEs — a silent
   regression. GHSA-p4f5-76q4-ffq7 (Critical, CVSS 9.1, Nov 2026) is a
   dev-server RCE in Vite: a crafted request to an exposed dev server
   runs code on the developer's machine. It is fixed in vite 8.3.7+
   (which needs rolldown 1.2.17+); this repo already runs 8.3.8 /
   1.2.19. The gap is detection: npm audit does not flag this advisory
   (it returned 0 vulnerabilities for affected vite), so a lockfile
   regen or a widened range could reintroduce it with a green audit.
   This guard pins the floors in the lockfile and in package.json's
   range, so a downgrade breaks the suite instead of shipping quietly.
   Run with `npm test`. */

/// <reference types="node" />
import { describe, it } from 'node:test'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const SITE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

/* Numeric semver compare: 1 when a > b, -1 when a < b, 0 when equal.
   Pre-release suffixes are stripped — only release floors are pinned. */
function compareVersions(a: string, b: string): number {
  const pa = a.split('-')[0].split('.').map(Number)
  const pb = b.split('-')[0].split('.').map(Number)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d > 0 ? 1 : -1
  }
  return 0
}

type Lockfile = { packages: Record<string, { version?: string }> }

function lockfile(): Lockfile {
  return JSON.parse(readFileSync(join(SITE_ROOT, 'package-lock.json'), 'utf8')) as Lockfile
}

function lockedVersion(name: string): string {
  const version = lockfile().packages[`node_modules/${name}`]?.version
  assert.ok(version, `package-lock.json has no locked version for ${name} — the extraction path is stale`)
  return version
}

/* The lowest version a range admits: '^8.3.8' -> '8.3.8'. A range whose
   floor is below the patched release would let a fresh install resolve
   a vulnerable vite even with a clean lockfile. */
function rangeFloor(range: string): string {
  const floor = range.replace(/^[~^>=< ]+/, '')
  assert.match(floor, /^\d+\.\d+\.\d+$/, `package.json range ${range} has no plain semver floor`)
  return floor
}

describe('Dependency floors (GHSA-p4f5-76q4-ffq7)', () => {
  it('locks vite at or above the patched release (8.3.7)', () => {
    assert.ok(
      compareVersions(lockedVersion('vite'), '8.3.7') >= 0,
      `locked vite ${lockedVersion('vite')} is below 8.3.7 — GHSA-p4f5-76q4-ffq7 (dev-server RCE) is unpatched`,
    )
  })

  it('locks rolldown at or above the release the vite fix needs (1.2.17)', () => {
    assert.ok(
      compareVersions(lockedVersion('rolldown'), '1.2.17') >= 0,
      `locked rolldown ${lockedVersion('rolldown')} is below 1.2.17 — the vite 8.3.7 fix depends on it`,
    )
  })

  it('package.json admits no vite below the patched release', () => {
    const pkg = JSON.parse(readFileSync(join(SITE_ROOT, 'package.json'), 'utf8')) as {
      devDependencies: Record<string, string>
    }
    const range = pkg.devDependencies.vite
    assert.ok(range, 'package.json has no vite devDependency — the extraction path is stale')
    assert.ok(
      compareVersions(rangeFloor(range), '8.3.7') >= 0,
      `package.json vite range ${range} admits versions below 8.3.7 — GHSA-p4f5-76q4-ffq7`,
    )
  })
})
