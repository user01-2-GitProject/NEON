"use client";

import { useRouter } from "next/navigation";
import { IDEA_MAX, IDEA_START, saveIdea } from "@/lib/show-idea";

export default function DeskPrompt({ idea }: { idea: string }) {
  const router = useRouter();
  return (
    <details className="desk-prompt">
      <summary>Create a show</summary>
      <form onSubmit={(event) => {
        event.preventDefault();
        const topic = String(new FormData(event.currentTarget).get("topic") ?? "").trim();
        if (!topic) return;
        saveIdea(topic);
        router.push(IDEA_START);
      }}>
        <label>
          Start with this idea or write your own
          <textarea name="topic" defaultValue={idea} required maxLength={IDEA_MAX} rows={3} />
        </label>
        <button className="btn" type="submit">Continue →</button>
      </form>
    </details>
  );
}
