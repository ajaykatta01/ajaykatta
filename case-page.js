/* ==========================================================================
   case-page.js — shared runtime for the Figma-style case-study pages (case-*.html)
   Frames + Layers panel + progress, every screens carousel (.stage + its .caps)
   the full-size viewer, every before / after slider ([data-cmp], compare.js) and Free frame videos. Everything it creates is data-ak-transient, so page
   DOM keys never shift. It re-reads the page whenever admin edits add, move,
   hide or remove frames / screens / captions (ak-list-changed, data-aks-hidden),
   so a frame or screen added in Edit works straight away.
   window.AK_CASE_RT.refresh() — re-read now (case-admin.js calls it).
   ========================================================================== */
(function () {
  "use strict";
  var root = document.documentElement, body = document.body, main = document.getElementById("cs");
  if (!main) return;
  function pad(x) { return (x < 10 ? "0" : "") + x; }
  function editing() { return body.classList.contains("aks-editing"); }
  function reduce() { return !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches); }
  function gone(f) { return getComputedStyle(f).display === "none"; }
  var knob = document.getElementById("knob"); if (knob) knob.textContent = root.dataset.theme === "light" ? "\u2600\uFE0F" : "\uD83C\uDF19";

  /* phone-strip rules for pages that shipped without them (switch a web carousel to phones in Edit) + a custom accent's ink */
  (function () {
    var has = !!document.querySelector('link[rel="stylesheet"][href^="case.css"]') || [].some.call(document.querySelectorAll("style"), function (s) { return s.textContent.indexOf(".strip .sl") >= 0; });
    var css = '.cs[data-acc^="#"]{--k-acci:oklch(from var(--k-acc) max(l,.8) c h)}[data-theme="light"] .cs[data-acc^="#"]{--k-acci:oklch(from var(--k-acc) min(l,.5) c h)}';
    if (!has) css +=
      ".stage.strip{aspect-ratio:16/10;outline:1px solid var(--k-ln);background:var(--k-stage) radial-gradient(circle,var(--k-dot) 1px,transparent 1.5px) 0 0/18px 18px}" +
      ".strip .dots{gap:2px;padding:2px 6px}.strip .dot{width:16px;height:14px;position:relative}.strip .dot::after{content:'';position:absolute;left:0;right:0;top:50%;height:44px;transform:translateY(-50%)}.strip .dot span{height:3px}" +
      ".strip .sl{inset:auto;top:10%;left:50%;width:auto;height:80%;aspect-ratio:9/19.5;display:block;opacity:.4;transform:translateX(calc(-50% + var(--o,0) * (100% + 32px))) scale(.9);transition:transform .7s cubic-bezier(.2,.7,.2,1),opacity .5s;pointer-events:auto;cursor:pointer}" +
      ".strip .sl:hover{opacity:.65}.strip .sl.on{opacity:1;transform:translateX(-50%) scale(1);cursor:zoom-in}.strip .sl.far{opacity:0;pointer-events:none}" +
      ".strip .sl img{border-radius:14px;object-fit:cover;background:var(--k-ph1);box-shadow:0 1px 2px rgba(0,0,0,.08),0 18px 40px -18px var(--k-sh)}" +
      ".strip .sl.on img{outline:1.5px solid var(--k-blue);outline-offset:3px}" +
      ".strip .sl::before{content:attr(data-k);position:absolute;left:0;bottom:calc(100% + 9px);font-size:11.5px;font-weight:500;color:var(--k-mu);white-space:nowrap}.strip .sl.on::before{color:var(--k-bink)}" +
      "@container cs (max-width:560px){.stage.strip{aspect-ratio:4/5}.strip .sl{top:9%;height:82%}}@media (prefers-reduced-motion:reduce){.strip .sl{transition:none}}";
    var st = document.createElement("style"); st.setAttribute("data-ak-transient", ""); st.textContent = css; document.head.appendChild(st);
  })();

  /* ---------- frames · layers panel · progress ---------- */
  var list = document.getElementById("lyrList"), nav = document.getElementById("lyr"), rail = document.getElementById("rail"),
      ring = document.getElementById("ring"), pct = document.getElementById("pct"), read = document.getElementById("lyrRead"),
      nx = document.getElementById("lyrNext"), nxT = document.getElementById("lyrNextT"), crumb = document.getElementById("crumb"),
      prog = document.getElementById("prog"), frames = [], rows = [], curKey = null;
  function label(f) { var l = f.querySelector(":scope > .fl > span:nth-child(2)"); return l ? l.textContent.trim() : ""; }
  function step(f) { return label(f).replace(/^\d+\s*/, ""); }
  function buildFrames() {
    var all = [].slice.call(main.querySelectorAll(":scope > [data-frame]"));
    frames = all.filter(function (f) { return !gone(f) && !f.hasAttribute("data-aks-hidden"); });
    all.forEach(function (f) { if (frames.indexOf(f) < 0) f.removeAttribute("id"); });
    frames.forEach(function (f, i) { f.id = "f-" + pad(i + 1); });
    rows.forEach(function (a) { a.remove(); });
    rows = list ? frames.map(function (f) {
      var a = document.createElement("a"); a.className = "ly"; a.href = "#" + f.id; a.setAttribute("data-ak-transient", "");
      a.innerHTML = '<span class="nd"><i></i></span><span class="lt"></span>';
      list.appendChild(a); return a;
    }) : [];
    curKey = null; dims(); spy();
  }
  function spy() {
    if (!frames.length) return;
    var line = innerHeight * .45, ci = 0;
    frames.forEach(function (f, i) { if (f.getBoundingClientRect().top <= line) ci = i; });
    var cur = frames[ci], max = root.scrollHeight - innerHeight,
        p = max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0, end = p > .995;
    if (prog) prog.style.transform = "scaleX(" + p + ")";
    if (ring) ring.style.strokeDashoffset = String(100.5 * (1 - p));
    if (pct) pct.textContent = Math.round(p * 100) + "%";
    if (rail && rows.length > 1 && cur && nav && nav.offsetParent) {
      var fr = cur.getBoundingClientRect(), frac = end ? 1 : Math.min(1, Math.max(0, (line - fr.top) / Math.max(1, fr.height))),
          st = rows[1].offsetTop - rows[0].offsetTop;
      rail.style.height = Math.min((rows.length - 1) * st, ci * st + (ci < rows.length - 1 ? frac * st : 0)) + "px";
    }
    var key = ci + (end ? "e" : "") + "|" + frames.length; if (key === curKey) return; curKey = key;
    frames.forEach(function (f) { f.classList.toggle("on", f === cur); });
    rows.forEach(function (a, i) { a.classList.toggle("on", i === ci && !end); a.classList.toggle("done", i < ci || end); a.querySelector(".lt").textContent = step(frames[i]); });
    if (read) read.textContent = end ? "All " + rows.length + " steps read" : ci + " of " + rows.length + " steps";
    var nf = frames[ci + 1];
    if (nx) { if (nf && !end) { nx.style.display = ""; nx.setAttribute("href", "#" + nf.id); if (nxT) nxT.textContent = step(nf); } else nx.style.display = "none"; }
    if (crumb) crumb.textContent = label(cur);
  }
  function dims() {
    frames.forEach(function (f) { var b = f.querySelector(".fb"), d = b && b.querySelector(":scope > .dmn"); if (d) d.textContent = Math.round(b.offsetWidth) + " \u00d7 " + Math.round(b.offsetHeight); });
  }
  var raf = 0;
  addEventListener("scroll", function () { if (raf) return; raf = requestAnimationFrame(function () { raf = 0; spy(); }); setTimeout(function () { if (raf) { cancelAnimationFrame(raf); raf = 0; spy(); } }, 120); }, { passive: true });
  addEventListener("resize", function () { curKey = null; spy(); });
  if (window.ResizeObserver) new ResizeObserver(function () { dims(); curKey = null; spy(); }).observe(main);

  /* ---------- screens carousels (one per .stage) ---------- */
  var AP = 4500, CARS = [], lb = null, lbCar = null;
  function fit(s) {        // a phone screen takes its own image's shape
    var im = s.querySelector("img"); if (!im) return;
    function set() { if (im.naturalWidth && im.naturalHeight) s.style.aspectRatio = im.naturalWidth + "/" + im.naturalHeight; }
    if (im.complete) set(); else im.addEventListener("load", set, { once: true });
  }
  function Car(stage) {
    var blk = stage.parentElement, hd = blk.querySelector(".sc-h"), capsBox = blk.querySelector(".caps"), dots = stage.querySelector(".dots");
    var c = { stage: stage, idx: 0, tm: 0, hov: false, vis: true, sx: null, noClick: false, sls: [], caps: [], bars: [], N: 0 };
    var scK = hd && hd.querySelector("#scK"), scN = hd && hd.querySelector("#scN"), scT = hd && hd.querySelector("#scT");
    c.alive = function () { return document.contains(stage); };
    c.refresh = function () {
      c.sls = [].slice.call(stage.querySelectorAll(":scope > .sl"));
      c.caps = capsBox ? [].slice.call(capsBox.querySelectorAll(":scope > .cap")) : [];
      c.N = c.sls.length;
      if (scT) scT.textContent = pad(c.N);
      if (dots) {
        dots.innerHTML = "";
        c.sls.forEach(function (s, i) {
          var b = document.createElement("button"); b.type = "button"; b.className = "dot"; b.setAttribute("data-ak-transient", "");
          b.setAttribute("aria-label", "Show " + (s.getAttribute("data-k") || "screen " + (i + 1))); b.innerHTML = "<span><i></i></span>";
          b.addEventListener("click", function () { c.go(i); }); dots.appendChild(b);
        });
        c.bars = [].slice.call(dots.querySelectorAll("i"));
      }
      c.sls.forEach(function (s) {
        s.setAttribute("aria-label", "Open " + (s.getAttribute("data-k") || "screen") + " full size");
        fit(s);
        if (s.__cp) return; s.__cp = 1;
        s.addEventListener("click", function () {
          var j = c.sls.indexOf(s); if (c.noClick || editing() || j < 0) return;
          if (j !== c.idx && stage.classList.contains("strip")) { c.go(j); return; }
          openLb(c, j);
        });
      });
      if (c.idx >= c.N) c.idx = 0;
      c.go(c.idx);
    };
    c.go = function (i) {
      if (!c.N) return;
      c.idx = ((i % c.N) + c.N) % c.N;
      c.sls.forEach(function (s, j) { var on = j === c.idx; s.classList.toggle("on", on); s.style.setProperty("--o", j - c.idx); s.classList.toggle("far", Math.abs(j - c.idx) > 2); s.tabIndex = on ? 0 : -1; s.setAttribute("aria-hidden", on ? "false" : "true"); });
      c.caps.forEach(function (x, j) { x.classList.toggle("on", j === c.idx); });
      if (dots) [].forEach.call(dots.children, function (d, j) { d.setAttribute("aria-current", j === c.idx ? "true" : "false"); });
      if (scK) scK.textContent = c.sls[c.idx].getAttribute("data-k") || "Screen " + (c.idx + 1);
      if (scN) scN.textContent = pad(c.idx + 1);
      if (lb && lbCar === c) fillLb();
      c.schedule();
    };
    c.schedule = function () {
      clearTimeout(c.tm);
      if (!c.alive()) return;
      var play = c.N > 1 && !reduce() && !c.hov && !lb && c.vis && !document.hidden && !editing();
      c.bars.forEach(function (el, i) {
        el.style.transition = "none";
        if (i !== c.idx || !play) { el.style.width = (i < c.idx || (i === c.idx && !play)) ? "100%" : "0%"; return; }
        el.style.width = "0%"; void el.offsetWidth;
        el.style.transition = "width " + AP + "ms linear"; el.style.width = "100%";
      });
      if (play) c.tm = setTimeout(function () { c.go(c.idx + 1); }, AP);
    };
    var pv = blk.querySelector("#scPrev") || stage.querySelector(".gb-p"), nv = stage.querySelector(".gb-n"), op = stage.querySelector(".gb-x");
    if (pv) pv.addEventListener("click", function () { c.go(c.idx - 1); });
    if (nv) nv.addEventListener("click", function () { c.go(c.idx + 1); });
    if (op) op.addEventListener("click", function () { if (!editing()) openLb(c, c.idx); });
    stage.addEventListener("keydown", function (e) {
      if (e.target !== stage) return;
      if (e.key === "ArrowRight") { e.preventDefault(); c.go(c.idx + 1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); c.go(c.idx - 1); }
      else if (e.key === "Enter" && !editing()) openLb(c, c.idx);
    });
    stage.addEventListener("pointerdown", function (e) { c.sx = e.clientX; });
    stage.addEventListener("pointerup", function (e) {
      if (c.sx == null) return; var dx = e.clientX - c.sx; c.sx = null;
      if (Math.abs(dx) > 50) { c.noClick = true; setTimeout(function () { c.noClick = false; }, 50); c.go(c.idx + (dx < 0 ? 1 : -1)); }
    });
    stage.addEventListener("mouseenter", function () { c.hov = true; c.schedule(); });
    stage.addEventListener("mouseleave", function () { c.hov = false; c.schedule(); });
    stage.addEventListener("focusin", function () { c.hov = true; c.schedule(); });
    stage.addEventListener("focusout", function () { c.hov = false; c.schedule(); });
    if (window.IntersectionObserver) new IntersectionObserver(function (es) { c.vis = es[0].isIntersecting; c.schedule(); }, { threshold: .35 }).observe(stage);
    stage.__car = c;
    c.refresh();
    return c;
  }
  function buildCars() {
    CARS = CARS.filter(function (c) { if (c.alive()) return true; clearTimeout(c.tm); return false; });
    [].forEach.call(main.querySelectorAll(".stage"), function (s) { if (s.__car) s.__car.refresh(); else if (!s.closest('[data-fx-lib="1"]')) CARS.push(Car(s)); });
  }
  function scheduleAll() { CARS.forEach(function (c) { c.schedule(); }); }
  document.addEventListener("visibilitychange", scheduleAll);

  /* ---------- full-size viewer ---------- */
  var lbImg, lbN, lbK, lbT, lbX, lpx = null, back = null;
  function openLb(c, i) {
    if (lb) return; lbCar = c; c.idx = i; back = document.activeElement;
    lb = document.createElement("div"); lb.className = "lb"; lb.setAttribute("data-ak-transient", "");
    lb.setAttribute("role", "dialog"); lb.setAttribute("aria-modal", "true"); lb.setAttribute("aria-label", "Screen viewer");
    lb.innerHTML = '<div class="lb-top"><span class="lb-n"></span><span class="lb-t"><b></b> <span></span></span><button type="button" class="lb-x" aria-label="Close">\u2715</button></div>' +
      '<div class="lb-st"><img alt="" draggable="false"><button type="button" class="lb-a lb-p" aria-label="Previous screen">\u2190</button><button type="button" class="lb-a lb-nx" aria-label="Next screen">\u2192</button></div>';
    body.appendChild(lb); root.style.overflow = "hidden";
    lbImg = lb.querySelector("img"); lbN = lb.querySelector(".lb-n"); lbK = lb.querySelector(".lb-t b"); lbT = lb.querySelector(".lb-t span"); lbX = lb.querySelector(".lb-x");
    lbX.addEventListener("click", closeLb);
    lb.querySelector(".lb-p").addEventListener("click", function () { lbCar.go(lbCar.idx - 1); });
    lb.querySelector(".lb-nx").addEventListener("click", function () { lbCar.go(lbCar.idx + 1); });
    var stg = lb.querySelector(".lb-st");
    stg.addEventListener("click", function (e) { if (e.target === stg) closeLb(); });
    stg.addEventListener("pointerdown", function (e) { lpx = e.clientX; });
    stg.addEventListener("pointerup", function (e) { if (lpx == null) return; var dx = e.clientX - lpx; lpx = null; if (Math.abs(dx) > 50) lbCar.go(lbCar.idx + (dx < 0 ? 1 : -1)); });
    c.go(i); lbX.focus();
  }
  function fillLb() {
    var c = lbCar, s = c.sls[c.idx], im = s && s.querySelector("img"), t = c.caps[c.idx] && c.caps[c.idx].querySelector(".cap-t");
    lbImg.src = im ? (im.currentSrc || im.src) : ""; lbImg.alt = im ? im.alt : "";
    lbN.textContent = pad(c.idx + 1) + " / " + pad(c.N); lbK.textContent = s ? s.getAttribute("data-k") || "" : ""; lbT.textContent = t ? "\u00b7 " + t.textContent : "";
  }
  function closeLb() {
    if (!lb) return; lb.remove(); lb = null; root.style.overflow = ""; scheduleAll();
    if (back && back.focus && document.contains(back)) back.focus({ preventScroll: true });
  }
  addEventListener("keydown", function (e) {
    if (!lb) return;
    if (e.key === "Escape") closeLb();
    else if (e.key === "ArrowRight") lbCar.go(lbCar.idx + 1);
    else if (e.key === "ArrowLeft") lbCar.go(lbCar.idx - 1);
  });

  /* ---------- before / after sliders: compare.js, fetched only when one is on screen (hidden frames + the Free frame's
     block library ship one each, so "the page has one" was every case page) ---------- */
  var cmpLoad = 0;
  function buildCmps() {
    if (![].some.call(main.querySelectorAll("[data-cmp]"), function (c) { return c.getClientRects().length > 0; })) return;
    if (window.AK_CMP) { window.AK_CMP.scan(main); return; }
    if (cmpLoad) return; cmpLoad = 1;
    var s = document.createElement("script"); s.src = "compare.js?v=3"; s.async = true; s.setAttribute("data-ak-transient", "");
    s.onload = function () { if (window.AK_CMP) window.AK_CMP.scan(main); };
    document.head.appendChild(s);
  }

  /* ---------- Free frame videos: data-fx-play="1" = muted loop while on screen (no motion when reduced) ---------- */
  var VIO = window.IntersectionObserver ? new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      var v = e.target; if (v.getAttribute("data-fx-play") !== "1" || reduce()) return;
      if (e.isIntersecting) { var p = v.play(); if (p && p.catch) p.catch(function () {}); } else v.pause();
    });
  }, { threshold: .25 }) : null;
  function buildVids() {
    [].forEach.call(main.querySelectorAll("video.fx-vid"), function (v) {
      var auto = v.getAttribute("data-fx-play") === "1" && !reduce();
      if (auto && !v.__fxo) { v.muted = true; v.loop = true; v.playsInline = true; v.controls = false; v.__fxo = 1; if (VIO) VIO.observe(v); }
      else if (!auto && v.__fxo) { v.__fxo = 0; if (VIO) VIO.unobserve(v); v.pause(); v.controls = true; v.loop = false; }
    });
  }

  /* ---------- admin edits: re-read after list changes, hides and Edit on/off ---------- */
  var rt = 0;
  function refresh() { clearTimeout(rt); rt = setTimeout(function () { buildFrames(); buildCars(); buildCmps(); buildVids(); }, 30); }
  document.addEventListener("ak-list-changed", refresh);
  var wasEd = false;
  new MutationObserver(function () { var ed = editing(); if (ed !== wasEd) { wasEd = ed; scheduleAll(); } }).observe(body, { attributes: true, attributeFilter: ["class"] });
  new MutationObserver(refresh).observe(main, { attributes: true, attributeFilter: ["data-aks-hidden"], subtree: true });
  window.AK_CASE_RT = { refresh: refresh };

  buildFrames(); buildCars(); buildCmps(); buildVids();
})();

