import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { LegalLinks } from "../components";
import { useAuth } from "../lib/auth";
import { API_URL } from "../lib/config";
import { useTheme } from "../lib/theme-context";
import type { ThemePreference } from "../lib/theme";
import { api, apiRequest, type ViewAs } from "../lib/api";
import { useViewAs } from "../lib/view-as";

const THEME_CHOICES: { value: ThemePreference; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

export default function Settings() {
  const { signOut, token, preview } = useAuth();
  const { colors: c, preference, setPreference } = useTheme();
  const [realRole, setRealRole] = useState<string | null>(null);
  const { viewAs, isRealAdmin, setViewAs } = useViewAs(realRole);

  useEffect(() => {
    if (!token) return;
    api.me(token).then((me) => setRealRole(me.realRole ?? me.role)).catch(() => {});
  }, [token]);

  async function chooseView(next: ViewAs) {
    await setViewAs(next);
    if (!token) return;
    // Keep the website's switch in step (best effort).
    apiRequest(token, "/api/me/view-as", { method: "POST", body: JSON.stringify({ viewAs: next }) }).catch(() => {});
  }

  const toggle = (label: string, active: boolean, onPress: () => void) => (
    <Pressable
      key={label}
      onPress={onPress}
      style={[styles.themeBtn, { borderColor: active ? c.accent : c.border, backgroundColor: active ? c.card : "transparent" }]}
      accessibilityRole="button"
      accessibilityLabel={`View as ${label}`}
      accessibilityState={{ selected: active }}
    >
      <Text style={[styles.themeText, { color: active ? c.accent : c.muted }]}>{label}</Text>
    </Pressable>
  );

  function deleteAccount() {
    Alert.alert(
      "Delete account",
      "This permanently deletes your account, keys and follows. If you delete your account, the shows you made stay with NEON, including any cloned voices in them. You won't be able to change or remove them. If you don't want a cloned voice to stay, remove it from its show first. This cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete account",
          style: "destructive",
          onPress: async () => {
            if (!token) return;
            try {
              await apiRequest(token, "/api/me", { method: "DELETE" });
              await signOut();
            } catch (err) {
              Alert.alert("Unable to delete account", err instanceof Error ? err.message : String(err));
            }
          },
        },
      ],
    );
  }

  return (
    <View style={[styles.wrap, { backgroundColor: c.bg }]}>
      {isRealAdmin ? (
        <>
          <Text style={[styles.label, { color: c.muted }]}>Test view</Text>
          <View style={styles.themeRow}>
            {toggle("Admin", viewAs === "admin", () => chooseView("admin"))}
            {toggle("User", viewAs !== "admin", () => chooseView(viewAs === "admin" ? "free" : viewAs))}
          </View>
          {viewAs !== "admin" ? (
            <View style={styles.themeRow}>
              {toggle("Free user", viewAs === "free", () => chooseView("free"))}
              {toggle("Subscriber", viewAs === "subscriber", () => chooseView("subscriber"))}
            </View>
          ) : null}
          <Text style={[styles.section, { color: c.muted, marginTop: 0 }]}>Your real admin role is unchanged.</Text>
        </>
      ) : null}

      <Text style={[styles.label, styles.section, { color: c.muted }]}>Appearance</Text>
      <View style={styles.themeRow}>
        {THEME_CHOICES.map((choice) => {
          const active = preference === choice.value;
          return (
            <Pressable
              key={choice.value}
              onPress={() => setPreference(choice.value)}
              style={[styles.themeBtn, { borderColor: active ? c.accent : c.border, backgroundColor: active ? c.card : "transparent" }]}
              accessibilityRole="button"
              accessibilityLabel={`${choice.label} theme`}
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.themeText, { color: active ? c.accent : c.muted }]}>{choice.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={[styles.label, { color: c.muted }]}>Server</Text>
      <Text style={[styles.value, { color: c.text }]}>{API_URL}</Text>

      <Link href="/about" asChild>
        {/* Flattened: Link asChild hands the style to a DOM node on web, which rejects style arrays. */}
        <Pressable style={StyleSheet.flatten([styles.neutralBtn, { borderColor: c.border }])} accessibilityRole="link" accessibilityLabel="About NEON">
          <Text style={[styles.neutralText, { color: c.text }]}>About NEON</Text>
        </Pressable>
      </Link>

      <Text style={[styles.label, styles.section, { color: c.muted }]}>Legal</Text>
      <LegalLinks />

      <Text style={[styles.label, styles.section, { color: c.muted }]}>Account</Text>
      <Pressable onPress={signOut} style={[styles.btn, { borderColor: c.danger }]} accessibilityRole="button">
        <Text style={[styles.btnText, { color: c.danger }]}>{preview ? "Exit preview" : "Sign out"}</Text>
      </Pressable>
      {/* Preview mode has no account, so there is nothing to delete. */}
      {preview ? null : (
        <Pressable onPress={deleteAccount} style={[styles.btn, { borderColor: c.danger }]} accessibilityRole="button">
          <Text style={[styles.btnText, { color: c.danger }]}>Delete account</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: 16, gap: 8 },
  label: { fontSize: 12, textTransform: "uppercase" },
  value: {},
  section: { marginTop: 16 },
  themeRow: { flexDirection: "row", gap: 8 },
  themeBtn: { flex: 1, borderWidth: 1, paddingVertical: 10, borderRadius: 8, alignItems: "center" },
  themeText: { fontWeight: "700" },
  neutralBtn: { borderWidth: 1, padding: 12, borderRadius: 8, alignItems: "center", marginTop: 16 },
  neutralText: { fontWeight: "700" },
  btn: { borderWidth: 1, padding: 12, borderRadius: 8, alignItems: "center" },
  btnText: { fontWeight: "700" },
});
