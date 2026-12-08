import { useRouter } from "expo-router";
import { useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type PressableProps } from "react-native";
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

  const canSeek = Number.isFinite(duration) && duration > 0;
  const elapsed = Number.isFinite(currentTime) ? Math.max(0, currentTime) : 0;
  const position = canSeek ? Math.min(elapsed, duration) : 0;
  const fraction = progress(position, duration);
  const move = (offset: number) => {
    if (canSeek) seekTo(Math.min(duration, Math.max(0, position + offset)));
  };
  const webSeek = Platform.OS === "web" ? {
    "aria-valuemin": canSeek ? 0 : undefined,
    "aria-valuemax": canSeek ? Math.round(duration) : undefined,
    "aria-valuenow": canSeek ? Math.round(position) : undefined,
    "aria-valuetext": canSeek ? formatTime(position) + " of " + formatTime(duration) : "Duration unavailable",
    onKeyDown: (event: Parameters<NonNullable<PressableProps["onKeyDown"]>>[0]) => {
      if (!canSeek) return;
      const key = "key" in event ? event.key : undefined;
      if (key === "ArrowRight" || key === "ArrowUp") move(15);
      else if (key === "ArrowLeft" || key === "ArrowDown") move(-15);
      else if (key === "Home") seekTo(0);
      else if (key === "End") seekTo(duration);
      else return;
      event.preventDefault();
    },
  } : undefined;
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={styles.wrap}>
      <PlayerCard episode={current} />

      <View style={[styles.timeline, { backgroundColor: c.card, borderColor: c.border }]}>
        <View style={styles.times}>
          <Text style={[styles.kicker, { color: c.accent }]}>PLAYBACK</Text>
          <Text style={[styles.time, { color: c.muted }]}>{canSeek ? formatTime(duration) + " total" : "Duration unavailable"}</Text>
        </View>
        <Pressable
          {...webSeek}
          disabled={!canSeek}
          onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
          onPress={(e) => {
            if (!canSeek || barWidth <= 0) return;
            // RN Web provides the pointer offset through the underlying mouse event.
            const event = e.nativeEvent as typeof e.nativeEvent & { offsetX?: number };
            const x = Platform.OS === "web" ? event.offsetX : event.locationX;
            if (typeof x === "number" && Number.isFinite(x)) seekTo(positionFromTap(x, barWidth, duration));
          }}
          style={styles.seek}
          accessibilityRole="adjustable"
          accessibilityLabel="Playback position"
          accessibilityState={{ disabled: !canSeek }}
          accessibilityValue={canSeek ? {
            min: 0, max: Math.round(duration), now: Math.round(position),
            text: formatTime(position) + " of " + formatTime(duration),
          } : { text: "Duration unavailable" }}
          accessibilityActions={canSeek ? [{ name: "increment" }, { name: "decrement" }] : []}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === "increment") move(15);
            if (event.nativeEvent.actionName === "decrement") move(-15);
          }}
        >
          <View pointerEvents="none" style={[styles.track, { backgroundColor: c.border }]}>
            <View style={[styles.fill, { width: `${fraction * 100}%`, backgroundColor: c.accent }]} />
          </View>
        </Pressable>
        <View style={styles.times}>
          <Text style={[styles.time, { color: c.muted }]}>{formatTime(position)}</Text>
          <Text style={[styles.time, { color: c.muted }]}>{canSeek ? "-" + formatTime(duration - position) : "—"}</Text>
        </View>
      </View>

      <View style={styles.row}>
        <Pressable onPress={() => setRate(nextSpeed(rate))} style={({ pressed }) => [styles.chip, { borderColor: c.border, opacity: pressed ? 0.72 : 1 }]} accessibilityRole="button" accessibilityLabel={`Playback speed ${rate}x`}>
          <Text style={[styles.chipText, { color: c.text }]}>{rate}x</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            stop();
            router.back();
          }}
          style={({ pressed }) => [styles.chip, { borderColor: c.border, opacity: pressed ? 0.72 : 1 }]}
          accessibilityRole="button"
          accessibilityLabel="Stop playback"
        >
          <Text style={[styles.chipText, { color: c.text }]}>Stop</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, paddingBottom: 36, gap: 12 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  emptyText: { textAlign: "center" },
  timeline: { borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12 },
  kicker: { fontWeight: "700", letterSpacing: 1.4, fontSize: 11 },
  seek: { minHeight: 48, justifyContent: "center" },
  track: { height: 8, borderRadius: 4, overflow: "hidden" },
  fill: { height: "100%" },
  times: { flexDirection: "row", justifyContent: "space-between", gap: 8, flexWrap: "wrap" },
  time: { fontSize: 12, fontVariant: ["tabular-nums"] },
  row: { flexDirection: "row", justifyContent: "center", gap: 12, marginTop: 4, flexWrap: "wrap" },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8, minWidth: 76, minHeight: 48, alignItems: "center", justifyContent: "center" },
  chipText: { fontWeight: "700" },
});
