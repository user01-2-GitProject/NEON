import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { PlayerCard } from "../components/Player";
import { formatTime, nextSpeed, positionFromTap, progress } from "../lib/playback";
import { usePlayer } from "../lib/player";
import { useTheme } from "../lib/theme-context";

// Full Now Playing screen, opened from the mini-player.
export default function NowPlaying() {
  const { current, currentTime, duration, seekTo, rate, setRate, stop } = usePlayer();
  const { colors: c } = useTheme();
  const router = useRouter();
  const [barWidth, setBarWidth] = useState(0);

  if (!current) {
    return (
      <View style={[styles.empty, { backgroundColor: c.bg }]}>
        <Text style={[styles.emptyText, { color: c.muted }]}>Nothing is playing. Pick an episode to start listening.</Text>
      </View>
    );
  }

  const fraction = progress(currentTime, duration);
  return (
    <View style={[styles.wrap, { backgroundColor: c.bg }]}>
      <PlayerCard episode={current} />

      <Pressable
        onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
        onPress={(e) => seekTo(positionFromTap(e.nativeEvent.locationX, barWidth, duration))}
        style={[styles.track, { backgroundColor: c.border }]}
        accessibilityRole="adjustable"
        accessibilityLabel="Seek"
        accessibilityValue={{ min: 0, max: Math.round(duration), now: Math.round(currentTime) }}
      >
        <View style={[styles.fill, { width: `${fraction * 100}%`, backgroundColor: c.accent }]} />
      </Pressable>
      <View style={styles.times}>
        <Text style={[styles.time, { color: c.muted }]}>{formatTime(currentTime)}</Text>
        <Text style={[styles.time, { color: c.muted }]}>-{formatTime(Math.max(0, duration - currentTime))}</Text>
      </View>

      <View style={styles.row}>
        <Pressable onPress={() => setRate(nextSpeed(rate))} style={[styles.chip, { borderColor: c.border }]} accessibilityRole="button" accessibilityLabel={`Playback speed ${rate}x`}>
          <Text style={[styles.chipText, { color: c.text }]}>{rate}x</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            stop();
            router.back();
          }}
          style={[styles.chip, { borderColor: c.border }]}
          accessibilityRole="button"
          accessibilityLabel="Stop playback"
        >
          <Text style={[styles.chipText, { color: c.text }]}>Stop</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: 16, gap: 12 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  emptyText: { textAlign: "center" },
  track: { height: 8, borderRadius: 4, overflow: "hidden", marginTop: 8 },
  fill: { height: "100%" },
  times: { flexDirection: "row", justifyContent: "space-between" },
  time: { fontSize: 12, fontVariant: ["tabular-nums"] },
  row: { flexDirection: "row", justifyContent: "center", gap: 12, marginTop: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8, minWidth: 64, alignItems: "center" },
  chipText: { fontWeight: "700" },
});
