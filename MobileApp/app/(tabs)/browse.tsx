import { Link } from "expo-router";
import { useRef, useState } from "react";
import { FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from "react-native";
import { ErrorBanner, ListMessage } from "../../components";
import { OfficialBadge } from "../../components/OfficialBadge";
import { absoluteUrl, api, type BrowseShow } from "../../lib/api";
import { displayFont } from "../../lib/fonts";
import { useTheme } from "../../lib/theme-context";
import { useApi } from "../../lib/useApi";

function searchKey(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function Cover({ url, title }: { url?: string | null; title: string }) {
  const { colors: c } = useTheme();
  const uri = url ? absoluteUrl(url) : undefined;
  const [failedUri, setFailedUri] = useState<string>();
  return (
    <View style={[styles.art, { backgroundColor: c.bg, borderColor: c.border }]} accessible={false}>
      {uri && failedUri !== uri ? (
        <Image source={{ uri }} style={StyleSheet.absoluteFill} onError={() => setFailedUri(uri)} accessible={false} />
      ) : (
        <Text style={[styles.initial, { color: c.heading }]} allowFontScaling={false}>{Array.from(title.trim())[0]?.toUpperCase() || "N"}</Text>
      )}
    </View>
  );
}

export default function Browse() {
  const { data, setData, error, refreshing, refresh, token } = useApi(api.browse);
  const { colors: c } = useTheme();
  const [query, setQuery] = useState("");
  const [followError, setFollowError] = useState<string | null>(null);
  const inFlight = useRef(new Set<string>());
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const words = searchKey(query).trim().split(/\s+/).filter(Boolean);
  const shows = (data ?? []).filter((show) => {
    const haystack = searchKey(show.title + " " + (show.description ?? ""));
    return words.every((word) => haystack.includes(word));
  });

  async function toggleFollow(show: BrowseShow) {
    if (!token || inFlight.current.has(show.id)) return;
    inFlight.current.add(show.id);
    setPending(new Set(inFlight.current));
    setFollowError(null);
    const next = !show.following;
    try {
      if (next) await api.follow(token, show.id);
      else await api.unfollow(token, show.id);
      setData((previous) => previous?.map((s) => s.id === show.id ? { ...s, following: next } : s) ?? null);
    } catch {
      setFollowError("Couldn’t update your follows. Try again.");
    } finally {
      inFlight.current.delete(show.id);
      setPending(new Set(inFlight.current));
    }
  }

  return (
    <FlatList<BrowseShow>
      style={{ backgroundColor: c.bg }}
      contentContainerStyle={styles.list}
      data={shows}
      keyExtractor={(show) => show.id}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.accent} colors={[c.accent]} />}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={[styles.kicker, { color: c.accent }]}>NEON PROGRAM GUIDE</Text>
          <Text accessibilityRole="header" style={[styles.heading, { color: c.heading }]}>Find your next show.</Text>
          <View style={[styles.search, { backgroundColor: c.card, borderColor: c.border }]}>
            <TextInput
              value={query}
              onChangeText={setQuery}
              accessibilityLabel="Search shows"
              placeholder="Search shows"
              placeholderTextColor={c.muted}
              autoCapitalize="none"
              returnKeyType="search"
              style={[styles.input, { color: c.text }]}
            />
            {query ? (
              <Pressable onPress={() => setQuery("")} accessibilityRole="button" accessibilityLabel="Clear search" style={styles.clear}>
                <Text style={[styles.clearText, { color: c.accent }]}>Clear</Text>
              </Pressable>
            ) : null}
          </View>
          {error && data ? <ErrorBanner message="Couldn’t refresh. Showing the last load." onRetry={() => void refresh()} /> : null}
          {followError ? <Text accessibilityRole="alert" style={{ color: c.danger }}>{followError}</Text> : null}
          {data && shows.length > 0 ? (
            <Text style={[styles.count, { color: c.muted }]}>
              {shows.length} {words.length ? (shows.length === 1 ? "match" : "matches") : (shows.length === 1 ? "show" : "shows")}
            </Text>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        <ListMessage
          message={!data ? (error ? "Couldn’t load shows." : "Loading shows…") : words.length ? "No matching shows." : "No shows yet."}
          detail={!data ? (error ?? undefined) : words.length ? "Try a different title or keyword." : "Check back for new releases."}
          onRetry={error && !data ? () => void refresh() : undefined}
        />
      }
      renderItem={({ item }) => {
        const busy = pending.has(item.id);
        const count = item.published_count === 0 ? "No episodes yet" : item.published_count + (item.published_count === 1 ? " episode" : " episodes");
        return (
          <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
            <Link href={{ pathname: "/show/[token]", params: { token: item.rss_token, title: item.title } }} asChild>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={item.title + (item.is_official ? ", NEON official show" : "") + ", " + count}
                style={({ pressed }) => [styles.show, { opacity: pressed ? 0.76 : 1 }]}
              >
                <Cover url={item.image_url} title={item.title} />
                <View style={styles.copy}>
                  <View style={styles.titleRow}>
                    {item.is_official ? <OfficialBadge size={14} /> : null}
                    <Text style={[styles.title, { color: c.heading }]}>{item.title}</Text>
                  </View>
                  {item.description ? <Text style={[styles.description, { color: c.muted }]} numberOfLines={2}>{item.description}</Text> : null}
                  <Text style={[styles.meta, { color: c.muted }]}>{count}</Text>
                </View>
              </Pressable>
            </Link>
            <View style={[styles.actions, { borderTopColor: c.border }]}>
              <Pressable
                onPress={() => void toggleFollow(item)}
                disabled={!token || busy}
                accessibilityRole="button"
                accessibilityLabel={(item.following ? "Unfollow " : "Follow ") + item.title}
                accessibilityState={{ disabled: !token || busy, busy, selected: item.following }}
                style={({ pressed }) => [
                  styles.follow,
                  { borderColor: c.accent, backgroundColor: item.following ? "transparent" : c.accent, opacity: busy || pressed ? 0.7 : 1 },
                ]}
              >
                <Text style={[styles.followText, { color: item.following ? c.accent : c.onAccent }]}>
                  {busy ? "Updating…" : item.following ? "Following" : "Follow"}
                </Text>
              </Pressable>
            </View>
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 24, gap: 10 },
  header: { gap: 9, paddingBottom: 6 },
  kicker: { fontSize: 11, letterSpacing: 1.5, fontWeight: "700" },
  heading: { fontFamily: displayFont, fontSize: 34 },
  search: { minHeight: 48, borderWidth: 1, borderRadius: 10, flexDirection: "row", alignItems: "center", marginTop: 4 },
  input: { flex: 1, minWidth: 0, minHeight: 48, paddingHorizontal: 13, fontSize: 16 },
  clear: { minWidth: 48, minHeight: 48, justifyContent: "center", alignItems: "center", paddingHorizontal: 8 },
  clearText: { fontSize: 13, fontWeight: "600" },
  count: { fontSize: 13, marginTop: 5 },
  card: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12 },
  show: { flexDirection: "row", gap: 12, paddingVertical: 12, alignItems: "flex-start" },
  art: { width: 62, height: 62, borderWidth: 1, borderRadius: 7, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  initial: { fontFamily: displayFont, fontSize: 31 },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  titleRow: { flexDirection: "row", alignItems: "center" },
  title: { fontFamily: displayFont, fontSize: 21, flexShrink: 1 },
  description: { fontSize: 14 },
  meta: { fontSize: 12 },
  actions: { borderTopWidth: StyleSheet.hairlineWidth, flexDirection: "row", justifyContent: "flex-end", paddingVertical: 6 },
  follow: { minWidth: 92, minHeight: 48, maxWidth: "100%", borderWidth: 1, borderRadius: 8, justifyContent: "center", alignItems: "center", paddingHorizontal: 11, paddingVertical: 4 },
  followText: { fontSize: 13, fontWeight: "700", textAlign: "center" },
});
