"use client";

import Link from "next/link";
import { signIn } from "next-auth/react";

// One form for both doors: signing in with Google makes the account the first
// time, so "sign up" and "sign in" are the same click with different words.
export default function LoginForm({ error, next, signup = false }: { error?: string; registered?: boolean; next?: string; signup?: boolean }) {
  const destination = next?.startsWith("/") && !next.startsWith("//") ? next : signup ? "/shows/new" : "/";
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
            ? "Type an idea, get your own podcast. Free accounts get 1 show and 3 episodes."
            : "Welcome back. New here? Signing in makes your free account."}
        </p>
        {message ? <p className="error" role="alert">{message}</p> : null}
        <button type="button" autoFocus onClick={() => signIn("google", { redirectTo: destination })}>
          {signup ? "Sign up with Google" : "Sign in with Google"}
        </button>
        {signup ? (
          <div className="signup-plans">
            <div className="signup-plan">
              <strong>Free</strong>
              <span>1 show, 3 episodes</span>
            </div>
            <div className="signup-plan">
              <strong>NEON Glow, $4.99/mo</strong>
              <span>3 shows, 2 new episodes a day. In the Android app now; on the web soon.</span>
            </div>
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
