"use client";

import { voiceWordsIn, type DescribedVoice } from "@/lib/voices";

/** Words to narrow a voice list by. Tap to add one, tap again to take it off. */
export default function VoiceWordChips({ voices, picked, onPick }: {
  voices: DescribedVoice[];
  picked: string[];
  onPick: (words: string[]) => void;
}) {
  const words = voiceWordsIn(voices, picked);
  if (!words.length) return null;
  return (
    <div role="group" aria-label="Show only voices that are" style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "8px 0" }}>
      {words.map((word) => {
        const on = picked.includes(word);
        return (
          <button
            key={word}
            type="button"
            className={on ? undefined : "secondary"}
            aria-pressed={on}
            style={{ padding: "3px 9px", fontSize: 13, minHeight: 0 }}
            onClick={() => onPick(on ? picked.filter((w) => w !== word) : [...picked, word])}
          >
            {word}
          </button>
        );
      })}
    </div>
  );
}
