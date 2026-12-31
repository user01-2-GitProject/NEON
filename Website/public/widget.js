/*!
 * NEON site widget: one line puts a small player on every page of a website.
 *
 *   <script async src="https://needlesslyengineeredonlinenetwork.com/widget.js"
 *     data-show="SHOW ID" data-position="bottom-right" data-size="compact"></script>
 *
 * What it plays: data-show (always its newest episode), data-episode, or data-station.
 * data-position: bottom-right, bottom-left, top-right, top-left, or bar (along the bottom).
 * data-size: compact or expanded. data-width: 280 to 480, for a corner.
 *
 * It waits until the page has finished loading, adds one frame, and touches
 * nothing else. Anything that goes wrong leaves the page as it was. It moves
 * out of the way of the page's own fixed bars and buttons.
 *
 * What it remembers stays in the visitor's browser, on this website only:
 * while the tab is open, the episode, the second, and whether they opened or
 * closed it; between visits, only the corner they put it in.
 * Nothing is sent anywhere.
 */
(function () {
  "use strict";
  try {
    var script = document.currentScript;
    if (!script || window.__neonWidget) return;
    var data = function (name) { return (script.getAttribute("data-" + name) || "").toLowerCase(); };
    var kind = script.hasAttribute("data-station") ? "live" : data("episode") ? "episode" : "show";
    var id = kind === "live" ? "station" : data(kind);
    if (kind !== "live" && !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return;
    window.__neonWidget = true;

    var origin = new URL(script.src).origin;
    var CORNERS = ["bottom-right", "bottom-left", "top-right", "top-left"];
    var bar = data("position") === "bar";
    var expanded = data("size") === "expanded";
    var width = Math.max(280, Math.min(480, parseInt(data("width"), 10) || 340));
    var preview = script.hasAttribute("data-preview");

    // Two notes: this visit (sessionStorage) and between visits (localStorage).
    var note = function (store, key) {
      var it = {};
      try { it = (!preview && JSON.parse(window[store].getItem(key))) || {}; } catch (e) { /* storage is off */ }
      return {
        it: it,
        save: function (change) {
          for (var k in change) it[k] = change[k];
          try { if (!preview) window[store].setItem(key, JSON.stringify(it)); } catch (e) { /* carry on without it */ }
        },
      };
    };
    var visit = note("sessionStorage", "neon-widget-" + id);
    var place = note("localStorage", "neon-widget-place");
    if (visit.it.closed) return;

    var start = function () {
      try {
        var view = document.documentElement;
        var sizes = { bar: [60, 84], corner: [64, 196, 196] };
        var corner = CORNERS.indexOf(place.it.corner) >= 0 ? place.it.corner : CORNERS.indexOf(data("position")) >= 0 ? data("position") : CORNERS[0];
        var open = !bar && (typeof visit.it.open === "boolean" ? visit.it.open : expanded && (preview || (innerWidth >= 640 && innerHeight >= 600)));
        var queue = place.it.queue !== false;
        var ready = false;

        var v = visit.it;
        var query = "?widget=" + (bar ? "bar" : "corner");
        if (v.ep && kind !== "live") query += (kind === "show" ? "&ep=" + encodeURIComponent(v.ep) : "") + "&t=" + Math.floor(v.t || 0);
        if (v.r > 1) query += "&r=" + v.r;
        // Carry on only straight after a page change, never out of the blue later.
        if (v.on && Date.now() - v.at < 30000) query += "&resume=1";

        var host = document.createElement("div");
        host.style.cssText = "all:initial!important";
        var root = host.attachShadow ? host.attachShadow({ mode: "closed" }) : host;
        var style = document.createElement("style");
        style.textContent = "@media print{div{display:none!important}}";
        var box = document.createElement("div");
        var frame = document.createElement("iframe");
        frame.title = "NEON player";
        frame.allow = "autoplay";
        frame.referrerPolicy = "no-referrer";
        frame.src = origin + (kind === "live" ? "/embed/live" : "/embed/" + kind + "/" + id) + query;
        frame.style.cssText = "display:block;width:100%;height:100%;border:0;margin:0;padding:0;color-scheme:normal";
        // The handle lies over the dots the player draws, and moves the whole box.
        var grip = document.createElement("button");
        grip.type = "button";
        box.appendChild(frame);
        root.appendChild(style);
        root.appendChild(box);

        var area = function () {
          var w = bar ? view.clientWidth : Math.min(width, view.clientWidth - 24);
          var h = bar ? sizes.bar[expanded ? 1 : 0] : sizes.corner[open ? (queue ? 2 : 1) : 0];
          return { w: w, h: Math.min(h, innerHeight - 24) };
        };

        // The page's own fixed bars, chat buttons and notices come first. This
        // gives the edge of one lying where the player would be.
        var fixed = function (x, y, w, h, top) {
          var edge = null, wide = Math.ceil(w / 32), high = Math.ceil(h / 32);
          for (var a = 0; a <= wide; a++) for (var b = 0; b <= high; b++) {
            var under = document.elementsFromPoint(x + 1 + ((w - 2) * a) / wide, y + 1 + ((h - 2) * b) / high);
            for (var k = 0; k < under.length && k < 6; k++) {
              for (var n = under[k]; n && n !== host && n !== document.body && n !== view; n = n.parentElement) {
                var p = getComputedStyle(n).position;
                if (p !== "fixed" && p !== "sticky") continue;
                var r = n.getBoundingClientRect();
                // A side column or a whole-screen layer isn't something to stand on.
                if (r.height < innerHeight / 2) edge = edge === null ? (top ? r.bottom : r.top) : top ? Math.max(edge, r.bottom) : Math.min(edge, r.top);
                break;
              }
            }
          }
          return edge;
        };

        var lay = function () {
          var s = area(), top = !bar && corner.indexOf("top") === 0, left = bar || corner.indexOf("left") > 0;
          var gap = bar ? 0 : 12, off = gap;
          for (var i = 0; i < 3; i++) {
            var x = left ? gap : view.clientWidth - gap - s.w;
            var edge = fixed(x, top ? off : innerHeight - off - s.h, s.w, s.h, top);
            if (edge === null) break;
            var next = (top ? edge : innerHeight - edge) + gap;
            if (next <= off) break;
            off = next;
          }
          // Nowhere clear: stay in the corner, where it can be moved or closed.
          if (off + s.h > innerHeight - 12 || off > innerHeight * 0.5) off = gap;
          box.style.cssText = "position:fixed;z-index:2147483000;box-shadow:0 2px 14px rgba(4,14,20,.45);" + (left ? "left:" : "right:") + gap + "px;" + (top ? "top:" : "bottom:") + off + "px;width:" + s.w + "px;height:" + s.h + "px;" + (ready ? "" : "visibility:hidden;");
          grip.setAttribute("aria-label", "Move the player. It's at the " + corner.replace("-", " ") + ". Drag it, or press an arrow key.");
        };

        var move = function (to) {
          var from = box.getBoundingClientRect();
          corner = to;
          place.save({ corner: to });
          lay();
          var now = box.getBoundingClientRect();
          if (box.animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
            box.animate([{ transform: "translate(" + (from.left - now.left) + "px," + (from.top - now.top) + "px)" }, { transform: "none" }], { duration: 180, easing: "ease-out" });
          }
        };
        var drag = null;
        grip.onpointerdown = function (e) {
          if (e.button) return;
          drag = { x: e.clientX, y: e.clientY };
          grip.setPointerCapture(e.pointerId);
          grip.style.cursor = "grabbing";
        };
        grip.onpointermove = function (e) {
          if (drag) box.style.transform = "translate(" + (e.clientX - drag.x) + "px," + (e.clientY - drag.y) + "px)";
        };
        // Let go: the nearest corner takes it. Interrupted: it goes back.
        var drop = function (e) {
          if (!drag) return;
          drag = null;
          grip.style.cursor = "grab";
          var r = box.getBoundingClientRect();
          move(e.type !== "pointerup" ? corner : (r.top + r.height / 2 < innerHeight / 2 ? "top-" : "bottom-") + (r.left + r.width / 2 < view.clientWidth / 2 ? "left" : "right"));
        };
        grip.onpointerup = grip.onpointercancel = grip.onlostpointercapture = drop;
        grip.onkeydown = function (e) {
          var c = corner.split("-");
          if (e.key === "Escape" && drag) return drop(e);
          if (e.key === "ArrowUp") c[0] = "top";
          else if (e.key === "ArrowDown") c[0] = "bottom";
          else if (e.key === "ArrowLeft") c[1] = "left";
          else if (e.key === "ArrowRight") c[1] = "right";
          else return;
          e.preventDefault();
          if (c.join("-") !== corner) move(c.join("-"));
        };
        grip.onfocus = function () { if (grip.matches(":focus-visible")) grip.style.outline = "2px solid #F6E2A4"; };
        grip.onblur = function () { grip.style.outline = "0"; };

        // Room under the page's last line, so the bar never covers a footer.
        var room = null;
        if (bar && getComputedStyle(document.body).display === "block") {
          room = document.createElement("div");
          room.setAttribute("aria-hidden", "true");
          room.style.cssText = "height:" + sizes.bar[expanded ? 1 : 0] + "px;clear:both";
        }

        var again = 0;
        var soon = function () { clearTimeout(again); again = setTimeout(function () { if (!drag) lay(); }, 250); };
        // Something on the page got the keyboard while under the player: bring it into the open.
        var focused = function (e) {
          if (!ready || e.target === host || !e.target.getBoundingClientRect) return;
          var a = e.target.getBoundingClientRect(), b = box.getBoundingClientRect();
          if (a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) e.target.scrollIntoView({ block: "center" });
        };
        // The page is closing: note the exact second, not the last one we were told.
        var leaving = function () {
          if (v.on) visit.save({ t: v.t + ((Date.now() - v.at) / 1000) * (v.r || 1), at: Date.now() });
        };
        var remove = function () {
          removeEventListener("message", hear);
          removeEventListener("resize", soon);
          removeEventListener("scroll", soon);
          removeEventListener("pagehide", leaving);
          document.removeEventListener("focusin", focused);
          clearTimeout(again);
          host.remove();
          if (room) room.remove();
        };
        var say = function () { frame.contentWindow.postMessage({ neon: "open", on: open, queue: queue }, origin); };
        var hear = function (event) {
          if (event.source !== frame.contentWindow || event.origin !== origin || !event.data) return;
          var m = event.data;
          if (m.neon === "ready") {
            ready = heard = true;
            if (m.sizes) sizes = m.sizes;
            if (room) document.body.appendChild(room);
            lay();
            if (!bar) say();
            // Chat buttons and cookie notices often come late.
            [2000, 6000].forEach(function (ms) { setTimeout(soon, ms); });
          } else if (m.neon === "grip" && !bar) {
            grip.style.cssText = "all:initial;position:absolute;cursor:grab;touch-action:none;outline-offset:-2px;left:" + +m.x + "px;top:" + +m.y + "px;width:" + +m.w + "px;height:" + +m.h + "px";
            if (m.w && !grip.parentNode) box.insertBefore(grip, frame.nextSibling);
            if (!m.w) grip.remove();
          } else if (m.neon === "state") {
            visit.save({ ep: String(m.ep), t: Number(m.t) || 0, on: m.on === true, r: Number(m.r) || 1, at: Date.now() });
          } else if ((m.neon === "size" || m.neon === "queue") && !bar) {
            if (m.neon === "size") { open = !open; queue = true; }
            else queue = !queue;
            visit.save({ open: open });
            place.save({ queue: queue });
            lay();
            say();
          } else if (m.neon === "close") {
            visit.save({ closed: true, on: false });
            remove();
          }
        };
        addEventListener("message", hear);
        addEventListener("resize", soon);
        addEventListener("scroll", soon, { passive: true });
        addEventListener("pagehide", leaving);
        document.addEventListener("focusin", focused);
        lay();
        document.body.appendChild(host);
        // No word from the player soon after its frame loads: the show is gone,
        // its players are off, or this site blocks frames. Leave no empty box.
        var heard = false;
        frame.onload = function () { setTimeout(function () { if (!heard) remove(); heard = false; }, 1500); };
        setTimeout(function () { if (!ready) remove(); }, 15000);
      } catch (e) { /* the page matters more than the player */ }
    };
    var soonest = function () { window.requestIdleCallback ? requestIdleCallback(start, { timeout: 3000 }) : setTimeout(start, 200); };
    if (document.readyState === "complete") soonest();
    else addEventListener("load", soonest);
  } catch (e) { /* same */ }
})();
