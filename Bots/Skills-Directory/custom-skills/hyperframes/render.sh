#!/usr/bin/env bash
# hyperframes render: render.sh <frame.html> <out.png>
# Renders the HTML frame to a PNG at the size declared in its .frame rule.
set -euo pipefail
HTML="${1:?usage: render.sh <frame.html> <out.png>}"
OUT="${2:?usage: render.sh <frame.html> <out.png>}"
W=$(grep -o 'width:[[:space:]]*[0-9]*px' "$HTML" | head -1 | grep -o '[0-9]*')
H=$(grep -o 'height:[[:space:]]*[0-9]*px' "$HTML" | head -1 | grep -o '[0-9]*')
[ -n "$W" ] && [ -n "$H" ] || { echo "could not read frame size from $HTML" >&2; exit 1; }
ABS="file://$(cd "$(dirname "$HTML")" && pwd)/$(basename "$HTML")"
for BIN in chromium google-chrome google-chrome-stable chromium-browser; do
  if command -v "$BIN" >/dev/null 2>&1; then
    "$BIN" --headless --disable-gpu --no-sandbox --hide-scrollbars \
      --window-size="${W},${H}" --screenshot="$OUT" "$ABS" >/dev/null 2>&1
    echo "rendered $OUT (${W}x${H}) via $BIN"; exit 0
  fi
done
if command -v npx >/dev/null 2>&1; then
  npx --yes playwright screenshot --viewport-size="${W},${H}" "$ABS" "$OUT"
  echo "rendered $OUT (${W}x${H}) via playwright"; exit 0
fi
echo "no chromium/chrome/playwright found on this box" >&2; exit 1
