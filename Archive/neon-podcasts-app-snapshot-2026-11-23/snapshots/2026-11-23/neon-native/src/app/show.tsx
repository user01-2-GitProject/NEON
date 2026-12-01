import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { fetchShow } from "../lib/rss";
import { isPlayed } from "../lib/progress";
import type { Show } from "../lib/types";
import { formatTime, usePlayer } from "../player/PlayerProvider";
import { colors } from "../ui/theme";

export default function ShowScreen() {
  const { url } = useLocalSearchParams<{ url: string }>();
  const player = usePlayer();
  const [show, setShow] = useState<Show | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!url) return;
    setLoading(true);
    try {
      setShow(await fetchShow(url));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    const timer = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  if (!show) {
    return (
      <View style={styles.center}>
        {loading ? <ActivityIndicator color={colors.neon} /> : <Text style={styles.error}>{error}</Text>}
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: show.title }} />
      <FlatList
        data={show.episodes}
        keyExtractor={(e) => e.id}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={colors.neon} />}
        ListHeaderComponent={<Text style={styles.desc}>{show.description}</Text>}
        ListEmptyComponent={<Text style={styles.empty}>No published episodes yet.</Text>}
        renderItem={({ item }) => {
          const isCurrent = player.current?.episode.id === item.id;
          const saved = player.progress[item.id];
          const duration = saved?.duration || item.durationSeconds || 0;
          const progressLabel = saved
            ? isPlayed(saved, item.durationSeconds || 0)
              ? "Played"
              : duration > 0 && saved.position > 0
                ? `${formatTime(Math.max(0, duration - saved.position))} left`
                : null
            : null;
          return (
            <Pressable
              style={[styles.card, isCurrent && styles.cardActive]}
              onPress={() => (isCurrent ? player.toggle() : player.play(item, show))}
              accessibilityLabel={`${isCurrent && player.playing ? "Pause" : "Play"} ${item.title}`}
            >
              <Text style={styles.title}>
                {isCurrent && player.playing ? "❚❚  " : "▶  "}
                {item.title}
              </Text>
              <Text style={styles.meta}>
                {new Date(item.publishedAt).toLocaleDateString()}
                {item.durationSeconds != null ? ` · ${formatTime(item.durationSeconds)}` : ""}
                {progressLabel ? ` · ${progressLabel}` : ""}
              </Text>
              {item.notes ? (
                <Text style={styles.notes} numberOfLines={3}>
                  {item.notes}
                </Text>
              ) : null}
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  desc: { color: colors.muted, marginBottom: 16 },
  card: { backgroundColor: colors.card, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: colors.border },
  cardActive: { borderColor: colors.neon },
  title: { color: colors.text, fontSize: 16, fontWeight: "700" },
  meta: { color: colors.muted, fontSize: 12, marginTop: 4 },
  notes: { color: colors.text, opacity: 0.8, marginTop: 8 },
  error: { color: colors.danger, textAlign: "center" },
  empty: { color: colors.muted, textAlign: "center", marginTop: 40 },
});
