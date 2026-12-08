#!/usr/bin/env bash
# Makes NEON's Google Play *upload* key, once, on the machine that builds releases.
# Play App Signing keeps the real app-signing key at Google; this key only proves
# an upload came from you, and Google can reset it if it's ever lost.
#
#   bash scripts/make-upload-key.sh
#
# Writes ~/.neon-keys/neon-upload.jks and adds four NEON_UPLOAD_* lines to
# ~/.gradle/gradle.properties. Nothing is written inside the repo.
# Back up ~/.neon-keys/ and those four lines somewhere safe (a password manager).
set -euo pipefail
command -v keytool >/dev/null || { echo "keytool not found: install a JDK 17+ first." >&2; exit 1; }

DIR="$HOME/.neon-keys"
STORE="$DIR/neon-upload.jks"
PROPS="$HOME/.gradle/gradle.properties"
ALIAS="neon-upload"

if [ -f "$STORE" ]; then
  echo "Upload key already exists at $STORE. Not touching it." >&2
  exit 0
fi

mkdir -p "$DIR" "$(dirname "$PROPS")"
chmod 700 "$DIR"
PASS="$(head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 32)"

keytool -genkeypair -v -storetype PKCS12 -keystore "$STORE" -alias "$ALIAS" \
  -keyalg RSA -keysize 4096 -validity 10000 \
  -storepass "$PASS" -keypass "$PASS" \
  -dname "CN=NEON, O=Needlessly Engineered Online Network, C=US" >/dev/null
chmod 600 "$STORE"

touch "$PROPS"
chmod 600 "$PROPS"
grep -v '^NEON_UPLOAD_' "$PROPS" > "$PROPS.tmp" || true
{
  cat "$PROPS.tmp"
  echo "NEON_UPLOAD_STORE_FILE=$STORE"
  echo "NEON_UPLOAD_STORE_PASSWORD=$PASS"
  echo "NEON_UPLOAD_KEY_ALIAS=$ALIAS"
  echo "NEON_UPLOAD_KEY_PASSWORD=$PASS"
} > "$PROPS"
rm -f "$PROPS.tmp"

echo "Upload key made: $STORE"
echo "Gradle settings added to $PROPS"
echo "Back up $DIR and the NEON_UPLOAD_* lines now. Certificate fingerprint:"
keytool -list -v -keystore "$STORE" -storepass "$PASS" -alias "$ALIAS" | grep -E "SHA256:" | head -1
