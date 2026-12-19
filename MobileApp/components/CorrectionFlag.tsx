import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { correctionLabel, type EpisodeCorrection } from "../../shared/api-types";
import { useTheme } from "../lib/theme-context";

// The fact-check flag shown with an episode. Compact: a one-line pill for
// lists. Full: the pill opens the list of what the fact checker found.
export function CorrectionFlag({ corrections, compact }: { corrections?: EpisodeCorrection[] | null; compact?: boolean }) {
  const { colors: c } = useTheme();
  const [open, setOpen] = useState(false);
  if (!corrections?.length) return null;
  const count = corrections.length;
  const label = `Fact check: ${count} ${count === 1 ? "flag" : "flags"}`;
  const pill = (
    <View style={[styles.pill, { borderColor: c.goldInk }]}>
      <Text style={[styles.pillText, { color: c.goldInk }]}>⚑ {label}</Text>
    </View>
  );
  if (compact) return <View accessibilityLabel={label}>{pill}</View>;
  return (
    <View style={[styles.box, { borderColor: c.goldInk }]}>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityLabel={open ? `Hide ${label}` : `Show ${label}`}>
        <Text style={[styles.heading, { color: c.goldInk }]}>⚑ {label} {open ? "▴" : "▾"}</Text>
        {!open ? <Text style={[styles.hint, { color: c.muted }]}>Tap to see what our fact checker found.</Text> : null}
      </Pressable>
      {open
        ? corrections.map((item, i) => (
            <View key={`${item.kind}-${i}`} style={styles.item}>
              <Text style={[styles.kind, { color: c.goldInk }]}>{correctionLabel(item.kind).toUpperCase()}</Text>
              {item.said ? <Text style={[styles.said, { color: c.muted }]}>“{item.said}”</Text> : null}
              <Text style={[styles.note, { color: c.text }]}>{item.note}</Text>
            </View>
          ))
        : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { alignSelf: "flex-start", borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2, marginTop: 4 },
  pillText: { fontSize: 12, fontWeight: "600" },
  box: { borderWidth: 1, borderLeftWidth: 4, borderRadius: 10, padding: 10, gap: 8 },
  heading: { fontSize: 14, fontWeight: "700" },
  hint: { fontSize: 12, marginTop: 2 },
  item: { gap: 2 },
  kind: { fontSize: 11, letterSpacing: 0.5, fontWeight: "700" },
  said: { fontSize: 13, fontStyle: "italic" },
  note: { fontSize: 14 },
});
