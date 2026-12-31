import { Link } from "expo-router";
import { useCallback } from "react";
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { ErrorBanner, ListMessage } from "../../components";
import { StationCard } from "../../components/StationCard";
import { api, type LiveChannel, type LiveSession } from "../../lib/api";
import { colors } from "../../lib/theme";
import { useApi } from "../../lib/useApi";

// The list route returns metadata only; presence is on each session detail.
type SessionRow = LiveSession & { participant_count: number | null };
// The NEON Live channel isn't in the session list (the server keeps it out),
// so it's fetched on its own and pinned on top.
type Loaded = { channel: LiveChannel | null; sessions: SessionRow[] };

function channelLabel(channel: LiveChannel): string {
  if (channel.mode === "live" || channel.mode === "warming") return "ON AIR";
  if (channel.mode === "off") return "OFF AIR";
  return "Tap to start the hosts";
}

function statusLabel(status: LiveSession["status"]): string {
  if (status === "live") return "LIVE";
  if (status === "scheduled") return "Scheduled";
  return "Ended";
}

export default function LiveSessions() {
  const load = useCallback(async (token: string): Promise<Loaded> => {
    const [channel, sessions] = await Promise.all([
      // Optional: older servers and preview mode have no channel.
      api.getChannel(token).catch(() => null),
      api.listLiveSessions(token),
    ]);
    const rows = await Promise.all(
      sessions.map(async (session) => {
        try {
          const detail = await api.getLiveSession(token, session.id);
          return { ...session, participant_count: detail.participants.length };
        } catch {
          // The count is optional; a failed detail fetch shouldn't hide the row.
          return { ...session, participant_count: null };
        }
      }),
    );
    return { channel: channel?.session_id ? channel : null, sessions: rows };
  }, []);
  const { data, error, refreshing, refresh, token } = useApi(load);

  if (!token) {
    return (
      <View style={styles.screen}>
        <ListMessage message="Sign in to see live sessions." />
      </View>
    );
  }

  return (
    <FlatList<SessionRow>
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={{ padding: 12, gap: 8 }}
      data={data?.sessions ?? []}
      keyExtractor={(session) => session.id}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.accent} />}
      ListHeaderComponent={
        <View style={styles.header}>
          <StationCard />
          {data?.channel ? (
            <View style={[styles.card, styles.channelCard]}>
              <Link href={{ pathname: "/live/[id]", params: { id: data.channel.session_id, title: "NEON Live" } }} asChild>
                <Pressable accessibilityRole="button" accessibilityLabel="Open NEON Live">
                  <Text style={styles.title}>NEON Live · {data.channel.genre_label}</Text>
                  <Text style={styles.meta}>Rex and Nova talk through today&apos;s NEON headlines. Tap, then Listen live.</Text>
                  <View style={styles.metaRow}>
                    <Text style={[styles.tag, data.channel.mode !== "episodes" && data.channel.mode !== "off" && styles.liveTag]}>
                      {channelLabel(data.channel)}
                    </Text>
                    <Text style={styles.meta}>{data.channel.viewers} listening</Text>
                  </View>
                </Pressable>
              </Link>
            </View>
          ) : null}
          <Text style={styles.intro}>Scheduled and live podcasts. Open one to join the room.</Text>
          {error && data && (data.sessions.length > 0 || data.channel) ? (
            <ErrorBanner message="Couldn't refresh. Showing the last load." onRetry={() => void refresh()} />
          ) : null}
        </View>
      }
      ListEmptyComponent={
        <ListMessage
          message={error ? "Couldn't load live sessions." : data ? (data.channel ? "No other live sessions right now." : "No live sessions right now.") : "Loading sessions…"}
          detail={error ?? (data ? "Check back soon." : undefined)}
          onRetry={error ? () => void refresh() : undefined}
        />
      }
      renderItem={({ item: session }) => (
        <View style={styles.card}>
          <Link
            href={{ pathname: "/live/[id]", params: { id: session.id, title: session.title } }}
            asChild
          >
            <Pressable style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={`Open ${session.title}`}>
              <Text style={styles.title} numberOfLines={2}>{session.title}</Text>
              <View style={styles.metaRow}>
                <Text style={[styles.tag, session.status === "live" && styles.liveTag]}>
                  {statusLabel(session.status)}
                </Text>
                <Text style={styles.meta}>{participantLabel(session.participant_count)}</Text>
                <Text style={styles.meta}>· max {session.max_participants}</Text>
              </View>
            </Pressable>
          </Link>
        </View>
      )}
    />
  );
}

function participantLabel(count: number | null): string {
  if (count === null) return "participants —";
  return `${count} participant${count === 1 ? "" : "s"}`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  header: { gap: 6, marginBottom: 4 },
  intro: { color: colors.muted },
  card: { backgroundColor: colors.card, padding: 14, borderRadius: 10 },
  channelCard: { borderWidth: 1, borderColor: colors.accent, gap: 4 },
  title: { color: colors.text, fontWeight: "600", fontSize: 16 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" },
  tag: { color: colors.muted, fontSize: 12, fontWeight: "700" },
  liveTag: { color: colors.accent },
  meta: { color: colors.muted, fontSize: 12 },
});
