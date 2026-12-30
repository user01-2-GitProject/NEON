/*!
 * NEON site widget: one line puts a small player on every page of a website.
 * It follows one show and always has its newest episode.
 *
 *   <script async src="https://needlesslyengineeredonlinenetwork.com/widget.js"
 *     data-show="SHOW ID" data-position="right" data-size="compact"></script>
 *
 * data-position: bottom (a bar), left or right (a corner). data-size: compact or full.
 *
 * It waits until the page has finished loading, adds one frame, and touches
 * nothing else. Anything that goes wrong leaves the page as it was. While the
 * tab is open it remembers the episode, the second and whether the visitor
 * closed it (sessionStorage, on this website only). Nothing is sent anywhere.
 */
(function () {
  "use strict";
  try {
    var script = document.currentScript;
    if (!script || window.__neonWidget) return;
    var id = (script.getAttribute("data-show") || "").toLowerCase();
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return;
    window.__neonWidget = true;

    var origin = new URL(script.src).origin;
    var position = script.getAttribute("data-position");
    if (position !== "bottom" && position !== "left") position = "right";
    var bar = position === "bottom";
    var full = script.getAttribute("data-size") === "full";
    var key = "neon-widget-" + id;

    var load = function () { try { return JSON.parse(sessionStorage.getItem(key)) || {}; } catch (e) { return {}; } };
    var memory = load();
    var save = function (change) {
      for (var k in change) memory[k] = change[k];
      try { sessionStorage.setItem(key, JSON.stringify(memory)); } catch (e) { /* storage is off: carry on without it */ }
    };
    if (memory.closed) return;

    var start = function () {
      try {
        var open = !bar && (typeof memory.open === "boolean" ? memory.open : full && innerWidth >= 640 && innerHeight >= 600);
        var query = "?widget=" + (bar ? "bar" : "corner");
        if (memory.ep) query += "&ep=" + encodeURIComponent(memory.ep) + "&t=" + (memory.t || 0);
        // Carry on only straight after a page change, never out of the blue later.
        if (memory.on && Date.now() - memory.at < 30000) query += "&resume=1";

        var host = document.createElement("div");
        host.style.cssText = "all:initial!important";
        var root = host.attachShadow ? host.attachShadow({ mode: "closed" }) : host;
        var style = document.createElement("style");
        style.textContent = "@media print{iframe{display:none!important}}";
        var frame = document.createElement("iframe");
        frame.title = "NEON player";
        frame.allow = "autoplay";
        frame.referrerPolicy = "no-referrer";
        frame.src = origin + "/embed/show/" + id + query;
        var size = function () {
          var css = "position:fixed;z-index:2147483000;border:0;margin:0;padding:0;color-scheme:normal;box-shadow:0 2px 14px rgba(4,14,20,.45);";
          if (bar) css += "left:0;right:0;bottom:0;width:100%;height:" + (full ? 84 : 60) + "px;";
          else css += position + ":12px;bottom:12px;width:min(340px,calc(100vw - 24px));height:" + (open ? "min(420px,calc(100vh - 24px))" : "64px") + ";";
          frame.style.cssText = css + (ready ? "" : "visibility:hidden;");
        };
        var ready = false;
        size();
        root.appendChild(style);
        root.appendChild(frame);

        // Room under the page's last line, so the bar never covers a footer.
        var room = null;
        if (bar && getComputedStyle(document.body).display === "block") {
          room = document.createElement("div");
          room.setAttribute("aria-hidden", "true");
          room.style.cssText = "height:" + (full ? 84 : 60) + "px;clear:both";
        }
        var remove = function () {
          removeEventListener("message", hear);
          host.remove();
          if (room) room.remove();
        };
        var say = function () { frame.contentWindow.postMessage({ neon: "open", on: open }, origin); };
        var hear = function (event) {
          if (event.source !== frame.contentWindow || event.origin !== origin || !event.data) return;
          var m = event.data;
          if (m.neon === "ready") {
            ready = true;
            size();
            if (room) document.body.appendChild(room);
            if (!bar) say();
          } else if (m.neon === "state") {
            save({ ep: String(m.ep), t: Number(m.t) || 0, on: m.on === true, at: Date.now() });
          } else if (m.neon === "size" && !bar) {
            open = !open;
            save({ open: open });
            size();
            say();
          } else if (m.neon === "close") {
            save({ closed: true, on: false });
            remove();
          }
        };
        addEventListener("message", hear);
        document.body.appendChild(host);
        // The show is gone, embedding is off, or this site blocks frames.
        setTimeout(function () { if (!ready) remove(); }, 15000);
      } catch (e) { /* the page matters more than the player */ }
    };
    var soon = function () { window.requestIdleCallback ? requestIdleCallback(start, { timeout: 3000 }) : setTimeout(start, 200); };
    if (document.readyState === "complete") soon();
    else addEventListener("load", soon);
  } catch (e) { /* same */ }
})();
