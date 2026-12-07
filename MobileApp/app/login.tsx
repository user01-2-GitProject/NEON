import * as Google from "expo-auth-session/providers/google";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useAuth } from "../lib/auth";
import {
  API_URL,
  GOOGLE_ANDROID_CLIENT_ID,
  GOOGLE_IOS_CLIENT_ID,
  GOOGLE_WEB_CLIENT_ID,
  PREVIEW_ENABLED,
  PRIVACY_URL,
  TERMS_URL,
} from "../lib/config";
import { EMAIL_RE, browserSignInUrl, codeFromRedirect, createPkce } from "../lib/sign-in";
import { colors } from "../lib/theme";

WebBrowser.maybeCompleteAuthSession();

// Native Google sign-in needs per-platform OAuth client IDs (set at build time).
// Without them the browser sign-in below is the Google way in.
const NATIVE_GOOGLE_READY = Boolean(GOOGLE_IOS_CLIENT_ID || GOOGLE_ANDROID_CLIENT_ID);

type EmailStep = { step: "closed" } | { step: "email" } | { step: "code"; email: string };

export default function Login() {
  const { signInWithGoogleIdToken, signInWithBrowserCode, requestEmailCode, signInWithEmailCode, startPreview } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [emailFlow, setEmailFlow] = useState<EmailStep>({ step: "closed" });
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    iosClientId: GOOGLE_IOS_CLIENT_ID ?? "unset",
    androidClientId: GOOGLE_ANDROID_CLIENT_ID ?? "unset",
    // The hook throws without a web client id on web; "unset" keeps the screen up without it.
    webClientId: GOOGLE_WEB_CLIENT_ID ?? "unset",
  });

  async function run(task: () => Promise<void>) {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign-in failed");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (response?.type !== "success") return;
    const idToken = response.params.id_token;
    if (!idToken) {
      setError("Google did not return an ID token");
      return;
    }
    void run(() => signInWithGoogleIdToken(idToken));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [response, signInWithGoogleIdToken]);

  // Opens the NEON website, where the user signs in with Google and taps
  // "Connect app". The site sends back a one-time code (never a token), which
  // only this app can redeem because only it knows the PKCE verifier.
  async function signInWithBrowser() {
    setError(null);
    const { verifier, challenge } = await createPkce();
    const redirect = Linking.createURL("auth");
    const result = await WebBrowser.openAuthSessionAsync(browserSignInUrl(API_URL, redirect, challenge), redirect);
    if (result.type !== "success") return;
    const oneTimeCode = codeFromRedirect(result.url);
    if (!oneTimeCode) {
      setError("Sign-in didn't finish. Try again.");
      return;
    }
    await run(() => signInWithBrowserCode(oneTimeCode, verifier));
  }

  function sendCode() {
    const address = email.trim().toLowerCase();
    if (!EMAIL_RE.test(address)) {
      setError("Enter a valid email address.");
      return;
    }
    void run(async () => {
      await requestEmailCode(address);
      setCode("");
      setEmailFlow({ step: "code", email: address });
      setNotice(`We sent a 6-digit code to ${address}.`);
    });
  }

  function confirmCode() {
    if (emailFlow.step !== "code") return;
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Enter the 6-digit code from the email.");
      return;
    }
    void run(() => signInWithEmailCode(emailFlow.email, code));
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.logo}>NEON</Text>
      <Text style={styles.tag}>Your shows, in your pocket.</Text>
      {busy ? (
        <ActivityIndicator color={colors.accent} accessibilityLabel="Signing in" />
      ) : emailFlow.step === "closed" ? (
        <>
          <Pressable onPress={() => void signInWithBrowser()} style={styles.btn} accessibilityRole="button">
            <Text style={styles.btnText}>Continue with Google</Text>
          </Pressable>
          <Pressable onPress={() => { setError(null); setEmailFlow({ step: "email" }); }} style={styles.btnOutline} accessibilityRole="button">
            <Text style={styles.btnOutlineText}>Continue with email</Text>
          </Pressable>
          {NATIVE_GOOGLE_READY ? (
            <Pressable
              disabled={!request}
              onPress={() => {
                setError(null);
                void promptAsync();
              }}
              style={[styles.alt, !request && { opacity: 0.5 }]}
              accessibilityRole="button"
            >
              <Text style={styles.altText}>Use native Google sign-in</Text>
            </Pressable>
          ) : null}
          {PREVIEW_ENABLED ? (
            <Pressable onPress={() => void startPreview()} style={styles.alt} accessibilityRole="button" accessibilityLabel="Preview the app without signing in">
              <Text style={styles.altText}>Preview the app without signing in</Text>
            </Pressable>
          ) : null}
        </>
      ) : emailFlow.step === "email" ? (
        <View style={styles.form}>
          <Text style={styles.label}>Your email</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
            accessibilityLabel="Email address"
            style={styles.input}
            onSubmitEditing={sendCode}
          />
          <Pressable onPress={sendCode} style={styles.btn} accessibilityRole="button">
            <Text style={styles.btnText}>Send me a code</Text>
          </Pressable>
          <Text style={styles.hint}>New here? This creates your account. No password needed.</Text>
          <Pressable onPress={() => { setError(null); setEmailFlow({ step: "closed" }); }} style={styles.alt} accessibilityRole="button">
            <Text style={styles.altText}>Back</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.form}>
          <Text style={styles.label}>Code from the email</Text>
          <TextInput
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
            placeholder="123456"
            placeholderTextColor={colors.muted}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            accessibilityLabel="Sign-in code"
            style={[styles.input, styles.codeInput]}
            maxLength={6}
            onSubmitEditing={confirmCode}
          />
          <Pressable onPress={confirmCode} style={styles.btn} accessibilityRole="button">
            <Text style={styles.btnText}>Sign in</Text>
          </Pressable>
          <Pressable onPress={sendCode} style={styles.alt} accessibilityRole="button">
            <Text style={styles.altText}>Send a new code</Text>
          </Pressable>
          <Pressable onPress={() => { setError(null); setNotice(null); setEmailFlow({ step: "email" }); }} style={styles.alt} accessibilityRole="button">
            <Text style={styles.altText}>Use a different email</Text>
          </Pressable>
        </View>
      )}
      {notice ? <Text style={styles.notice}>{notice}</Text> : null}
      {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
      <Text style={styles.legal}>
        By continuing you agree to the{" "}
        <Text style={styles.link} onPress={() => void WebBrowser.openBrowserAsync(TERMS_URL)}>Terms</Text> and{" "}
        <Text style={styles.link} onPress={() => void WebBrowser.openBrowserAsync(PRIVACY_URL)}>Privacy Policy</Text>.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg, padding: 24, gap: 14 },
  logo: { color: colors.accent, fontSize: 48, fontWeight: "900", letterSpacing: 6 },
  tag: { color: colors.muted, marginBottom: 20 },
  form: { width: "100%", maxWidth: 360, alignItems: "stretch", gap: 12 },
  label: { color: colors.text, fontWeight: "600" },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12, color: colors.text, fontSize: 16 },
  codeInput: { fontSize: 24, letterSpacing: 8, textAlign: "center" },
  btn: { backgroundColor: colors.accent, paddingHorizontal: 24, paddingVertical: 14, borderRadius: 10, alignItems: "center", minWidth: 260 },
  btnText: { color: "#000", fontWeight: "700", fontSize: 16 },
  btnOutline: { borderWidth: 1, borderColor: colors.accent, paddingHorizontal: 24, paddingVertical: 14, borderRadius: 10, alignItems: "center", minWidth: 260 },
  btnOutlineText: { color: colors.accent, fontWeight: "700", fontSize: 16 },
  alt: { paddingHorizontal: 16, paddingVertical: 8, alignItems: "center" },
  altText: { color: colors.muted, textDecorationLine: "underline" },
  hint: { color: colors.muted, fontSize: 13, textAlign: "center" },
  notice: { color: colors.text, textAlign: "center" },
  error: { color: colors.danger, textAlign: "center" },
  legal: { color: colors.muted, fontSize: 12, textAlign: "center", marginTop: 16, maxWidth: 320 },
  link: { textDecorationLine: "underline" },
});
