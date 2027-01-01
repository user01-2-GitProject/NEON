import ReportVoice from "@/components/donate/ReportVoice";

/** On an episode: whose voice it is, that they didn't say this, and a way to report it. */
export default function DonatedCredit({ voices, episode }: { voices: { id: string; credit: string | null }[]; episode: string }) {
  if (!voices.length) return null;
  return (
    <section className="panel quick-show vd-panel vd-wide vd-credit" aria-label="Whose voice is this?">
      <h2>Whose voice is this?</h2>
      {voices.map((v) => (
        <div key={v.id}>
          <p>{v.credit ? <><b>{v.credit}</b> donated a voice to this episode.</> : "A NEON member donated a voice to this episode."} It&apos;s read by AI. The person didn&apos;t write or say these words.</p>
          <div className="vd-row">
            <ReportVoice id={v.id} episode={episode} />
            {/* A full load: only that page may use the microphone. */}
            <a className="btn secondary" href="/voices/donate">Donate yours</a>
          </div>
        </div>
      ))}
    </section>
  );
}
