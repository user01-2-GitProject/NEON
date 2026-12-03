// @ts-ignore -- This project does not include Node's type declarations.
import test from "node:test";
// @ts-ignore -- This project does not include Node's type declarations.
import assert from "node:assert/strict";
// @ts-ignore -- Node's strip-types runner requires this .ts extension.
import { isPlayed, resumePosition, type Progress } from "./progress.ts";

const progress = (position: number, duration: number): Progress => ({
  position, duration, updatedAt: "2026-11-21T00:00:00.000Z",
});

test("played requires a positive duration and accepts the 95% boundary", () => {
  assert.equal(isPlayed(undefined, 100), false);
  assert.equal(isPlayed(progress(100, 0), 0), false);
  assert.equal(isPlayed(progress(949, 1000)), false);
  assert.equal(isPlayed(progress(950, 1000)), true);
  assert.equal(isPlayed(progress(101, 100)), true);
});

test("played accepts the last 30 seconds, including fallback duration", () => {
  assert.equal(isPlayed(progress(69, 100)), false);
  assert.equal(isPlayed(progress(70, 100)), true);
  assert.equal(isPlayed(progress(70, 0), 100), true);
  assert.equal(isPlayed(progress(69, 0), 100), false);
  assert.equal(isPlayed(progress(0, 20)), true);
});

test("resume starts over when missing, under ten seconds, or played", () => {
  assert.equal(resumePosition(undefined), 0);
  assert.equal(resumePosition(progress(-5, 200)), 0);
  assert.equal(resumePosition(progress(9.99, 200)), 0);
  assert.equal(resumePosition(progress(95, 100)), 0);
  assert.equal(resumePosition(progress(70, 100)), 0);
});

test("resume rewinds three seconds at the ten-second boundary", () => {
  assert.equal(resumePosition(progress(10, 200)), 7);
  assert.equal(resumePosition(progress(80, 200)), 77);
  assert.equal(resumePosition(progress(10, 0)), 7);
});
