/* ==========================================================================
   compare.js — before / after slider, shared by every page
   (admin.js "Before / after" blocks · Layout Studio · Figma-style case pages).

   Markup — static pages write it, AK_CMP.build() makes it:
     <div class="cmp" data-cmp [data-dir="y"] [data-start="50"] [data-hover="1"] [data-fit="cover|contain"]>
       <img class="cmp-a" src="after.webp">    in flow, sets the size
       <img class="cmp-b" src="before.webp">   on top, clipped at the handle
       <span class="cmp-t" data-side="b">Before</span><span class="cmp-t" data-side="a">After</span>   (empty = no label)
     </div>
   The handle (.ak-cmp-ui) is added here, data-ak-transient — page DOM keys never shift.

   Colours follow the page theme (--ca: case accent · UI/UX · AI · 3D · site accent; override with --cmp-acc).
   While a drag is held the before image turns slightly see-through (.cmp.drag) so both line up.
   Drag anywhere (mouse / pen) or the knob (touch; a sideways swipe works too), tap
   to glide there, ← → / ↑ ↓ / Home / End on the knob, double-click = back to start.
   data-hover="1": the split follows the mouse. First time on screen the handle draws
   in and sweeps once so both sides show. Reduced motion: no sweep, no easing.
   Site Edit mode on a static page: handle hidden, split parked at 50% so each half
   (and each label) can be clicked to replace / retype.
   AK_CMP.build(o) · AK_CMP.mount(el) · AK_CMP.scan(root)
   ========================================================================== */
