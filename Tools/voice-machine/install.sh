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
for tool in uv sudo systemctl; do
  command -v "$tool" >/dev/null || { echo "This computer needs $tool first." >&2; exit 1; }
done
# The reader can't see anyone's home folder, so an ffmpeg in ~/.local/bin is no use to it.
PATH=/usr/local/bin:/usr/bin:/bin command -v ffmpeg >/dev/null ||
  { echo "This computer needs ffmpeg for everyone, not only in your own folder. On Ubuntu or Mint: sudo apt install ffmpeg" >&2; exit 1; }

home=/opt/neon-voice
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
as_voice() { (cd / && sudo -u neon-voice env HOME="$home" UV_NO_CONFIG=1 UV_NO_CACHE=1 UV_PYTHON_INSTALL_DIR="$home/python" "$home/uv" "$@"); }
as_voice venv -q --allow-existing --managed-python --python 3.12 "$home/venv"
# Only torch comes from PyTorch's own list (the build without graphics card files).
# That list also has old copies of the others, and uv stops at the first list that has a name.
as_voice pip install -q -p "$home/venv" --no-deps --only-binary :all: --default-index https://download.pytorch.org/whl/cpu "$(grep '^torch==' requirements.txt)"
as_voice pip install -q -p "$home/venv" --only-binary :all: -r "$home/requirements.txt"
# From here on the program can't change itself.
sudo chown -R root:root "$home/python" "$home/venv"

echo "2/4 Making the voice files, with your own Hugging Face login"
# NEON's name for each voice and the recording it is made from are in voices.txt.
# The machine and the website only ever know NEON's name.
mkdir -p "$work/voices"
# A different voice list, or a newer Pocket TTS, makes every file again.
made="$(cat voices.txt requirements.txt | sha256sum | cut -d' ' -f1)"
if [[ "$(cat "$home/made" 2>/dev/null || true)" == "$made" ]]; then
  find "$home/voices" -name '*.safetensors' -printf '%f\n' | sed 's/\.safetensors$//' >"$work/have"
else
  : >"$work/have"
fi
# Your login stays with you: only the model and the voices are copied over.
HF_HOME="$work/models" HF_TOKEN_PATH="${HF_TOKEN_PATH:-$HOME/.cache/huggingface/token}" \
  "$home/venv/bin/python" -I export_voices.py voices.txt "$work/voices" --have "$work/have" ||
  { echo "That needs a Hugging Face login that accepted Pocket TTS's conditions. Run: uvx --from huggingface_hub hf auth login" >&2; exit 1; }

echo "3/4 Putting everything in its place"
sudo install -m 644 neon_machine.py "$home/neon_machine.py"
find "$work/voices" -name '*.safetensors' -exec sudo install -m 644 -t "$home/voices" {} +
# The recordings themselves stay behind: the machine only needs the model.
rm -rf "$work"/models/hub/models--kyutai--tts-voices
if [[ -d "$work/models" ]]; then sudo cp -r "$work/models/." "$home/models/"; fi
printf '%s\n' "$made" | sudo tee "$home/made" >/dev/null
sudo chmod -R a+rX "$home/voices" "$home/models"
printf 'WEBSITE=%s\n' "$website" | sudo tee "$home/settings" >/dev/null
if ! sudo test -s "$home/key" || [[ "${2:-}" == "--new-key" ]]; then
  read -rsp "Paste this machine's key from Settings, then press Enter (it won't show): " key </dev/tty; echo
  [[ "$key" =~ ^neonm_[0-9a-f]{64}$ ]] || { echo "That isn't a machine key." >&2; exit 1; }
  printf '%s\n' "$key" | sudo install -m 600 -o neon-voice -g neon-voice /dev/stdin "$home/key"
fi

echo "4/4 Starting it"
printf 'nameserver 1.1.1.1\nnameserver 9.9.9.9\n' | sudo tee "$home/resolv.conf" >/dev/null
sudo install -m 644 neon-voice.service /etc/systemd/system/neon-voice.service
sudo systemctl daemon-reload
sudo systemctl enable -q --now neon-voice
sleep 20
sudo systemctl --no-pager --lines=5 status neon-voice
