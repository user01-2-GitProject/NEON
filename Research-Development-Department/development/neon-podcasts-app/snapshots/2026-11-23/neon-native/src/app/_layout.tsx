import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { MiniPlayer } from "../player/MiniPlayer";
import { PlayerProvider } from "../player/PlayerProvider";
import { colors } from "../ui/theme";

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <PlayerProvider>
        <StatusBar style="light" />
        <View style={{ flex: 1, backgroundColor: colors.bg }}>
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: colors.bg },
              headerTintColor: colors.text,
              contentStyle: { backgroundColor: colors.bg },
            }}
          >
            <Stack.Screen name="index" options={{ title: "NEON" }} />
            <Stack.Screen name="show" options={{ title: "" }} />
          </Stack>
          <MiniPlayer />
        </View>
      </PlayerProvider>
    </SafeAreaProvider>
  );
}
