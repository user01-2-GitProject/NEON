export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // This Worker sits on /episodes/* only to add the 5W banner to episode pages.
    // Everything else there (such as /episodes/<id>/edit, "Fix a sentence")
    // belongs to the website, whatever the method: hand it straight over.
    const isEpisodePage = /^\/episodes\/[0-9a-fA-F-]{36}$/.test(url.pathname);
    if (/^\/episodes(\/|$)/.test(url.pathname) && !isEpisodePage) return fetch(request);
    let map; try { map = JSON.parse(env.FEED_TOKENS || "{}"); } catch { map = {}; }
    if (request.method !== "GET" && request.method !== "HEAD")
      return new Response("Method not allowed", {status:405, headers:{Allow:"GET, HEAD"}});
    // 5W episode pages point at the Atlas — Jimmy, 2026-12-23
    if (isEpisodePage) {
      let resp;
      try { resp = await fetch(request); }
      catch(e) { return new Response("Upstream error", {status:502}); }
      const ct = resp.headers.get("Content-Type") || "";
      if (request.method !== "GET" || resp.status !== 200 || !ct.includes("text/html")) return resp;
      let html = await resp.text();
      const is5W = html.includes("5W USA") || html.includes("5W Global");
      if (is5W && !html.includes("needlesslyengineeredonlinenetwork.com/5w") && html.includes("</body>")) {
        const banner = '<div style="background:#183341;color:#F9F2E2;padding:14px 20px;text-align:center;font-family:Georgia,serif;border-top:3px solid #A8895E"><a href="https://www.needlesslyengineeredonlinenetwork.com/5w" style="color:#F9F2E2;text-decoration:underline">Companion: The 5W Global Atlas — today\'s stories on the globe</a></div>';
        html = html.replace("</body>", banner + "</body>");
      }
      const out = new Headers(resp.headers);
      out.delete("Content-Length"); out.delete("Content-Encoding");
      return new Response(html, {status: resp.status, headers: out});
    }
    // Audio proxy: /<slug>/audio/<episode-id>.mp3
    let m = url.pathname.match(/^\/([a-z0-9-]+)\/audio\/([0-9a-fA-F-]{36})\.mp3$/);
    if (m) {
      const token = map[m[1]];
      if (!token) return new Response("Not found", {status:404});
      const origin = "https://www.needlesslyengineeredonlinenetwork.com/api/episodes/" + m[2] + "/audio?feed=" + token;
      const headers = {"User-Agent":"NEON-Public-Feeds/1.0"};
      const range = request.headers.get("Range");
      if (range) headers["Range"] = range;
      if (request.method === "HEAD" && !range) headers["Range"] = "bytes=0-0";
      let resp;
      try { resp = await fetch(origin, {method: "GET", headers}); }
      catch(e) { return new Response("Upstream error", {status:502}); }
      const out = new Headers();
      for (const h of ["Content-Type","Content-Length","Content-Range","Accept-Ranges","ETag","Last-Modified"]) {
        const v = resp.headers.get(h); if (v) out.set(h, v);
      }
      if (!out.get("Content-Type")) out.set("Content-Type","audio/mpeg");
      if (!out.get("Accept-Ranges")) out.set("Accept-Ranges","bytes");
      out.set("Cache-Control","public, max-age=3600");
      let status = resp.status;
      if (request.method === "HEAD" && status === 206) {
        status = 200;
        const cr = out.get("Content-Range");
        const total = cr && cr.split("/")[1];
        if (total && total !== "*") out.set("Content-Length", total);
        out.delete("Content-Range");
      }
      return new Response(request.method === "HEAD" ? null : resp.body, {status, headers: out});
    }
    // Feed proxy: /<slug>/feed.xml
    m = url.pathname.match(/^\/([a-z0-9-]+)\/feed\.xml$/);
    if (!m) return new Response("Not found", {status:404});
    const slug = m[1]; const token = map[slug];
    if (!token) return new Response("Not found", {status:404});
    const clean = "https://www.needlesslyengineeredonlinenetwork.com/" + slug + "/feed.xml";
    const origin = "https://www.needlesslyengineeredonlinenetwork.com/feed/" + token;
    let resp;
    try {
      resp = await fetch(origin, {headers:{"User-Agent":"NEON-Public-Feeds/1.0","Accept":"application/rss+xml, application/xml"}, cf:{cacheTtl:60, cacheEverything:true}});
    } catch(e) { return new Response("Upstream error", {status:502}); }
    let body = await resp.text();
    // Rewrite token-gated enclosures to clean audio proxy URLs first
    const encRe = new RegExp("https://www\\.needlesslyengineeredonlinenetwork\\.com/api/episodes/([0-9a-fA-F-]{36})/audio\\?feed=" + token, "g");
    body = body.replace(encRe, "https://www.needlesslyengineeredonlinenetwork.com/" + slug + "/audio/$1.mp3");
    body = body.split(origin).join(clean);
    body = body.split("https://needlesslyengineeredonlinenetwork.com/feed/" + token).join(clean);
    body = body.split("/feed/" + token).join("/" + slug + "/feed.xml");
    body = body.split(token).join(slug);
    // Apple metadata normalization (channel head only; items untouched) — 2026-12-22
    const CATS = {
      "political-coffee-break": '<itunes:category text="News"><itunes:category text="Politics" /></itunes:category>',
      "sports-card-trends": '<itunes:category text="Sports" />',
      "5w-usa": '<itunes:category text="News" />',
      "5w-global": '<itunes:category text="News" />',
      "booked-and-cooked": '<itunes:category text="True Crime" />',
      "you-play-to-win-the-game": '<itunes:category text="Sports" />',
      "the-prompt-desk": '<itunes:category text="Technology" />'
    };
    if (resp.status === 200 && CATS[slug] && body.includes("<channel")) {
      const itemAt = body.indexOf("<item>");
      const cut = itemAt === -1 ? body.indexOf("</channel>") : itemAt;
      if (cut > 0) {
        let head = body.slice(0, cut);
        const tail = body.slice(cut);
        const OWNER = "<itunes:owner><itunes:name>NEON</itunes:name><itunes:email>jimmy@needlesslyengineeredonlinenetwork.com</itunes:email></itunes:owner>";
        if (/<itunes:author>[\s\S]*?<\/itunes:author>/.test(head))
          head = head.replace(/<itunes:author>[\s\S]*?<\/itunes:author>/, "<itunes:author>NEON</itunes:author>");
        else head += "<itunes:author>NEON</itunes:author>\n";
        if (/<itunes:owner>[\s\S]*?<\/itunes:owner>/.test(head))
          head = head.replace(/<itunes:owner>[\s\S]*?<\/itunes:owner>/, OWNER);
        else head += OWNER + "\n";
        head = head.replace(/<itunes:category\b[^>]*(?:\/>|>[\s\S]*?<\/itunes:category>)\s*/g, "");
        head = head.replace(OWNER, OWNER + "\n" + CATS[slug]);
        const exp = head.match(/<itunes:explicit>([\s\S]*?)<\/itunes:explicit>/);
        if (exp) {
          const val = /true/i.test(exp[1]) ? "true" : "false";
          head = head.replace(/<itunes:explicit>[\s\S]*?<\/itunes:explicit>/, "<itunes:explicit>" + val + "</itunes:explicit>");
        } else head += "<itunes:explicit>false</itunes:explicit>\n";
        if (!/<language>[\s\S]*?<\/language>/.test(head)) head += "<language>en-us</language>\n";
        body = head + tail;
      }
    }
    // Every 5W item description points at the Atlas — Jimmy, 2026-12-23
    if ((slug === "5w-usa" || slug === "5w-global") && resp.status === 200) {
      const ATLAS = "\n\nCompanion: The 5W Global Atlas — https://www.needlesslyengineeredonlinenetwork.com/5w";
      body = body.replace(/<item>([\s\S]*?)<\/item>/g, (whole, inner) => {
        if (inner.includes("Companion: The 5W Global Atlas")) return whole;
        const fixed = inner.replace(/<description>([\s\S]*?)<\/description>/, (d, text) =>
          "<description>" + text + ATLAS + "</description>");
        return "<item>" + fixed + "</item>";
      });
    }
    const headers = {"Content-Type":"application/rss+xml; charset=utf-8","Cache-Control":"public, max-age=60","X-Content-Type-Options":"nosniff"};
    if (request.method === "HEAD") return new Response(null, {status: resp.status, headers});
    return new Response(body, {status: resp.status, headers});
  }
};
