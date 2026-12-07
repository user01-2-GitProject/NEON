import { Alert, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { WEB_URL } from "../../lib/config";
import { displayFont } from "../../lib/fonts";
import { useTheme } from "../../lib/theme-context";

// STUB: the in-app show creator is the next big build (after real sign-in).
// Until then this tab explains that and hands off to the web wizard.
export default function Create() {
  const { colors: c } = useTheme();
  function open() {
    void Linking.openURL(`${WEB_URL}/shows/new`).catch(() => Alert.alert("Couldn't open link", "Open it in a browser instead."));
  }
  return (
    <View style={[styles.wrap, { backgroundColor: c.bg }]}>
      <Text style={[styles.title, { color: c.heading, fontFamily: displayFont }]}>Make your own show</Text>
      <View style={[styles.badge, { borderColor: c.hairline }]} accessibilityLabel="Coming soon">
        <Text style={[styles.badgeText, { color: c.hairline }]}>IN-APP CREATOR COMING SOON</Text>
      </View>
      <Text style={[styles.body, { color: c.muted }]}>
        For now the show builder opens in your browser. Sign in there to start.
      </Text>
      <Pressable onPress={open} style={[styles.button, { backgroundColor: c.accent }]} accessibilityRole="link">
        <Text style={[styles.buttonText, { color: c.onAccent }]}>Open the show builder</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 12 },
  title: { fontSize: 26, fontWeight: "600", textAlign: "center" },
  body: { textAlign: "center" },
  badge: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  badgeText: { fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  button: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 999, marginTop: 8 },
  buttonText: { fontWeight: "700" },
});