/* ==== prev / next case studies (was next-case.js) ==== */
/* Previous / Next case-study row inside the Export box (.ex) at the end of a case-study page (case-*.html).
   Order + hidden flags come from portfolio-data.json (ui-ux items, duplicates by title skipped, first wins, wraps round);
   rendered at runtime as data-ak-transient so page DOM keys never shift. */
(function () {
  var CAT = "ui-ux";
  var FALLBACK = [
    { id: "mwcj2026jobly", title: "Jobly", tag: "AI, Job search, Web app", page: "case-jobly.html", cover: "media/ui-ux/jobly-cover.webp?v=3" },
    { id: "mwcm2026motocare", title: "MotoCare", tag: "Roadside assistance", page: "case-motocare.html", cover: "media/ui-ux/motocare-cover.webp?v=2" },
    { id: "mwcf2026fintrack", title: "FinTrack", tag: "Fintech", page: "case-fintrack.html", cover: "media/ui-ux/fintrack-cover.webp?v=2" },
    { id: "mwcw2026coinwave", title: "CoinWave", tag: "Fintech", page: "case-coinwave.html", cover: "media/ui-ux/coinwave-cover.webp?v=2" }
  ];
  var here = (location.pathname.split("/").pop() || "").replace(/\.html$/, "");
  try { var asK = new URLSearchParams(location.search).get("as"); if (asK && /^case-[a-z0-9-]+$/.test(asK)) here = asK; } catch (e) {}   // a new page shown on its base page (admin)
  var end = document.querySelector("#cs .end");
  if (!end || !here) return;
  var box = end.querySelector(".ex");

  var css = ".nx-w{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);border-top:1px solid var(--k-ln2)}" +
    ".nx-w.solo{margin-top:16px;border:1px solid var(--k-ln);border-radius:14px;overflow:hidden;background:var(--k-fr)}" +
    ".nx-w.one{grid-template-columns:minmax(0,1fr)}" +
    ".nx{display:flex;align-items:center;gap:clamp(14px,2vw,22px);min-height:148px;padding:22px clamp(18px,3vw,36px);color:var(--k-ink);transition:background-color .2s}" +
    ".nx+.nx{border-left:1px solid var(--k-ln2)}" +
    ".nx.nx-n{flex-direction:row-reverse;text-align:right}" +
    ".nx:hover,.nx:focus-visible{color:var(--k-ink);background:var(--k-hov)}" +
    ".nx:focus-visible{outline-offset:-2px}" +
    ".nx-ar{flex:none;width:48px;height:48px;display:grid;place-items:center;border-radius:10px;border:1px solid var(--k-ln);font-size:18px;color:var(--k-ink);transition:transform .35s cubic-bezier(.2,.8,.2,1),background-color .2s,border-color .2s,color .2s}" +
    ".nx.nx-n .nx-ar{background:var(--k-inv);border-color:var(--k-inv);color:var(--k-invi)}" +
    ".nx.nx-p:hover .nx-ar,.nx.nx-p:focus-visible .nx-ar{transform:translateX(-3px)}" +
    ".nx.nx-n:hover .nx-ar,.nx.nx-n:focus-visible .nx-ar{transform:translateX(3px)}" +
    ".nx-im{flex:none;width:clamp(120px,15vw,176px);aspect-ratio:16/10;border-radius:8px;overflow:hidden;background:var(--k-ph1);outline:1px solid var(--k-ln2)}" +
    ".nx-im img{display:block;width:100%;height:100%;object-fit:cover;transition:transform .6s cubic-bezier(.2,.7,.2,1)}" +
    ".nx:hover .nx-im img,.nx:focus-visible .nx-im img{transform:scale(1.06)}" +
    ".nx-t{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}" +
    ".nx-k{font:12.5px var(--mono);color:var(--k-mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    ".nx-tt{font-weight:700;font-size:clamp(1.25rem,2.2vw,1.6rem);line-height:1.15;letter-spacing:-.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
    "@container cs (max-width:760px){.nx{min-height:104px}.nx-im{width:96px}}@container cs (max-width:560px){.nx-im{display:none}}" +
    "@container cs (max-width:420px){.nx{flex-direction:column;align-items:flex-start;gap:10px}.nx.nx-n{flex-direction:column;align-items:flex-end}.nx-t{width:100%}}" +
    "@media (prefers-reduced-motion:reduce){.nx-im img,.nx-ar{transition:none}.nx:hover .nx-im img{transform:none}}";
  var st = document.createElement("style"); st.setAttribute("data-ak-transient", ""); st.textContent = css;
  document.head.appendChild(st);

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function pg(x) { return String(x || "").split("#")[0].split("?")[0].replace(/\.html$/, ""); }
  function hrefOf(x) {
    if (!x.page) return "project-" + CAT + ".html#p=" + encodeURIComponent(x.id);
    try {   // admin: a new case page that isn't live yet opens on its base page
      var k = pg(x.page), np = JSON.parse(localStorage.getItem("ak-new-pages") || "{}")[k];
      if (np && !np.live && np.base && sessionStorage.getItem("ak-admin-unlocked") === "1") return np.base + ".html?as=" + encodeURIComponent(k);
    } catch (e) {}
    return x.page;
  }

  function link(x, n, total, dir) {
    var prev = dir === "p", word = prev ? "Previous" : "Next";
    return '<a class="nx nx-' + dir + '" href="' + esc(hrefOf(x)) + '" rel="' + (prev ? "prev" : "next") + '" aria-label="' + word + " case study: " + esc(x.title) + '">' +
      '<span class="nx-ar" aria-hidden="true">' + (prev ? "←" : "→") + "</span>" +
      (x.cover ? '<span class="nx-im"><img src="' + esc(x.cover) + '" alt="" loading="lazy" decoding="async"></span>' : "") +
      '<span class="nx-t">' +
      '<span class="nx-tt">' + esc(x.title) + "</span></span></a>";
  }

  function render(items) {
    var seen = {}, list = [];
    (items || []).forEach(function (x) {
      if (!x || x.hidden) return;
      var k = String(x.title || "").trim().toLowerCase();
      if (!k || seen[k]) return; seen[k] = 1; list.push(x);
    });
    var i = -1;
    list.forEach(function (x, j) { if (i < 0 && pg(x.page) === here) i = j; });
    if (i < 0 || list.length < 2) return;
    var L = list.length, pi = (i - 1 + L) % L, ni = (i + 1) % L;
    var old = end.querySelector(".nx-w"); if (old) old.remove();
    var w = document.createElement("nav");
    w.className = "nx-w" + (box ? "" : " solo") + (pi === ni ? " one" : "");
    w.setAttribute("aria-label", "More case studies");
    w.setAttribute("data-ak-transient", ""); w.setAttribute("data-ak-noedit", "");
    w.innerHTML = (pi === ni ? "" : link(list[pi], pi + 1, L, "p")) + link(list[ni], ni + 1, L, "n");
    if (box) box.appendChild(w); else end.insertBefore(w, end.querySelector(".foot") || null);
    [].forEach.call(w.querySelectorAll(".nx"), function (a) {
      var done = false;
      function pre() { if (done || !/^case-/.test(a.getAttribute("href"))) return; done = true; var l = document.createElement("link"); l.rel = "prefetch"; l.href = a.getAttribute("href"); l.setAttribute("data-ak-transient", ""); document.head.appendChild(l); }
      a.addEventListener("pointerenter", pre); a.addEventListener("focus", pre); a.addEventListener("touchstart", pre, { passive: true });
    });
  }

  fetch("portfolio-data.json", { cache: "no-cache" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) { render(d && d[CAT] && d[CAT].items && d[CAT].items.length ? d[CAT].items : FALLBACK); })
    .catch(function () { render(FALLBACK); });
})();
