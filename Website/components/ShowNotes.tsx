import { parseShowNotes } from "@/lib/show-notes";

export default function ShowNotes({ notes, className }: { notes: string; className?: string }) {
  return (
    <div className={className}>
      {parseShowNotes(notes).map((block, i) =>
        block.type === "h" ? <h3 key={i}>{block.text}</h3>
        : block.type === "p" ? <p key={i}>{block.text}</p>
        : <ul key={i}>{block.items.map((item, j) => <li key={j}>{item}</li>)}</ul>,
      )}
    </div>
  );
}
