/* The site root for the src/data wiring tests (node:test, no bundler):
   every test here used to compute it from its own import.meta.url with
   the same three lines — one copy keeps the eight from drifting. */

/// <reference types="node" />
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SITE_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
