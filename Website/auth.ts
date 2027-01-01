import NextAuth from "next-auth";
import { cookies } from "next/headers";
import Google from "next-auth/providers/google";
import authConfig from "@/auth.config";
import { sql } from "@/lib/db";
import { verifiedGoogleEmail } from "@/lib/auth";
import { googleUser, sessionState } from "@/lib/account-settings";
import { SIGNUP_COOKIE, SIGNUP_COOKIE_PATH, applySignupChoice } from "@/lib/email-list";
import { sanitizeError } from "@/lib/errors";
import { adoptGoogleAvatar } from "@/lib/google-avatar";

// The email box on the sign-up page (components/LoginForm.tsx). Read once, then
// cleared so it can't apply to the next person on a shared computer. A failure
// here never stops a sign-in.
async function saveSignupEmailChoice(email: string): Promise<void> {
  try {
    const jar = await cookies();
    const choice = jar.get(SIGNUP_COOKIE)?.value;
    if (choice === undefined) return;
    jar.delete({ name: SIGNUP_COOKIE, path: SIGNUP_COOKIE_PATH });
    await applySignupChoice(sql, email, choice);
  } catch (error) {
    sanitizeError(error, "sign-up email choice");
  }
}

export const { handlers, auth } = NextAuth({
  ...authConfig,
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    }),
  ],
  callbacks: {
    ...authConfig.callbacks,
    signIn({ account, profile }) {
      return account?.provider !== "google" || verifiedGoogleEmail(profile) !== null;
    },
    async jwt({ token, user, account, profile }) {
      if (account?.provider === "google") {
        const email = verifiedGoogleEmail(profile);
        if (!email) throw new Error("Google email was not verified");
        const user = await googleUser(sql, email, account.providerAccountId || null);
        token.sub = user.id;
        await adoptGoogleAvatar(user.id, profile?.picture);
        await saveSignupEmailChoice(user.email);
        token.email = user.email;
        token.role = user.role;
        token.signedInAt = Date.now();
        return token;
      }
      if (user) token.role = (user as { role: string }).role;
      // Every later visit: "log out everywhere" ends this sign-in, and an email
      // changed on another device is picked up here.
      if (token.sub) {
        try {
          const now = await sessionState(sql, token.sub, token.signedInAt);
          if (now?.ended) return null;
          if (now) token.email = now.email;
        } catch (error) {
          sanitizeError(error, "sign-in check");
        }
      }
      return token;
    },
  },
});
