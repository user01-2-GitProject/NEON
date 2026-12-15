// The fact-check flag shown with an episode when the checker found problems.
// No client code: it renders on the server and inside client lists alike.
import { correctionLabel, type EpisodeCorrection } from "@/lib/corrections";

function FlagIcon() {
  return (
    <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 22V4" />
      <path d="M4 4h12l-2 4 2 4H4" fill="currentColor" fillOpacity="0.25" />
    </svg>
  );
}

/** compact: a one-line pill linking to the episode page (lists, cards). */
export function CorrectionFlag({ corrections, compact, href }: { corrections: EpisodeCorrection[] | null | undefined; compact?: boolean; href?: string }) {
  if (!corrections?.length) return null;
  const count = corrections.length;
  const pill = (
    <span className="correction-pill">
      <FlagIcon />
      Fact check: {count} {count === 1 ? "flag" : "flags"}
    </span>
  );
  if (compact) return href ? <a className="correction-pill-link" href={`${href}#fact-check`}>{pill}</a> : pill;
  return (
    <section className="correction-flag" id="fact-check" aria-labelledby="fact-check-heading">
      <h2 id="fact-check-heading"><FlagIcon /> Fact check flags</h2>
      <p className="correction-intro">
        Our fact checker flagged {count === 1 ? "one part" : `${count} parts`} of this episode. Here is what it found.
      </p>
      <ul>
        {corrections.map((c, i) => (
          <li key={`${c.kind}-${i}`}>
            <strong className={`correction-kind correction-${c.kind}`}>{correctionLabel(c.kind)}</strong>
            {c.said ? <q className="correction-said">{c.said}</q> : null}
            <span className="correction-note">{c.note}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
