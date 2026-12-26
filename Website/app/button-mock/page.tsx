import "../[show]/genre.css";
import { THICK } from "./thick";

const plus = <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round"><path d="M12 3v18M3 12h18" /></svg>;
const ask = <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a8 8 0 01-11.6 7.1L4 20l1-4.6A8 8 0 1121 12z" /><path d="M9.5 9.5a2.5 2.5 0 114 2c-.9.5-1.5 1-1.5 2" /><path d="M12 16.5h.01" /></svg>;

const hide = THICK + `.site-header,.bottom-nav:not(.mock-nav),footer{display:none!important}html{scrollbar-width:none}body{background:var(--navy)!important;margin:0}
.m{font-family:var(--font-body);color:var(--cream);padding:14px}.m h2{margin:0 0 10px;font-size:24px}
.cols{display:flex;gap:16px}.cols>div{flex:1;min-width:0}.m iframe{border:1px solid var(--hairline);border-radius:12px;display:block;width:100%}
.close{display:grid;grid-template-columns:1fr 1fr;gap:16px}.zoom{zoom:3;display:grid;gap:6px;justify-items:start;background:var(--navy);padding:6px}
.zoom .mock-nav{position:static;transform:none;width:auto;max-width:none;margin:0;display:flex;gap:8px;background:none;border:0;height:auto;padding:0}.zoom .bottom-nav-tab{flex:none}`;

function Buttons() {
  return (
    <main className="genre-page browse-page" style={{ minHeight: 0, padding: 0, border: 0 }}>
      <div className="zoom">
        <div className="site-header" style={{ display: "flex", gap: 8 }}><a className="genre-chip">News</a><a className="genre-chip genre-chip-active">All</a></div>
        <a className="genre-chip genre-chip-live genre-chip-off-air">LIVE</a>
        <a className="genre-tag" href="#">Sports</a>
        <a className="browse-grid-listen">Listen</a>
        <button className="btn" type="button">Follow</button>
        <nav className="bottom-nav mock-nav">
          <a className="bottom-nav-tab"><span className="bottom-nav-icon">{ask}</span></a>
          <a className="bottom-nav-tab bottom-nav-create"><span className="bottom-nav-icon">{plus}</span></a>
        </nav>
      </div>
    </main>
  );
}

// Mock only, never merged. ?view=phone | desktop | close
export default async function Mock({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const view = (await searchParams).view ?? "phone";
  return (
    <div className="m">
      <style>{hide.replace(".site-header,", ".site-header:not(.zoom .site-header),")}</style>
      {view === "close" ? (
        <div className="close">
          <div><h2>First mock</h2><div className="thick"><Buttons /></div></div>
          <div><h2>Thinner, gold light</h2><Buttons /></div>
        </div>
      ) : view === "desktop" ? (
        <><h2>First mock</h2><iframe src="/button-mock/screen?look=old" height={510} style={{ zoom: 0.84 }} /><h2 style={{ marginTop: 10 }}>Thinner, gold light</h2><iframe src="/button-mock/screen?look=new" height={510} style={{ zoom: 0.84 }} /></>
      ) : (
        <div className="cols">
          <div><h2>First mock</h2><iframe src="/button-mock/screen?look=old" height={915} /></div>
          <div><h2>Thinner, gold light</h2><iframe src="/button-mock/screen?look=new" height={915} /></div>
        </div>
      )}
    </div>
  );
}
