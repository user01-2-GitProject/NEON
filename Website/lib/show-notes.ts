// Show notes arrive as light markdown. This covers what the generator writes:
// headings, bullet lists, bold and links. Everything stays plain text.
export type NoteBlock =
  | { type: "h"; text: string }
  | { type: "p"; text: string }
  | { type: "ul"; items: string[] };

const inline = (s: string) =>
  s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, "$1 ($2)").replace(/\*\*([^*]+)\*\*/g, "$1").trim();

export function parseShowNotes(notes: string): NoteBlock[] {
  const blocks: NoteBlock[] = [];
  let open = false; // can the next line continue the last paragraph or list?
  // The leading "# Title" repeats the episode title shown above the notes.
  for (const raw of notes.trim().replace(/^# .*(\n|$)/, "").split("\n")) {
    const line = raw.trim();
    const last = blocks[blocks.length - 1];
    const heading = line.match(/^#{1,6}\s+(.*)$/);
    const item = line.match(/^[-*]\s+(.*)$/);
    if (!line) open = false;
    else if (heading) {
      blocks.push({ type: "h", text: inline(heading[1]) });
      open = false;
    } else if (item) {
      if (open && last?.type === "ul") last.items.push(inline(item[1]));
      else blocks.push({ type: "ul", items: [inline(item[1])] });
      open = true;
    } else {
      if (open && last?.type === "p") last.text += ` ${inline(line)}`;
      else blocks.push({ type: "p", text: inline(line) });
      open = true;
    }
  }
  return blocks;
}
