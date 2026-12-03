import { Alert, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { WEB_URL } from "../../lib/config";
import { displayFont } from "../../lib/fonts";
import { useTheme } from "../../lib/theme-context";

// Making a show happens in the web wizard for now; this is the app's way in.
export default function Create() {
  const { colors: c } = useTheme();
  function open() {
    void Linking.openURL(`${WEB_URL}/shows/new`).catch(() => Alert.alert("Couldn't open link", "Open it in a browser instead."));
  }
  return (
    <View style={[styles.wrap, { backgroundColor: c.bg }]}>
      <Text style={[styles.title, { color: c.heading, fontFamily: displayFont }]}>Make your own show</Text>
      <Text style={[styles.body, { color: c.muted }]}>The show builder opens in your browser. Sign in there to start.</Text>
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
  button: { paddingHorizontal: 20, paddingVertical: 12, borderRadius: 999, marginTop: 8 },
  buttonText: { fontWeight: "700" },
});
