#!/usr/bin/env bash
# Turn a dotenv file into a Cloud Run --env-vars-file (YAML). Prints to stdout.
# Usage: scripts/gcp-env.sh .env.production > gcp.env.yaml
set -euo pipefail
grep -vE '^\s*(#|$)' "${1:?dotenv file}" | grep -vE '^(VERCEL|NX_|TURBO_)' | while IFS= read -r line; do
  key="${line%%=*}"; val="${line#*=}"
  val="${val%\"}"; val="${val#\"}"
  printf '%s: "%s"\n' "$key" "$(printf '%s' "$val" | sed 's/\\/\\\\/g; s/"/\\"/g')"
done
echo 'AUTH_TRUST_HOST: "true"'
