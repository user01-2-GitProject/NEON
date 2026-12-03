import LiveStation from "@/components/LiveStation";

export const runtime = "nodejs";

export default function LivePage() {
  return (
    <>
      <header className="topbar">
        <h1><span className="brand">NEON</span> Live Station</h1>
      </header>
      <main className="container">
        <h2>Live agent station</h2>
        <p className="muted">Choose a topic, speak or type a turn, and hear the configured agents respond from their seats.</p>
        <LiveStation />
      </main>
    </>
  );
}
