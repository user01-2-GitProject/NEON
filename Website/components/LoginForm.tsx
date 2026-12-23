"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { signIn } from "next-auth/react";
import { CONSENT_TEXT, signupCookie } from "@/lib/email-list";
import { PLAN_CAPS, PLAN_NAMES, planPrice } from "@/lib/plans";
import { IDEA_START, savedIdea } from "@/lib/show-idea";

// One form for both doors: signing in with Google makes the account the first
// time, so "sign up" and "sign in" are the same click with different words.
export default function LoginForm({ error, next, signup = false }: { error?: string; registered?: boolean; next?: string; signup?: boolean }) {
  const destination = next?.startsWith("/") && !next.startsWith("//") ? next : signup ? "/shows/new" : "/";
  // They typed an idea on the home page: show it's safe while they sign up.
  const [idea, setIdea] = useState("");
  useEffect(() => { if (next === IDEA_START) setIdea(savedIdea().trim()); }, [next]);
  // Starts empty on purpose: a yes only counts if they tick it themselves.
  const [emailMe, setEmailMe] = useState(false);
  const message = error ? "Sign-in failed. Try again." : "";

  return (
    <div className="container login-wrap">
      <div className="panel">
        <Link href="/" className="login-home" aria-label="NEON, home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/neon-logo-orbit-still.png" alt="" width={56} height={56} />
        </Link>
        <h2>{signup ? "Make your free NEON account" : "Sign in to NEON"}</h2>
        <p className="muted">
          {signup
            ? "Type an idea, get your own podcast. Free accounts get 1 show and 3 episodes a month."
            : "Welcome back. New here? Signing in makes your free account."}
        </p>
        {idea ? <p className="login-idea"><strong>Your idea is saved:</strong> {idea.length > 140 ? `${idea.slice(0, 140)}…` : idea}</p> : null}
        {message ? <p className="error" role="alert">{message}</p> : null}
        {signup ? (
          <label className="signup-email">
            <input type="checkbox" checked={emailMe} onChange={(e) => setEmailMe(e.target.checked)} />
            <span>{CONSENT_TEXT} <span className="muted">Optional. You can leave with one click.</span></span>
          </label>
        ) : null}
        <button type="button" autoFocus onClick={() => {
          document.cookie = signupCookie(signup ? emailMe : null);
          void signIn("google", { redirectTo: destination });
        }}>
          {signup ? "Sign up with Google" : "Sign in with Google"}
        </button>
        <p className="muted login-legal">
          By continuing you agree to the <Link href="/terms">Terms</Link> and <Link href="/privacy">Privacy Policy</Link>.
        </p>
        {signup ? (
          <div className="signup-plans">
            {(["free", "light", "glow"] as const).map((plan) => (
              <div key={plan} className="signup-plan">
                <strong>{PLAN_NAMES[plan]}{plan === "free" ? "" : `, ${planPrice(plan)}`}</strong>
                <span>{PLAN_CAPS[plan].shows} show{PLAN_CAPS[plan].shows === 1 ? "" : "s"}, {PLAN_CAPS[plan].episodesPerMonth} new episodes a month</span>
              </div>
            ))}
          </div>
        ) : null}
        <p className="muted login-switch">
          {signup ? (
            <>Already have an account? <Link href={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`}>Sign in</Link></>
          ) : (
            <>New to NEON? <Link href={`/signup${next ? `?next=${encodeURIComponent(next)}` : ""}`}>Sign up free</Link></>
          )}
        </p>
      </div>
    </div>
  );
}
