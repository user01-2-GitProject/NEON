"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { IDEA_MAX, IDEA_START, saveIdea, savedIdea } from "@/lib/show-idea";

const EXAMPLES = ["The stories behind classic video games", "Bedtime stories about space", "One DC history story at a time"];

// The front door: type an idea on the home page, get a show. Making one needs an
// account: visitors are sent to sign up first (middleware.ts), and the idea waits
// for them in this browser.
export default function IdeaBox({ signedIn }: { signedIn: boolean }) {
  const router = useRouter();
  const [idea, setIdea] = useState("");
  useEffect(() => { setIdea((typed) => typed || savedIdea()); }, []);

  return (
    <form
      className="idea-box"
      onSubmit={(e) => {
        e.preventDefault();
        saveIdea(idea);
        router.push(IDEA_START);
      }}
    >
      <label htmlFor="idea">What should your podcast be about?</label>
      <textarea
        id="idea"
        rows={2}
        value={idea}
        maxLength={IDEA_MAX}
        placeholder={EXAMPLES[0]}
        onChange={(e) => setIdea(e.target.value)}
        required
      />
      <button type="submit" className="idea-go">Make my podcast</button>
      {signedIn ? null : (
        <p className="idea-account">
          You need a free account to make a podcast. We&apos;ll keep your idea while you sign up. Already have one?{" "}
          <Link href={`/login?next=${encodeURIComponent(IDEA_START)}`} onClick={() => { if (idea.trim()) saveIdea(idea); }}>Sign in</Link>
        </p>
      )}
      <div className="idea-examples" aria-label="Ideas to try">
        {EXAMPLES.map((example) => (
          <button key={example} type="button" onClick={() => setIdea(example)}>{example}</button>
        ))}
      </div>
    </form>
  );
}
