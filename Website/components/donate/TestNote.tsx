const PAGES = [["/voices/donate", "Give a voice"], ["/voices/check", "Let it in, as NEON"], ["/voices/donated", "Use it on a show"]];

/** Only on a test copy: where you are, and the way to the other pages. */
export default function TestNote({ at }: { at: string }) {
  return (
    <div className="vd-test">
      <p>Test copy. Record only a voice you&apos;re happy to test with. Taking it back deletes it here too.</p>
      {/* Full loads: only the first page may use the microphone. */}
      <nav aria-label="Test pages">{PAGES.map(([href, name]) => (href === at ? <b key={href}>{name}</b> : <a key={href} href={href}>{name}</a>))}</nav>
    </div>
  );
}
