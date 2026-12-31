#!/usr/bin/env bash
# Sets this computer up to read NEON's episodes. Run it as yourself, not as root:
#   ./install.sh https://the-website-or-test-copy
# It asks for your password once (sudo), and for the machine's key from Settings.
# Run it again to update the program or point it at another address. It deletes
# nothing of yours: everything it makes is in /opt/neon-voice, plus one service.
set -euo pipefail

website="${1:-}"
[[ "$website" =~ ^https://[a-z0-9.-]+$ ]] || { echo "Usage: ./install.sh https://the-website-or-test-copy" >&2; exit 1; }
[[ $EUID -ne 0 ]] || { echo "Run this as yourself, not as root. It asks for sudo when it needs it." >&2; exit 1; }
cd "$(dirname "$(readlink -f "$0")")"
for tool in uv ffmpeg sudo systemctl; do
  command -v "$tool" >/dev/null || { echo "This computer needs $tool first." >&2; exit 1; }
done

home=/opt/neon-voice
library=hf://kyutai/tts-voices/voice-donations
# NEON's name for each voice, then the recording it is made from. The machine and
# the website only ever know NEON's name.
voices=(bookworm=oldNerd2)
# The system clears this away by itself.
work="$(mktemp -d)"

echo "1/4 Getting Pocket TTS into $home, under a user of its own (a few minutes the first time)"
id neon-voice >/dev/null 2>&1 || sudo useradd --system --home-dir "$home" --shell /usr/sbin/nologin neon-voice
sudo systemctl stop neon-voice 2>/dev/null || true
sudo install -d -m 755 "$home" "$home/voices" "$home/models"
sudo install -m 644 requirements.txt "$home/requirements.txt"
sudo install -m 755 "$(readlink -f "$(command -v uv)")" "$home/uv"
sudo install -d -m 755 -o neon-voice -g neon-voice "$home/python" "$home/venv"
sudo chown -R neon-voice:neon-voice "$home/python" "$home/venv"
# Nothing is downloaded or unpacked as root, and nothing is built from source.
as_voice() { (cd / && sudo -u neon-voice env HOME=/tmp UV_NO_CACHE=1 UV_PYTHON_INSTALL_DIR="$home/python" "$home/uv" "$@"); }
as_voice venv -q --allow-existing --managed-python --python 3.12 "$home/venv"
as_voice pip install -q -p "$home/venv" --only-binary :all: --index https://download.pytorch.org/whl/cpu -r "$home/requirements.txt"
# From here on the program can't change itself.
sudo chown -R root:root "$home/python" "$home/venv"

echo "2/4 Making the voice files, with your own Hugging Face login"
mkdir -p "$work/voices"
for voice in "${voices[@]}"; do
  # Your login stays with you: only the model and the voice are copied over.
  HF_HOME="$work/models" HF_TOKEN_PATH="${HF_TOKEN_PATH:-$HOME/.cache/huggingface/token}" \
    "$home/venv/bin/pocket-tts" export-voice -q "$library/${voice#*=}_enhanced.wav" "$work/voices/${voice%%=*}.safetensors" ||
    { echo "That needs a Hugging Face login that accepted Pocket TTS's conditions. Run: uvx --from huggingface_hub hf auth login" >&2; exit 1; }
done

echo "3/4 Putting everything in its place"
sudo install -m 644 neon_machine.py "$home/neon_machine.py"
sudo install -m 644 "$work"/voices/*.safetensors "$home/voices/"
sudo cp -r "$work/models/." "$home/models/"
sudo chmod -R a+rX "$home/voices" "$home/models"
printf 'WEBSITE=%s\n' "$website" | sudo tee "$home/settings" >/dev/null
if ! sudo test -s "$home/key" || [[ "${2:-}" == "--new-key" ]]; then
  read -rsp "Paste this machine's key from Settings, then press Enter (it won't show): " key </dev/tty; echo
  [[ "$key" =~ ^neonm_[0-9a-f]{64}$ ]] || { echo "That isn't a machine key." >&2; exit 1; }
  printf '%s\n' "$key" | sudo install -m 600 -o neon-voice -g neon-voice /dev/stdin "$home/key"
fi

echo "4/4 Starting it"
sudo install -m 644 neon-voice.service /etc/systemd/system/neon-voice.service
# The service can't reach the home network, except to look up addresses.
sudo install -d -m 755 /etc/systemd/system/neon-voice.service.d
{ echo "[Service]"; awk '$1 == "nameserver" && $2 ~ /^[0-9a-f.:]+$/ { print "IPAddressAllow=" $2 }' /etc/resolv.conf; } |
  sudo tee /etc/systemd/system/neon-voice.service.d/dns.conf >/dev/null
sudo systemctl daemon-reload
sudo systemctl enable -q --now neon-voice
sleep 20
sudo systemctl --no-pager --lines=5 status neon-voice
