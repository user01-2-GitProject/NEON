import { Fragment, type ReactNode } from "react";

// Safe forum text: plain text with line breaks, https links made clickable,
// and **bold**. Never inserts raw HTML, so reader text cannot run scripts.
const URL_RE = /(https?:\/\/[^\s<>"']+)/g;
const BOLD_RE = /(\*\*[^*\n]+\*\*)/g;

function withBold(text: string, key: string): ReactNode[] {
  return text.split(BOLD_RE).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return <strong key={`${key}-b${i}`}>{part.slice(2, -2)}</strong>;
    }
    return <Fragment key={`${key}-t${i}`}>{part}</Fragment>;
  });
}

export default function ForumBody({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_RE)) {
    const index = match.index ?? 0;
    if (index > last) parts.push(...withBold(text.slice(last, index), `p${last}`));
    const raw = match[0];
    const clean = raw.replace(/[.,;:!?)]+$/, "");
    const trail = raw.slice(clean.length);
    parts.push(
      <a key={`a${index}`} href={clean} target="_blank" rel="noopener noreferrer nofollow">
        {clean}
      </a>,
    );
    if (trail) parts.push(<Fragment key={`u${index}`}>{trail}</Fragment>);
    last = index + raw.length;
  }
  if (last < text.length) parts.push(...withBold(text.slice(last), `p${last}`));
  return <p className="forum-body">{parts}</p>;
}
