# A machine that reads NEON's episodes

One computer of our own, reading episodes aloud with [Pocket TTS](https://github.com/kyutai-labs/pocket-tts) (by Kyutai, CC BY 4.0). The website keeps a line of pieces, about a minute of speech each. This program asks for the next one, reads it, sends the mp3 back and asks again.

## Add a machine

1. On the website, open **Settings**, find **NEON's own machines**, type a name and press **Add it**. Copy the key.
2. On the machine, in this folder:

   ```
   ./install.sh https://the-website-or-test-copy
   ```

   It asks for your password once and for the key. It needs `uv`, `ffmpeg` for the whole computer (`sudo apt install ffmpeg`, not a copy in your own folder), and a Hugging Face login that accepted Pocket TTS's conditions.
3. Settings shows the machine as **On** within a minute.

A show is read by a machine only when it is on the list (`machineShows` in the membership settings) and one of its hosts has a voice whose id starts with `pocket:`.

## Day to day

| To | Do |
|---|---|
| See what it's doing | `journalctl -u neon-voice -f`. Each piece shows how much faster than talking it was |
| Stop it from anywhere | **Switch off** in Settings. Its key stops working at once, and a Microsoft voice reads the episodes it had begun |
| Stop it on the machine | `sudo systemctl disable --now neon-voice` |
| Replace a lost key | Switch the machine off for good, add it again under a new name, then `./install.sh https://address --new-key` |
| Find good voices | `uv run check_voices.py` scores a folder of recordings and makes a page to listen to the best |
| Add a voice | Check its licence allows commercial use and give it a NEON name. Add `name recording` to `voices.txt` and the same name to `POCKET_VOICES` in `Website/lib/voices.ts` (a test keeps them the same), then run `install.sh` again. The machine reads its sample by itself, the next time it has nothing to do |

## What keeps it safe

- It only reaches out. Nothing on the machine listens.
- Its key can ask for a piece and hand one in, and nothing else.
- What people write is only ever read aloud. It never becomes a command, a file name or a line in the log.
- A voice that a member gave NEON (`Website/lib/voice-donation.ts`) comes with each piece it is needed for. It is in memory while that piece is read, never on the disk, and gone afterwards. There is nothing to clean up here when someone takes their voice back.
- It runs as its own user, can't see anyone's files or reach the home network, and gives way to everything else on the machine.
- The website keeps a piece only from the machine that holds it, and only if it is an mp3 in our format that fits the words.

## When a machine stops

Its piece goes to the next machine after 5 minutes. When no machine has asked for 3 minutes, when nothing has come back for 15, or 15 minutes before a show's set time, a Microsoft voice reads the whole episode instead, and the episode says so.

## Test the line without a voice

```
python3 neon_machine.py --website http://localhost:3000 --key-file key --test-tone bookworm
```

It hums for as long as the words would take.
