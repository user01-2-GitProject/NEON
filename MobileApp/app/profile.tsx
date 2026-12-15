import { useRouter } from "expo-router";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useAuth } from "../lib/auth";
import { useUserProfile } from "../lib/user-profile";
import { themes } from "../lib/theme";
import { useTheme } from "../lib/theme-context";

// Profile: the page behind the circle. Settings is tucked away at the bottom.
export default function Profile() {
  const { colors: c } = useTheme();
  const { signOut, preview } = useAuth();
  const { user, avatarUri } = useUserProfile();
  const router = useRouter();

  const initial = (user?.display_name ?? user?.email ?? "N").charAt(0).toUpperCase();
  const name = preview ? "Preview mode" : (user?.display_name ?? user?.email ?? "Your NEON profile");

  return (
    <View style={[styles.wrap, { backgroundColor: c.bg }]}>
      <View style={styles.head}>
        <View style={[styles.avatar, { backgroundColor: c.hairline }]}>
          {avatarUri ? (
            <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
          ) : (
            <Text style={styles.avatarText}>{initial}</Text>
          )}
        </View>
        <Text style={[styles.name, { color: c.text }]}>{name}</Text>
        {!preview && user?.username ? (
          <Text style={[styles.username, { color: c.muted }]}>@{user.username}</Text>
        ) : null}
        {preview ? (
          <Text style={[styles.note, { color: c.muted }]}>
            You're looking at sample shows and a pretend live room. Nothing here is saved to a real account.
          </Text>
        ) : null}
      </View>

      <View style={{ flex: 1 }} />

      <Pressable onPress={() => router.push("/plus")} style={[styles.row, { borderTopColor: c.border }]} accessibilityRole="button" accessibilityLabel="NEON Glow">
        <Text style={[styles.rowText, { color: c.text }]}>★  NEON Glow</Text>
        <Text style={[styles.rowText, { color: c.muted }]}>›</Text>
      </Pressable>
      <Pressable onPress={() => router.push("/settings")} style={[styles.row, { borderTopColor: c.border }]} accessibilityRole="button" accessibilityLabel="Settings">
        <Text style={[styles.rowText, { color: c.text }]}>⚙  Settings</Text>
        <Text style={[styles.rowText, { color: c.muted }]}>›</Text>
      </Pressable>
      <Pressable onPress={signOut} style={[styles.row, { borderTopColor: c.border }]} accessibilityRole="button">
        <Text style={[styles.rowText, { color: c.danger }]}>{preview ? "Exit preview" : "Sign out"}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: 16 },
  head: { alignItems: "center", gap: 12, paddingTop: 24 },
  avatar: { width: 96, height: 96, borderRadius: 48, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  avatarImage: { width: 96, height: 96, borderRadius: 48 },
  avatarText: { color: themes.light.bg, fontSize: 36, fontWeight: "800" },
  name: { fontSize: 18, fontWeight: "700" },
  username: { fontSize: 14, fontWeight: "600" },
  note: { textAlign: "center", paddingHorizontal: 24 },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 14, borderTopWidth: StyleSheet.hairlineWidth },
  rowText: { fontSize: 14, fontWeight: "600" },
});
