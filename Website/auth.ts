import NextAuth from "next-auth";
import { cookies } from "next/headers";
import Google from "next-auth/providers/google";
import authConfig from "@/auth.config";
import { sql } from "@/lib/db";
import { roleForEmail, storedRole, verifiedGoogleEmail } from "@/lib/auth";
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
        const role = roleForEmail(email);
        const rows = (await sql`
          insert into users (email, password_hash, role, owner_approved)
          values (${email}, null, ${storedRole(role)}, true)
          on conflict (email) do update set
            password_hash = null,
            role = excluded.role,
            owner_approved = true
          returning id
        `) as { id: string }[];
        token.sub = rows[0].id;
        await adoptGoogleAvatar(rows[0].id, profile?.picture);
        await saveSignupEmailChoice(email);
        token.email = email;
        token.role = role;
        return token;
      }
      if (user) token.role = (user as { role: string }).role;
      return token;
    },
  },
});
