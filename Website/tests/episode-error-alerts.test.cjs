const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

const panel = readFileSync("components/EpisodesPanel.tsx", "utf8");

// PR #248 gave the five episode-action error spans role="alert" so a failed
// button click is announced assertively. The app's living convention is
// errors use role="alert" and role="status" is reserved for non-error
// notices — an error announced politely can be missed mid-interaction.
const ACTION_BUTTONS = [
  "UploadAudio",
  "MakeAudioButton",
  "RegenerateButton",
  "PublishButton",
  "OfficialToggle",
];

// Split the panel into one chunk per top-level function, so a match is
// pinned to the component that renders it and not to a neighbour.
const chunks = panel.split(/(?=^function [A-Z]|^export default function )/m);

function chunkFor(name) {
  const chunk = chunks.find((c) => c.startsWith(`function ${name}(`));
  assert.ok(chunk, `${name} is missing from EpisodesPanel`);
  return chunk;
}

// JSX tag pattern swallows `=>` in props (see .jules/inspector.md,
// 2026-11-29): a bare <span[^>]*> truncates at the `>` in an arrow.
function errorSpansIn(source) {
  return source.match(/<span(?:=>|[^>])*?className="error"(?:=>|[^>])*?>/g) ?? [];
}

test("each episode-action error is announced assertively", () => {
  for (const name of ACTION_BUTTONS) {
    const spans = errorSpansIn(chunkFor(name));
    assert.ok(spans.length >= 1, `${name} should render an error span`);
    for (const span of spans) {
      assert.match(span, /role="alert"/, `${name} must render its error with role="alert"`);
      assert.doesNotMatch(span, /role="status"/, `${name} must not announce an error politely`);
    }
  }
});

test("no error span in the episode panel is left without an alert role", () => {
  const spans = errorSpansIn(panel);
  assert.ok(spans.length >= 5, `expected at least the 5 action error spans, found ${spans.length}`);
  for (const span of spans) {
    assert.match(span, /role="alert"/, `error span without an alert role: ${span}`);
    assert.doesNotMatch(span, /role="status"/);
  }
  // The two pre-existing alert spans (grade + panel error) stay put.
  const alerts = panel.match(/role="alert"/g) ?? [];
  assert.ok(alerts.length >= 7, `expected at least 7 alert roles, found ${alerts.length}`);
});
