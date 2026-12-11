import * as SecureStore from "expo-secure-store";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { API_URL, PREVIEW_ENABLED } from "./config";
import { DEMO_TOKEN, isDemoToken, resetDemo } from "./demo";
import * as SignIn from "./sign-in";

const TOKEN_KEY = "neon_api_token";

type AuthState = {
  token: string | null;
  loading: boolean;
  signInWithGoogleIdToken: (idToken: string) => Promise<void>;
  /** Browser sign-in: trade /mobile-connect's one-time code (plus our PKCE verifier) for a token. */
  signInWithBrowserCode: (code: string, verifier: string) => Promise<void>;
  requestEmailCode: (email: string) => Promise<void>;
  signInWithEmailCode: (email: string, code: string) => Promise<void>;
  /** Revokes the token on the server (best effort) and forgets it here. */
  signOut: () => Promise<void>;
  /** Dev/demo builds only (PREVIEW_ENABLED): opens the app on built-in sample data. */
  startPreview: () => Promise<void>;
  /** True when the app runs on preview data rather than a real account. */
  preview: boolean;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    SecureStore.getItemAsync(TOKEN_KEY)
      // A preview session left over from a dev build doesn't carry into a release build.
      .then((stored) => setToken(isDemoToken(stored) && !PREVIEW_ENABLED ? null : stored))
      .catch(() => setToken(null)) // no secure storage (web preview): start signed out
      .finally(() => setLoading(false));
  }, []);

  const keep = useCallback(async (next: SignIn.SignedIn) => {
    await SecureStore.setItemAsync(TOKEN_KEY, next.token, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
    setToken(next.token);
  }, []);

  const signInWithGoogleIdToken = useCallback(
    async (idToken: string) => keep(await SignIn.exchangeGoogleIdToken(API_URL, idToken)),
    [keep],
  );

  const signInWithBrowserCode = useCallback(
    async (code: string, verifier: string) => keep(await SignIn.exchangeBrowserCode(API_URL, code, verifier)),
    [keep],
  );

  const requestEmailCode = useCallback((email: string) => SignIn.requestEmailCode(API_URL, email), []);

  const signInWithEmailCode = useCallback(
    async (email: string, code: string) => keep(await SignIn.verifyEmailCode(API_URL, email, code)),
    [keep],
  );

  const startPreview = useCallback(async () => {
    if (!PREVIEW_ENABLED) return;
    resetDemo();
    // Remembered across restarts where storage exists; the web build just keeps it in memory.
    await SecureStore.setItemAsync(TOKEN_KEY, DEMO_TOKEN).catch(() => {});
    setToken(DEMO_TOKEN);
  }, []);

  const signOut = useCallback(async () => {
    const current = token;
    await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
    setToken(null);
    if (current && !isDemoToken(current)) await SignIn.revokeToken(API_URL, current);
  }, [token]);

  return (
    <AuthContext.Provider value={{ token, loading, signInWithGoogleIdToken, signInWithBrowserCode, requestEmailCode, signInWithEmailCode, signOut, startPreview, preview: isDemoToken(token) }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
