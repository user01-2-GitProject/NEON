import { useRef } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors } from "../ui/theme";
import { formatTime, usePlayer } from "./PlayerProvider";

export function MiniPlayer() {
  const p = usePlayer();
  const insets = useSafeAreaInsets();
  const trackWidth = useRef(0);
  if (!p.current) return null;

  const progress = p.duration > 0 ? Math.min(1, p.position / p.duration) : 0;

  return (
    <View style={[styles.wrap, { paddingBottom: insets.bottom + 8 }]}>
      <View
        style={styles.track}
        onStartShouldSetResponder={() => true}
        onResponderRelease={(e) => {
          const w = trackWidth.current;
          if (w > 0 && p.duration > 0) p.seekTo((e.nativeEvent.locationX / w) * p.duration);
        }}
        onLayout={(e) => (trackWidth.current = e.nativeEvent.layout.width)}
        accessibilityRole="adjustable"
        accessibilityLabel="Seek"
      >
        <View style={[styles.fill, { width: `${progress * 100}%` }]} />
      </View>

      <Text style={styles.title} numberOfLines={1}>
        {p.current.episode.title}
      </Text>
      <Text style={styles.sub} numberOfLines={1}>
        {p.current.show.title} · {formatTime(p.position)} / {formatTime(p.duration)}
      </Text>

      <View style={styles.controls}>
        <Btn label="−15" onPress={() => p.seekBy(-15)} a11y="Back 15 seconds" />
        <Pressable onPress={p.toggle} style={styles.play} accessibilityLabel={p.playing ? "Pause" : "Play"}>
          {p.buffering ? (
            <ActivityIndicator color={colors.bg} />
          ) : (
            <Text style={styles.playText}>{p.playing ? "❚❚" : "▶"}</Text>
          )}
        </Pressable>
        <Btn label="+30" onPress={() => p.seekBy(30)} a11y="Forward 30 seconds" />
        <Btn label={`${p.speed}×`} onPress={p.cycleSpeed} a11y="Playback speed" />
      </View>
    </View>
  );
}

function Btn({ label, onPress, a11y }: { label: string; onPress: () => void; a11y: string }) {
  return (
    <Pressable onPress={onPress} style={styles.btn} accessibilityLabel={a11y} hitSlop={8}>
      <Text style={styles.btnText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.card, borderTopWidth: 1, borderColor: colors.border, paddingHorizontal: 16, paddingTop: 0 },
  track: { height: 14, justifyContent: "center", marginBottom: 6 },
  fill: { height: 3, backgroundColor: colors.neon, borderRadius: 2 },
  title: { color: colors.text, fontSize: 15, fontWeight: "600" },
  sub: { color: colors.muted, fontSize: 12, marginTop: 2 },
  controls: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 10 },
  btn: { paddingVertical: 8, paddingHorizontal: 12, minWidth: 56, alignItems: "center" },
  btnText: { color: colors.text, fontSize: 15, fontWeight: "600" },
  play: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.neon, alignItems: "center", justifyContent: "center" },
  playText: { color: colors.bg, fontSize: 20, fontWeight: "800" },
});