(function () {
  "use strict";
  if (window.AK_CMP) return;
  var RM = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };
  var CSS = [
    ".cmp{--p:50%;position:relative;display:block;margin:0;overflow:hidden;isolation:isolate;touch-action:pan-y;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;cursor:ew-resize;border-radius:inherit;--ca:var(--cmp-acc,var(--k-acci,var(--k-acc,var(--ux-1,var(--ai-1,var(--d3-1,var(--accent,#FF6B5C)))))))}",
    ".cmp[data-dir=y]{cursor:ns-resize}.cmp[data-static]{cursor:inherit}",
    ".cmp>img{display:block;width:100%;height:auto;max-width:none;margin:0;border:0;border-radius:0;pointer-events:none;-webkit-user-drag:none;user-select:none}",
    ".cmp>img.cmp-b{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;clip-path:inset(0 calc(100% - var(--p)) 0 0);transition:opacity .28s ease}",
    ".cmp.drag>img.cmp-b{opacity:.86}",
    ".cmp[data-dir=y]>img.cmp-b{clip-path:inset(0 0 calc(100% - var(--p)) 0)}",
    ".cmp.ld0>img.cmp-a{aspect-ratio:16/10;object-fit:cover}.cmp[data-fit]{width:100%;height:100%}.cmp[data-fit]>img{width:100%;height:100%;object-fit:cover}.cmp[data-fit=contain]>img{object-fit:contain}",
    ".cmp>.cmp-t{position:absolute;z-index:3;top:14px;max-width:calc(50% - 34px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-flex;align-items:center;gap:7px;padding:8px 13px 8px 11px;border-radius:999px;font:700 12px/1 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.12em;text-transform:uppercase;color:#fff;background:rgba(12,12,14,.74);-webkit-backdrop-filter:blur(12px) saturate(1.4);backdrop-filter:blur(12px) saturate(1.4);box-shadow:inset 0 0 0 1px rgba(255,255,255,.28),0 6px 18px -6px rgba(0,0,0,.5);text-shadow:0 1px 1px rgba(0,0,0,.35);pointer-events:none;opacity:1;transition:opacity .35s ease,transform .45s cubic-bezier(.2,.8,.2,1)}",
    ".cmp>.cmp-t::before{content:'';flex:none;width:6px;height:6px;border-radius:50%;background:currentColor;opacity:.55}.cmp>.cmp-t[data-side=a]::before{opacity:1;background:var(--ca);box-shadow:0 0 8px var(--ca)}.cmp>.cmp-t[data-side=a]{box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--ca) 75%,transparent),0 6px 18px -6px rgba(0,0,0,.5)}",
    ".cmp>.cmp-t[data-side=b]{left:14px}.cmp>.cmp-t[data-side=a]{right:14px}",
    ".cmp[data-dir=y]>.cmp-t[data-side=a]{top:auto;bottom:14px;right:auto;left:14px}",
    ".cmp>.cmp-t:empty{display:none}.cmp>.cmp-t[data-off]{opacity:0;transform:scale(.94)}",
    ".ak-cmp-ui{position:absolute;inset:0;z-index:2;pointer-events:none}",
    ".ak-cmp-line{position:absolute;top:0;bottom:0;left:var(--p);width:2px;margin-left:-1px;background:var(--ca);box-shadow:0 0 0 1px rgba(0,0,0,.22),0 0 18px color-mix(in srgb,var(--ca) 55%,transparent);transform:scaleY(0);transition:transform .8s cubic-bezier(.2,.8,.2,1)}",
    ".cmp[data-dir=y] .ak-cmp-line{top:var(--p);bottom:auto;left:0;right:0;width:auto;height:2px;margin:-1px 0 0;transform:scaleX(0)}",
    ".cmp.in .ak-cmp-line{transform:none}",
    ".ak-cmp-knob{position:absolute;left:var(--p);top:50%;width:48px;height:48px;margin:-24px 0 0 -24px;border-radius:50%;display:grid;place-items:center;color:#fff;background:rgba(16,16,18,.36);-webkit-backdrop-filter:blur(14px) saturate(1.5);backdrop-filter:blur(14px) saturate(1.5);box-shadow:inset 0 0 0 2px var(--ca),0 0 0 1px rgba(0,0,0,.2),0 0 22px -4px color-mix(in srgb,var(--ca) 60%,transparent),0 12px 32px -8px rgba(0,0,0,.55);pointer-events:auto;touch-action:none;cursor:grab;outline:none;opacity:0;transform:scale(.55);transition:opacity .5s ease .3s,transform .65s cubic-bezier(.2,1.5,.35,1) .3s,background .25s,box-shadow .25s}",
    ".cmp[data-dir=y] .ak-cmp-knob{left:50%;top:var(--p)}",
    ".cmp.in .ak-cmp-knob{opacity:1;transform:none}.cmp.rdy .ak-cmp-knob{transition-delay:0s}",
    ".ak-cmp-knob svg{width:20px;height:20px;filter:drop-shadow(0 1px 2px rgba(0,0,0,.35))}.cmp[data-dir=y] .ak-cmp-knob svg{transform:rotate(90deg)}",
    ".ak-cmp-knob::after{content:'';position:absolute;inset:0;border-radius:50%;box-shadow:0 0 0 2px var(--ca);opacity:0;pointer-events:none}",
    ".cmp.rdy:not(.touched) .ak-cmp-knob::after{animation:akCmpPing 2.6s ease-out .8s infinite}",
    "@keyframes akCmpPing{0%{opacity:.85;transform:scale(1)}70%,100%{opacity:0;transform:scale(1.8)}}",
    "@media (hover:hover){.cmp:not([data-static]):hover .ak-cmp-knob{transform:scale(1.08);background:color-mix(in srgb,var(--ca) 30%,rgba(16,16,18,.55))}}",
    ".cmp.drag .ak-cmp-knob{transform:scale(.9);background:color-mix(in srgb,var(--ca) 45%,rgba(16,16,18,.6));cursor:grabbing}",
    ".ak-cmp-knob:focus-visible{box-shadow:inset 0 0 0 2px var(--ca),0 0 0 3px #fff,0 0 0 5px var(--ca),0 12px 32px -8px rgba(0,0,0,.55)}",
    ".cmp[data-static] .ak-cmp-knob{pointer-events:none}",
    "body.aks-editing .cmp:not([data-rt]){--p:50%!important;cursor:auto}",
    "body.aks-editing .cmp:not([data-rt])>.ak-cmp-ui{display:none}",
    "body.aks-editing .cmp:not([data-rt])>img,body.aks-editing .cmp:not([data-rt])>.cmp-t{pointer-events:auto}",
    "body.aks-editing .cmp:not([data-rt])>.cmp-t[data-off]{opacity:1;transform:none}",
    "@media (prefers-reduced-motion:reduce){.ak-cmp-line,.ak-cmp-knob,.cmp-t,.cmp>img.cmp-b{transition:none!important}.ak-cmp-knob::after{animation:none!important}}"
  ].join("");
  var ARROWS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 7l-5 5 5 5M15 7l5 5-5 5"/></svg>';
  function css() {
    if (document.getElementById("ak-cmp-css")) return;
    var s = document.createElement("style"); s.id = "ak-cmp-css"; s.setAttribute("data-ak-transient", ""); s.textContent = CSS;
    document.head.appendChild(s);
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function editing(el) { return !el.hasAttribute("data-rt") && document.body.classList.contains("aks-editing"); }
  function ease(x) { return x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }

  function mount(el) {
    if (!el || el.__cmp) return el && el.__cmp;
    css();
    var ui = document.createElement("div");
    ui.className = "ak-cmp-ui"; ui.setAttribute("data-ak-transient", "");
    ui.innerHTML = '<span class="ak-cmp-line"></span><span class="ak-cmp-knob" role="slider" tabindex="0" aria-valuemin="0" aria-valuemax="100">' + ARROWS + "</span>";
    el.appendChild(ui);
    var knob = ui.lastChild, raf = 0, drag = null, cur = 50, target = 50, introRun = false, lock = null;
    var stat = el.hasAttribute("data-static");
    if (stat) knob.removeAttribute("tabindex");
    function dir() { return el.getAttribute("data-dir") === "y" ? "y" : "x"; }
    function start() { var s = parseFloat(el.getAttribute("data-start")); return isNaN(s) ? 50 : clamp(s, 0, 100); }
    function tag(side) { return el.querySelector(':scope > .cmp-t[data-side="' + side + '"]'); }
    function name(side) { var t = tag(side), s = t && t.textContent.trim(); return s || (side === "b" ? "Before" : "After"); }
    function tags(p) {
      var y = dir() === "y", size = y ? el.clientHeight : el.clientWidth, at = size * p / 100;
      var tb = tag("b"), ta = tag("a");
      if (tb) { var eb = y ? tb.offsetTop + tb.offsetHeight : tb.offsetLeft + tb.offsetWidth; flag(tb, at < eb + 10); }
      if (ta) { var sa = y ? ta.offsetTop : ta.offsetLeft; flag(ta, at > sa - 10); }
    }
    function flag(t, off) { if (off !== t.hasAttribute("data-off")) { if (off) t.setAttribute("data-off", ""); else t.removeAttribute("data-off"); } }
    function paint(p) {
      cur = p; el.style.setProperty("--p", p + "%");
      knob.setAttribute("aria-valuenow", String(Math.round(p)));
      knob.setAttribute("aria-valuetext", Math.round(p) + "% " + name("b") + ", " + (100 - Math.round(p)) + "% " + name("a"));
      tags(p);
    }
    function tick() {
      raf = 0;
      var d = target - cur;
      if (Math.abs(d) < .04) { paint(target); return; }
      paint(cur + d * (drag && drag.live ? .45 : .14));
      raf = requestAnimationFrame(tick);
    }
    function to(p, now) {
      target = clamp(p, 0, 100);
      if (now || RM.matches) { if (raf) cancelAnimationFrame(raf); raf = 0; paint(target); return; }
      if (!raf) raf = requestAnimationFrame(tick);
    }
    function pct(e) {
      var r = el.getBoundingClientRect();
      return dir() === "y" ? (e.clientY - r.top) / (r.height || 1) * 100 : (e.clientX - r.left) / (r.width || 1) * 100;
    }
    function touched() { el.classList.add("touched"); }
    knob.setAttribute("aria-label", "Compare " + name("b").toLowerCase() + " and " + name("a").toLowerCase());
    paint(start()); target = cur;

    if (!stat) {
      /* a parent dragged to reorder (admin blocks) must not steal the slide */
      var unlockDrag = function () { if (lock) { lock.setAttribute("draggable", "true"); lock = null; } };
      el.addEventListener("pointerdown", function (e) {
        if (editing(el) || e.button > 0) return;
        var onKnob = knob.contains(e.target);
        var p = el.parentElement && el.parentElement.closest('[draggable="true"]');
        if (p) { lock = p; p.setAttribute("draggable", "false"); }
        drag = { id: e.pointerId, x: e.clientX, y: e.clientY, live: e.pointerType !== "touch" || onKnob };
        if (drag.live) { begin(e); if (!onKnob) to(pct(e)); }
      });
      var begin = function (e) {
        try { el.setPointerCapture(e.pointerId); } catch (x) {}
        el.classList.add("drag"); touched();
      };
      el.addEventListener("pointermove", function (e) {
        if (!drag) {
          if (e.pointerType === "mouse" && el.getAttribute("data-hover") === "1" && !editing(el)) { touched(); to(pct(e)); }
          return;
        }
        if (e.pointerId !== drag.id) return;
        if (!drag.live) {
          var dx = e.clientX - drag.x, dy = e.clientY - drag.y, m = dir() === "y" ? dy : dx, o = dir() === "y" ? dx : dy;
          if (Math.abs(m) < 6 || Math.abs(m) < Math.abs(o)) return;
          drag.live = true; begin(e);
        }
        if (e.cancelable) e.preventDefault();
        to(pct(e));
      });
      var end = function (e) {
        if (!drag || e.pointerId !== drag.id) return;
        if (!drag.live && e.type === "pointerup") { touched(); to(pct(e)); }
        drag = null; el.classList.remove("drag"); unlockDrag();
        try { el.releasePointerCapture(e.pointerId); } catch (x) {}
      };
      el.addEventListener("pointerup", end);
      el.addEventListener("pointercancel", function (e) { if (drag && e.pointerId === drag.id) { drag = null; el.classList.remove("drag"); unlockDrag(); } });
      el.addEventListener("lostpointercapture", function () { if (drag && drag.live) { drag = null; el.classList.remove("drag"); unlockDrag(); } });
      el.addEventListener("pointerleave", function (e) { if (!drag && e.pointerType === "mouse" && el.getAttribute("data-hover") === "1") to(start()); });
      el.addEventListener("dblclick", function () { if (!editing(el)) to(start()); });
      el.addEventListener("dragstart", function (e) { e.preventDefault(); });
      knob.addEventListener("keydown", function (e) {
        var big = e.shiftKey ? 10 : 2, k = e.key, y = dir() === "y", v = null;
        if (k === "ArrowLeft" || (y && k === "ArrowUp")) v = target - big;
        else if (k === "ArrowRight" || (y && k === "ArrowDown")) v = target + big;
        else if (!y && k === "ArrowDown") v = target - big;
        else if (!y && k === "ArrowUp") v = target + big;
        else if (k === "Home") v = 0; else if (k === "End") v = 100;
        else if (k === "Escape" || k === "Enter") v = start();
        if (v == null) return;
        e.preventDefault(); touched(); to(v);
      });
    }

    /* first time on screen: the line draws in, the knob pops, one gentle sweep */
    function intro() {
      if (introRun) return; introRun = true;
      el.classList.add("in");
      setTimeout(function () { el.classList.add("rdy"); }, 950);
      if (RM.matches || stat || editing(el) || el.classList.contains("touched")) return;
      var s = start(), a = clamp(s + 16, 8, 92), b = clamp(s - 16, 8, 92), K = [[0, s], [.34, a], [.72, b], [1, s]], D = 2000, t0 = 0;
      setTimeout(function () {
        if (el.classList.contains("touched")) return;
        requestAnimationFrame(function f(now) {
          if (el.classList.contains("touched") || editing(el)) return;
          if (!t0) t0 = now;
          var t = clamp((now - t0) / D, 0, 1);
          for (var i = 1; i < K.length; i++) if (t <= K[i][0]) { var u = (t - K[i - 1][0]) / (K[i][0] - K[i - 1][0]); paint(K[i - 1][1] + (K[i][1] - K[i - 1][1]) * ease(u)); break; }
          target = cur;
          if (t < 1) requestAnimationFrame(f);
        });
      }, 700);
    }
    /* on screen = IntersectionObserver, with a scroll / resize check as a back-up (some embeds throttle IO) */
    var seen = false, io = null;
    function shown() {
      if (seen) return; seen = true;
      if (io) io.disconnect();
      removeEventListener("scroll", look); removeEventListener("resize", look);
      intro();
    }
    function look() {
      if (seen || !el.isConnected) return;
      var r = el.getBoundingClientRect(), vh = innerHeight || 800, vis = Math.min(r.bottom, vh) - Math.max(r.top, 0);
      if (r.width && r.height && vis >= Math.min(r.height * .35, vh * .45)) shown();
    }
    if (stat) intro();
    else {
      if (window.IntersectionObserver) {
        io = new IntersectionObserver(function (es) {
          es.forEach(function (en) {
            var rb = en.rootBounds, big = rb && en.intersectionRect.height >= rb.height * .45;   // a tall slider (phone screens) never reaches 35%
            if (en.isIntersecting && (en.intersectionRatio >= .35 || big)) shown();
          });
        }, { threshold: [0, .1, .2, .35, .6] });
        io.observe(el);
      }
      addEventListener("scroll", look, { passive: true }); addEventListener("resize", look);
      setTimeout(look, 60); setTimeout(look, 600);
    }
    if (window.ResizeObserver) new ResizeObserver(function () { tags(cur); }).observe(el);
    setTimeout(function () { tags(cur); }, 60);
    [].forEach.call(el.querySelectorAll(":scope > img"), function (im) { if (!im.complete) im.addEventListener("load", function () { tags(cur); }, { once: true }); });
    /* until the after image arrives the box keeps a 16:10 shape (a 0-high lazy image would never load) */
    var A = el.querySelector(":scope > .cmp-a");
    if (A && !(A.complete && A.naturalWidth)) {
      el.classList.add("ld0");
      var ld = function () { el.classList.remove("ld0"); tags(cur); };
      A.addEventListener("load", ld, { once: true }); A.addEventListener("error", ld, { once: true });
    }

    var api = { el: el, set: function (p, now) { to(p, now); }, get: function () { return cur; }, reset: function () { to(start()); } };
    el.__cmp = api;
    return api;
  }

  function build(o) {
    o = o || {};
    var el = document.createElement("div");
    el.className = "cmp"; el.setAttribute("data-cmp", ""); el.setAttribute("data-rt", "");
    if (o.dir === "y") el.setAttribute("data-dir", "y");
    if (o.start != null && o.start !== "") el.setAttribute("data-start", String(o.start));
    if (o.hover) el.setAttribute("data-hover", "1");
    if (o.fit) el.setAttribute("data-fit", o.fit === "contain" ? "contain" : "cover");
    if (o.static) el.setAttribute("data-static", "");
    function img(cls, src, alt) {
      var i = document.createElement("img");
      i.className = cls; i.alt = alt || ""; i.draggable = false; i.decoding = "async";
      i.loading = o.eager ? "eager" : "lazy";
      if (o.onError) i.addEventListener("error", o.onError, { once: true });
      i.src = src || "";
      return i;
    }
    var lb = o.lb == null ? "Before" : String(o.lb), la = o.la == null ? "After" : String(o.la);
    el.appendChild(img("cmp-a", o.after, (o.alt ? o.alt + " \u00b7 " : "") + (la || "After")));
    el.appendChild(img("cmp-b", o.before, (o.alt ? o.alt + " \u00b7 " : "") + (lb || "Before")));
    [["b", lb], ["a", la]].forEach(function (t) {
      var s = document.createElement("span"); s.className = "cmp-t"; s.setAttribute("data-side", t[0]); s.textContent = t[1]; el.appendChild(s);
    });
    mount(el);
    return el;
  }

  function scan(root) { [].forEach.call((root || document).querySelectorAll("[data-cmp]"), function (el) { mount(el); }); }

  window.AK_CMP = { build: build, mount: mount, scan: scan };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { scan(document); });
  else scan(document);
})();
