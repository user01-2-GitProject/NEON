import { useCallback, useEffect, useState } from "react";
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import { fetchShow } from "../lib/rss";
import { loadFeeds, normalizeFeedUrl, saveFeeds } from "../lib/store";
import type { Show } from "../lib/types";
import { colors } from "../ui/theme";

type Row = { feedUrl: string; show: Show | null; error: string | null };

async function fetchRows(): Promise<Row[]> {
  const feeds = await loadFeeds();
  return Promise.all(
    feeds.map(async (feedUrl): Promise<Row> => {
      try {
        return { feedUrl, show: await fetchShow(feedUrl), error: null };
      } catch (e) {
        return { feedUrl, show: null, error: e instanceof Error ? e.message : String(e) };
      }
    }),
  );
}

export default function ShowsScreen() {
  const [rows, setRows] = useState<Row[]>([]);
  const [input, setInput] = useState("");
  const [refreshing, setRefreshing] = useState(true); // initial load is in flight

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setRows(await fetchRows());
    setRefreshing(false);
  }, []);

  useEffect(() => {
    let alive = true;
    fetchRows().then((r) => {
      if (!alive) return;
      setRows(r);
      setRefreshing(false);
    });
    return () => {
      alive = false;
    };
  }, []);

  const add = async () => {
    const url = normalizeFeedUrl(input);
    if (!url) {
      Alert.alert("Not a feed URL", "Paste the show's RSS link from NEON (https://…/feed/…).");
      return;
    }
    try {
      await fetchShow(url); // validate before saving
    } catch (e) {
      Alert.alert("Couldn't load that feed", e instanceof Error ? e.message : String(e));
      return;
    }
    const feeds = await loadFeeds();
    if (!feeds.includes(url)) await saveFeeds([...feeds, url]);
    setInput("");
    refresh();
  };

  const remove = (feedUrl: string) =>
    Alert.alert("Remove show?", feedUrl, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          await saveFeeds((await loadFeeds()).filter((f) => f !== feedUrl));
          refresh();
        },
      },
    ]);

  return (
    <View style={styles.screen}>
      <View style={styles.addRow}>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          placeholder="Paste a show's RSS link"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          onSubmitEditing={add}
        />
        <Pressable style={styles.addBtn} onPress={add} accessibilityLabel="Add show">
          <Text style={styles.addText}>Add</Text>
        </Pressable>
      </View>

      <FlatList
        data={rows}
        keyExtractor={(r) => r.feedUrl}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.neon} />}
        ListEmptyComponent={
          refreshing ? undefined : <Text style={styles.empty}>No shows yet. Add one with its RSS link from the NEON web app.</Text>
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.card}
            onPress={() => item.show && router.push({ pathname: "/show", params: { url: item.feedUrl } })}
            onLongPress={() => remove(item.feedUrl)}
          >
            <Text style={styles.title}>{item.show?.title ?? item.feedUrl}</Text>
            <Text style={item.error ? styles.error : styles.sub} numberOfLines={2}>
              {item.error ?? `${item.show!.episodes.length} episodes · ${item.show!.description}`}
            </Text>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16 },
  addRow: { flexDirection: "row", gap: 8, marginBottom: 16 },
  input: { flex: 1, backgroundColor: colors.card, color: colors.text, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: colors.border },
  addBtn: { backgroundColor: colors.neon, borderRadius: 10, paddingHorizontal: 16, justifyContent: "center" },
  addText: { color: colors.bg, fontWeight: "700" },
  card: { backgroundColor: colors.card, borderRadius: 12, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: colors.border },
  title: { color: colors.text, fontSize: 17, fontWeight: "700" },
  sub: { color: colors.muted, marginTop: 4 },
  error: { color: colors.danger, marginTop: 4 },
  empty: { color: colors.muted, textAlign: "center", marginTop: 40 },
});
