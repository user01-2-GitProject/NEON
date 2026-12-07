// The page and its script. No inline script (CSP: script-src 'self').

export const PAGE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>NEON Secret Drop</title>
<style>
  :root { color-scheme: dark; --bg:#0b0b12; --card:#151522; --line:#2a2a3d; --text:#ececf4; --dim:#9a9ab0; --accent:#39ff9f; --bad:#ff5d73; }
  * { box-sizing: border-box; }
  body { margin:0; min-height:100vh; display:grid; place-items:center; background:var(--bg); color:var(--text); font:16px/1.5 system-ui, sans-serif; }
  main { width:min(560px, 92vw); background:var(--card); border:1px solid var(--line); border-radius:14px; padding:28px; }
  h1 { margin:0 0 4px; font-size:20px; }
  p.sub { margin:0 0 22px; color:var(--dim); font-size:14px; }
  label { display:block; font-size:13px; color:var(--dim); margin:16px 0 6px; }
  input, select, button { width:100%; font:inherit; color:var(--text); background:#0f0f19; border:1px solid var(--line); border-radius:9px; padding:11px 12px; }
  input:focus, select:focus { outline:2px solid var(--accent); outline-offset:-1px; }
  #customRow { display:none; }
  button { margin-top:20px; background:var(--accent); color:#06120c; border:0; font-weight:650; cursor:pointer; }
  button:disabled { opacity:.5; cursor:default; }
  #hint { min-height:20px; font-size:13px; color:var(--dim); margin-top:6px; }
  #msg { min-height:24px; margin-top:16px; font-size:14px; }
  .ok { color:var(--accent); } .bad { color:var(--bad); }
  footer { margin-top:18px; font-size:12px; color:var(--dim); }
</style>
</head>
<body>
<main>
  <h1>NEON Secret Drop</h1>
  <p class="sub">Paste a key, check where it's going, press Enter. Values go straight to their home and are never shown or kept here.</p>
  <form id="f" autocomplete="off">
    <label for="value">Secret value</label>
    <input id="value" type="password" autocomplete="off" spellcheck="false" autocapitalize="off" placeholder="Paste here" autofocus>
    <label for="target">Goes to</label>
    <select id="target"></select>
    <div id="hint"></div>
    <div id="customRow">
      <label for="custom">Secret name</label>
      <input id="custom" spellcheck="false" autocapitalize="characters" placeholder="MY_NEW_KEY">
    </div>
    <button id="save" type="submit">Save secret</button>
  </form>
  <div id="msg" role="status" aria-live="polite"></div>
  <footer id="who"></footer>
</main>
<script src="/app.js"></script>
</body>
</html>`;

export const PAGE_JS = `(() => {
  const $ = (id) => document.getElementById(id);
  const value = $("value"), target = $("target"), hint = $("hint"), msg = $("msg"), save = $("save"), custom = $("custom"), customRow = $("customRow");
  let state = { catalog: [], labels: {}, set: {} };
  let picked = false;
  const SHORT = { github: "GitHub Actions", site: "Website", self: "This vault" };

  function isSet(dest, name) { const l = state.set[dest]; return Array.isArray(l) && l.includes(name); }

  function render(keep) {
    const prev = keep || target.value;
    target.textContent = "";
    for (const dest of Object.keys(state.labels)) {
      const g = document.createElement("optgroup");
      g.label = state.labels[dest];
      for (const s of state.catalog.filter((s) => s.dest === dest)) {
        const o = document.createElement("option");
        o.value = dest + ":" + s.name;
        o.textContent = s.name + "  \u2192 " + SHORT[dest] + (isSet(dest, s.name) ? "  (set, will replace)" : "");
        g.appendChild(o);
      }
      const other = document.createElement("option");
      other.value = dest + ":*";
      other.textContent = "Other name\\u2026  \u2192 " + SHORT[dest];
      g.appendChild(other);
      target.appendChild(g);
    }
    if (prev && [...target.options].some((o) => o.value === prev)) target.value = prev;
    onTarget();
  }

  function onTarget() {
    const [dest, name] = target.value.split(":");
    const s = state.catalog.find((s) => s.dest === dest && s.name === name);
    customRow.style.display = name === "*" ? "block" : "none";
    hint.textContent = s ? s.hint : name === "*" ? "Type an UPPER_SNAKE_CASE name below." : "";
  }

  function guess() {
    if (picked) return;
    const v = value.value.trim();
    const s = state.catalog.find((s) => s.detect && new RegExp(s.detect).test(v));
    if (s) { target.value = s.dest + ":" + s.name; onTarget(); hint.textContent = "Recognised as " + s.name + ". " + s.hint; }
  }

  async function load() {
    const r = await fetch("/api/status", { credentials: "same-origin" });
    if (!r.ok) { msg.className = "bad"; msg.textContent = "Couldn't load (" + r.status + "). Reload to log in again."; return; }
    state = await r.json();
    $("who").textContent = "Signed in as " + state.email + ". " + (Object.values(state.set).some((l) => l === null) ? "Some destinations can't be listed: check the vault's tokens." : "");
    render();
  }

  target.addEventListener("change", () => { picked = true; onTarget(); });
  value.addEventListener("input", guess);

  $("f").addEventListener("submit", async (e) => {
    e.preventDefault();
    const [dest, n] = target.value.split(":");
    const name = n === "*" ? custom.value.trim().toUpperCase() : n;
    if (!value.value.trim()) { msg.className = "bad"; msg.textContent = "Paste a value first."; value.focus(); return; }
    save.disabled = true; msg.className = ""; msg.textContent = "Saving\\u2026";
    try {
      const r = await fetch("/api/secret", {
        method: "POST", credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dest, name, value: value.value }),
      });
      const body = await r.json().catch(() => ({}));
      if (r.ok) {
        value.value = ""; picked = false;
        msg.className = "ok"; msg.textContent = "Saved " + body.name + " to " + body.dest + ".";
        await load();
      } else {
        msg.className = "bad"; msg.textContent = body.error || ("Failed (" + r.status + ")");
      }
    } catch { msg.className = "bad"; msg.textContent = "Network error. Nothing was saved."; }
    save.disabled = false; value.focus();
  });

  load();
})();`;
