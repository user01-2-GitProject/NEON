import { Asset } from "expo-asset";
import { Platform } from "react-native";
import { setDemoArtUri, setDemoAudioUri } from "./demo";

// Points preview-mode episodes, Live Show turns and show artwork at bundled
// files. Best effort: without them preview shows just lack audio or art.

// The web build serves assets from a site-relative path; make it absolute so it
// isn't mistaken for an API path.
function absolute(uri: string): string {
  if (Platform.OS === "web" && uri.startsWith("/") && typeof window !== "undefined") return `${window.location.origin}${uri}`;
  return uri;
}

function resolve(moduleId: number, set: (uri: string) => void) {
  try {
    const asset = Asset.fromModule(moduleId);
    if (asset.uri) set(absolute(asset.localUri ?? asset.uri));
    asset
      .downloadAsync()
      .then((a) => set(absolute(a.localUri ?? a.uri)))
      .catch(() => {});
  } catch {
    // No asset system (tests).
  }
}

export function loadDemoAssets(): void {
  resolve(require("../assets/demo/preview-chime.wav"), setDemoAudioUri);
  resolve(require("../../shared/brand/neon-letter-n.png"), setDemoArtUri);
}
