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
      var v = e.target; if (v.getAttribute("data-fx-play") !== "1" || reduce() || v.__usr) return;
      if (e.isIntersecting) { var p = v.play(); if (p && p.catch) p.catch(function () {}); } else v.pause();
    });
  }, { threshold: .25 }) : null;
  function buildVids() {
    [].forEach.call(main.querySelectorAll("video.fx-vid"), function (v) {
      var auto = v.getAttribute("data-fx-play") === "1" && !reduce(), bar = v.getAttribute("data-fx-bar") === "1";
      if (auto && !v.__fxo) {
        v.muted = true; v.loop = true; v.playsInline = true; v.controls = false; v.__fxo = 1; if (VIO) VIO.observe(v);
        if (!v.__fxl) { v.__fxl = 1; v.__fxs = v.getAttribute("src"); v.addEventListener("loadstart", function () {   // replaced in Edit: start again while on screen
          var s = v.getAttribute("src"); if (s === v.__fxs) return; v.__fxs = s; if (v.__fxo && VIO) { VIO.unobserve(v); VIO.observe(v); }
        }); }
      }
      else if (!auto && v.__fxo) { v.__fxo = 0; if (VIO) VIO.unobserve(v); v.pause(); v.controls = !bar; v.loop = false; }
      if (bar) vBar(v); else if (v.__vb) v.__vb.kill();
    });
  }

  /* ---------- time slider: data-fx-bar="1" on a video.fx-vid. data-fx-ch="1.5 Home|6.6 For Clients|…" = chapters (s),
     data-fx-len = length shown before the file loads. The bar is data-ak-transient; hidden in Edit.
     Full screen = the figure (bar included): button at the end, F on the slider, double-click the video; inside it
     Space / K play-pause, ← → 5 s, idle cursor hides. iPhone (no element full screen) = the native player. ---------- */
  var VBI = { play: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 2.8v10.4a.6.6 0 0 0 .9.5l8.2-5.2a.6.6 0 0 0 0-1L5.4 2.3a.6.6 0 0 0-.9.5z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="3.6" y="2.6" width="3" height="10.8" rx=".8" fill="currentColor"/><rect x="9.4" y="2.6" width="3" height="10.8" rx=".8" fill="currentColor"/></svg>',
    fs: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.6 6V3.6a1 1 0 0 1 1-1H6M10 2.6h2.4a1 1 0 0 1 1 1V6M13.4 10v2.4a1 1 0 0 1-1 1H10M6 13.4H3.6a1 1 0 0 1-1-1V10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    fsx: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 2.6V5a1 1 0 0 1-1 1H2.6M13.4 6H11a1 1 0 0 1-1-1V2.6M10 13.4V11a1 1 0 0 1 1-1h2.4M2.6 10H5a1 1 0 0 1 1 1v2.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>' };
  function fsNow() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function vbCSS() {
    if (document.getElementById("ak-vb-css")) return;
    var st = document.createElement("style"); st.id = "ak-vb-css"; st.setAttribute("data-ak-transient", "");
    st.textContent = ".ak-vb{position:relative;z-index:2;display:flex;align-items:center;gap:8px;height:44px;margin:-56px 12px 12px;padding:0 4px;border-radius:12px;background:rgba(10,11,13,.74);box-shadow:0 0 0 1px rgba(255,255,255,.09),0 10px 30px rgba(0,0,0,.35);color:#fff;font:500 12px/1 var(--mono,ui-monospace,monospace);font-variant-numeric:tabular-nums;opacity:0;transform:translateY(6px);transition:opacity .25s,transform .25s;pointer-events:none;-webkit-user-select:none;user-select:none}" +
      ".ak-vb.on{opacity:1;transform:none;pointer-events:auto}body.aks-editing .ak-vb{display:none}.ak-vb.nofs{padding-right:14px}" +
      ".ak-vb-p:focus-visible{outline:2px solid var(--k-acc,#FF6B5C);outline-offset:-2px}" +
      ".ak-vbfs{display:flex!important;align-items:center;justify-content:center;background:#000!important;border-radius:0!important}.ak-vbfs:focus{outline:none}.ak-vbfs.idle,.ak-vbfs.idle>video{cursor:none}" +
      ".ak-vbfs>video{width:100%!important;height:100%!important;max-height:none!important;aspect-ratio:auto!important;object-fit:contain!important;border-radius:0!important;box-shadow:none!important}" +
      ".ak-vbfs>:not(video):not(.ak-vb){display:none!important}" +
      ".ak-vbwin{position:fixed;inset:0;z-index:2147483000;display:flex;background:#000}.ak-vbwin>.ak-vbfs{position:relative;flex:1;width:100%;height:100%;margin:0}" +
      "@media (max-width:560px){.ak-vbwin .ak-vb{left:12px;right:12px;bottom:max(12px,env(safe-area-inset-bottom));height:44px;gap:4px;padding-right:2px}.ak-vbwin .ak-vb-t{min-width:30px;font-size:11px}}" +
      ".ak-vbfs>.ak-vb{position:absolute;left:24px;right:24px;bottom:max(24px,env(safe-area-inset-bottom));max-width:960px;height:48px;margin:0 auto}" +
      ".ak-vb-p{flex:none;width:36px;height:36px;display:grid;place-items:center;padding:0;border:0;border-radius:9px;background:none;color:#fff;cursor:pointer;transition:background .15s}.ak-vb-p:hover{background:rgba(255,255,255,.12)}.ak-vb-p svg{width:16px;height:16px}" +
      ".ak-vb-t{flex:none;min-width:32px;text-align:center;color:rgba(255,255,255,.92)}" +
      ".ak-vb-r{position:relative;flex:1;min-width:0;height:32px;margin:0 4px;display:flex;align-items:center;cursor:pointer;touch-action:none;outline:none}" +
      ".ak-vb-k{position:relative;width:100%;height:4px;border-radius:4px;background:rgba(255,255,255,.2);transition:height .15s}.ak-vb-r:hover .ak-vb-k,.ak-vb.drag .ak-vb-k{height:6px}" +
      ".ak-vb-r:focus-visible .ak-vb-k{outline:2px solid var(--k-acc,#FF6B5C);outline-offset:5px}" +
      ".ak-vb-b,.ak-vb-f{position:absolute;left:0;top:0;bottom:0;width:0;border-radius:inherit}.ak-vb-b{background:rgba(255,255,255,.2)}.ak-vb-f{background:var(--k-acc,#FF6B5C)}" +
      ".ak-vb-c{position:absolute;top:-1px;bottom:-1px;width:3px;margin-left:-1.5px;background:rgb(10,11,13)}" +
      ".ak-vb-h{position:absolute;left:0;top:50%;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;background:#fff;box-shadow:0 0 0 4px color-mix(in srgb,var(--k-acc,#FF6B5C) 40%,transparent),0 1px 4px rgba(0,0,0,.45);transform:scale(0);transition:transform .15s;pointer-events:none}" +
      ".ak-vb-r:hover .ak-vb-h,.ak-vb-r:focus-visible .ak-vb-h,.ak-vb.drag .ak-vb-h{transform:none}" +
      ".ak-vb-tip{position:absolute;left:0;bottom:calc(100% + 12px);transform:translateX(-50%);padding:7px 10px;border-radius:8px;background:rgba(10,11,13,.94);box-shadow:0 0 0 1px rgba(255,255,255,.1);white-space:nowrap;font-size:11.5px;opacity:0;transition:opacity .15s;pointer-events:none}" +
      ".ak-vb-tip i{font-style:normal;font-family:var(--sans,inherit);color:rgba(255,255,255,.72)}.ak-vb-r:hover .ak-vb-tip,.ak-vb-r:focus-visible .ak-vb-tip,.ak-vb.drag .ak-vb-tip{opacity:1}" +
      "@media (hover:none){.ak-vb-h{transform:none}}" +
      "@container cs (max-width:560px){.ak-vb{height:40px;margin:-48px 8px 8px;gap:4px;padding-right:2px}.ak-vb.nofs{padding-right:10px}.ak-vb-t{min-width:30px;font-size:11px}.ak-vbfs>.ak-vb{left:12px;right:12px;bottom:max(12px,env(safe-area-inset-bottom));height:44px;margin:0 auto}}" +
      "@media (prefers-reduced-motion:reduce){.ak-vb,.ak-vb-k,.ak-vb-h,.ak-vb-tip{transition:none}}";
    document.head.appendChild(st);
  }
  function fmt(s) { s = Math.max(0, Math.floor(s || 0)); return Math.floor(s / 60) + ":" + pad(s % 60); }
  function vBar(v) {
    var host = v.parentNode; if (!host) return;
    if (v.__vb && v.__vb.el.parentNode === host && v.__vb.el.previousElementSibling === v && v.__vb.ch === (v.getAttribute("data-fx-ch") || "")) return;
    if (v.__vb) v.__vb.kill();
    [].forEach.call(host.querySelectorAll(":scope > .ak-vb"), function (x) { x.remove(); });
    vbCSS();
    var fsOK = !!((host.requestFullscreen || host.webkitRequestFullscreen) && (document.fullscreenEnabled || document.webkitFullscreenEnabled)),
      natFS = !fsOK && typeof v.webkitEnterFullscreen === "function";
    var el = document.createElement("div"); el.className = "ak-vb"; el.setAttribute("data-ak-transient", ""); el.setAttribute("data-ak-noedit", "");
    el.innerHTML = '<button class="ak-vb-p" type="button"></button><span class="ak-vb-t">0:00</span>' +
      '<div class="ak-vb-r" role="slider" tabindex="0" aria-label="Video time" aria-valuemin="0"><div class="ak-vb-k"><div class="ak-vb-b"></div><div class="ak-vb-f"></div></div><span class="ak-vb-h"></span><span class="ak-vb-tip"></span></div>' +
      '<span class="ak-vb-t">0:00</span><button class="ak-vb-p ak-vb-fs" type="button"></button>';
    v.insertAdjacentElement("afterend", el);
    var fsb = el.querySelector(".ak-vb-fs"), pb = el.querySelector(".ak-vb-p"), tc = el.querySelectorAll(".ak-vb-t"), r = el.querySelector(".ak-vb-r"), k = el.querySelector(".ak-vb-k"),
      fb = el.querySelector(".ak-vb-b"), ff = el.querySelector(".ak-vb-f"), hd = el.querySelector(".ak-vb-h"), tip = el.querySelector(".ak-vb-tip");
    var ch = (v.getAttribute("data-fx-ch") || "").split("|").map(function (s) { var m = /^\s*([\d.]+)\s+(.+?)\s*$/.exec(s); return m ? { t: +m[1], n: m[2] } : null; }).filter(Boolean);
    var S = { el: el, ch: v.getAttribute("data-fx-ch") || "" }, drag = false, was = false, awake = false, over = false, foc = false, wt = 0, raf = 0, pend = null, cur = 0, marks = 0, last = "";
    function dur() { return isFinite(v.duration) && v.duration > 0 ? v.duration : (parseFloat(v.getAttribute("data-fx-len")) || 0); }
    function chap(t) { var n = ""; ch.forEach(function (c) { if (t >= c.t - .01) n = c.n; }); return n; }
    function lay() {
      var d = dur(); if (!d || marks === d) return; marks = d;
      [].forEach.call(k.querySelectorAll(".ak-vb-c"), function (x) { x.remove(); });
      ch.forEach(function (c) { if (c.t > .3 && c.t < d - .3) { var m = document.createElement("span"); m.className = "ak-vb-c"; m.style.left = (c.t / d * 100) + "%"; k.appendChild(m); } });
      r.setAttribute("aria-valuemax", Math.round(d)); tc[1].textContent = fmt(d);
    }
    function paint(t) {
      var d = dur(), p = d ? Math.min(1, Math.max(0, t / d)) : 0; cur = t;
      ff.style.width = hd.style.left = (p * 100) + "%";
      var s = fmt(t); if (s !== last) { last = s; tc[0].textContent = s; r.setAttribute("aria-valuenow", Math.floor(t)); var n = chap(t); r.setAttribute("aria-valuetext", s + " of " + fmt(d) + (n ? ", " + n : "")); }
    }
    function showTip(t) { var d = dur(); if (!d) return; var n = chap(t); tip.style.left = (Math.min(1, Math.max(0, t / d)) * 100) + "%"; tip.innerHTML = fmt(t) + (n ? ' <i>\u00b7 ' + n.replace(/[<&]/g, "") + "</i>" : ""); }
    function buf() { var b = v.buffered, d = dur(), e = 0; for (var i = 0; i < b.length; i++) if (b.start(i) <= v.currentTime + .5) e = Math.max(e, b.end(i)); fb.style.width = d ? (Math.min(1, e / d) * 100) + "%" : "0"; }
    function ui() { el.classList.toggle("on", v.paused || drag || foc || over || awake); if (S.fs) host.classList.toggle("idle", !el.classList.contains("on")); }
    function wake(ms) { awake = true; ui(); clearTimeout(wt); wt = setTimeout(function () { awake = false; ui(); }, ms || 2500); }
    function btn() { var pl = v.paused && !drag; pb.innerHTML = pl ? VBI.play : VBI.pause; pb.setAttribute("aria-label", pl ? "Play" : "Pause"); }
    function loop() { raf = 0; if (!v.paused && !drag) { paint(v.currentTime); raf = requestAnimationFrame(loop); } }
    function play() { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
    function seek(t) { var d = dur(); t = Math.max(0, Math.min(d ? d - .04 : 0, t)); paint(t); if (v.seeking) pend = t; else { pend = null; try { v.currentTime = t; } catch (e) {} } }
    function toggle() { if (v.paused) { v.__usr = 0; play(); } else { v.__usr = 1; v.pause(); } wake(); }
    function at(e) { var b = k.getBoundingClientRect(); return (b.width ? Math.min(1, Math.max(0, (e.clientX - b.left) / b.width)) : 0) * dur(); }
    function fsIn() { return !!S.win || fsNow() === host; }
    function fsIcon() { if (!fsb) return; var x = fsIn(); fsb.innerHTML = x ? VBI.fsx : VBI.fs; fsb.setAttribute("aria-label", x ? "Exit full screen" : "Full screen"); }
    function fsGo() {
      if (S.win) { winGo(false); return; }
      if (fsIn()) { var ex = document.exitFullscreen || document.webkitExitFullscreen; if (ex) { var q = ex.call(document); if (q && q.catch) q.catch(function () {}); } return; }
      if (fsOK) { var p = (host.requestFullscreen || host.webkitRequestFullscreen).call(host, { navigationUI: "hide" }); if (p && p.catch) p.catch(function () { if (!fsNow()) winGo(true); }); }
      else if (natFS) {
        try { v.webkitEnterFullscreen(); }
        catch (e) { v.addEventListener("loadedmetadata", function () { try { v.webkitEnterFullscreen(); } catch (x) {} }, { once: true }); play(); }
      }
      else winGo(true);
    }
    /* no Fullscreen API (an embed without allowfullscreen, old browsers): fill the window. The figure moves into a body-level
       overlay while open (main#cs is a size container, which traps position:fixed), a placeholder keeps the page height */
    function winGo(on) {
      if (on === !!S.win) return;
      var was = !v.paused;
      if (on) {
        S.ph = document.createElement("div"); S.ph.setAttribute("data-ak-transient", ""); S.ph.style.height = host.offsetHeight + "px";
        host.parentNode.insertBefore(S.ph, host);
        S.ov = document.createElement("div"); S.ov.className = "ak-vbwin"; S.ov.setAttribute("data-ak-transient", ""); S.ov.setAttribute("role", "dialog");
        S.ov.setAttribute("aria-modal", "true"); S.ov.setAttribute("aria-label", v.getAttribute("aria-label") || "Video");
        document.body.appendChild(S.ov); S.ov.appendChild(host); S.win = true; S.ofl = root.style.overflow; root.style.overflow = "hidden";
      } else {
        if (S.ph && S.ph.parentNode) S.ph.parentNode.insertBefore(host, S.ph);
        if (S.ph) S.ph.remove(); if (S.ov) S.ov.remove(); S.ph = S.ov = null; S.win = false; root.style.overflow = S.ofl || "";
      }
      if (was && v.paused) play();
      fsSync();
    }
    S.esc = function (e) { if (S.win && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); winGo(false); } };
    function fsSync() {
      var x = fsIn(); if (x === !!S.fs) return; S.fs = x;
      host.classList.toggle("ak-vbfs", x); host.classList.remove("idle"); fsIcon();
      if (x) {
        S.ti = host.getAttribute("tabindex"); host.setAttribute("tabindex", "-1"); try { host.focus({ preventScroll: true }); } catch (e) {}
        var so = screen.orientation, land = (v.videoWidth || +v.getAttribute("width") || 16) >= (v.videoHeight || +v.getAttribute("height") || 9);
        if (land && so && so.lock && window.matchMedia && matchMedia("(pointer:coarse)").matches) { try { var lp = so.lock("landscape"); if (lp && lp.catch) lp.catch(function () {}); } catch (e) {} }
        wake();
      } else {
        var back = document.activeElement === host;
        if (S.ti == null) host.removeAttribute("tabindex"); else host.setAttribute("tabindex", S.ti);
        try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (e) {}
        if (back && fsb) try { fsb.focus({ preventScroll: true }); } catch (e) {}
        ui();
      }
    }
    S.kd = function (e) {
      if (!S.fs || e.target === r || e.altKey || e.ctrlKey || e.metaKey) return;
      var key = e.key, d = dur(), t = v.paused ? cur : v.currentTime;
      if ((key === " " || key === "Enter") && e.target.closest && e.target.closest("button")) return;
      if (key === " " || key === "k") { e.preventDefault(); toggle(); }
      else if (key === "f" || key === "F") { e.preventDefault(); fsGo(); }
      else if (key === "ArrowRight" || key === "ArrowLeft") { e.preventDefault(); var n = Math.max(0, Math.min(d, t + (key === "ArrowRight" ? 5 : -5))); seek(n); wake(); }
    };
    S.ev = {
      play: function () { btn(); ui(); if (!raf) raf = requestAnimationFrame(loop); },
      pause: function () { btn(); ui(); paint(v.currentTime); },
      timeupdate: function () { if (!drag && v.paused) paint(v.currentTime); },
      seeked: function () { if (pend != null) { var t = pend; pend = null; try { v.currentTime = t; } catch (e) {} } },
      loadedmetadata: function () { lay(); paint(v.currentTime); }, durationchange: function () { lay(); }, progress: buf,
      pointerdown: function (e) { S.pt = e.pointerType; },
      pointermove: function (e) { if (e.pointerType === "mouse") wake(); },
      pointerleave: function (e) { if (e.pointerType === "mouse") { awake = false; ui(); } },
      click: function (e) { if (editing()) return; if (S.pt === "touch" || S.pt === "pen") { if (el.classList.contains("on") && !v.paused) { awake = false; ui(); } else wake(3000); } else toggle(); },
      dblclick: function (e) { if (editing() || !fsb || S.pt !== "mouse") return; e.preventDefault(); fsGo(); }
    };
    for (var nm in S.ev) v.addEventListener(nm, S.ev[nm]);
    pb.addEventListener("click", function () { toggle(); });
    if (fsb) fsb.addEventListener("click", function () { fsGo(); });
    host.addEventListener("keydown", S.kd); document.addEventListener("keydown", S.esc, true);
    document.addEventListener("fullscreenchange", fsSync); document.addEventListener("webkitfullscreenchange", fsSync);
    el.addEventListener("pointerenter", function () { over = true; ui(); });
    el.addEventListener("pointerleave", function (e) { over = false; if (e.pointerType === "mouse") wake(); else ui(); });
    el.addEventListener("focusin", function () { try { foc = !!el.querySelector(":focus-visible"); } catch (e) { foc = true; } ui(); });
    el.addEventListener("focusout", function () { foc = false; wake(); });
    r.addEventListener("pointerdown", function (e) {
      if (e.button > 0) return; e.preventDefault(); try { r.setPointerCapture(e.pointerId); } catch (x) {}
      drag = true; was = !v.paused; el.classList.add("drag"); if (was) v.pause(); btn(); var t = at(e); showTip(t); seek(t);
    });
    r.addEventListener("pointermove", function (e) { var t = at(e); showTip(t); if (drag) seek(t); });
    function end() { if (!drag) return; drag = false; el.classList.remove("drag"); if (was && !v.__usr) play(); btn(); wake(); }
    r.addEventListener("pointerup", end); r.addEventListener("pointercancel", end); r.addEventListener("lostpointercapture", end);
    r.addEventListener("keydown", function (e) {
      var d = dur(), t = v.paused ? cur : v.currentTime, s = e.shiftKey ? 5 : 2, n = null;
      if (e.key === "ArrowRight" || e.key === "ArrowUp") n = t + s; else if (e.key === "ArrowLeft" || e.key === "ArrowDown") n = t - s;
      else if (e.key === "PageUp") n = t + d / 10; else if (e.key === "PageDown") n = t - d / 10; else if (e.key === "Home") n = 0; else if (e.key === "End") n = d;
      else if (e.key === " " || e.key === "Enter" || e.key === "k") { e.preventDefault(); toggle(); return; }
      else if ((e.key === "f" || e.key === "F") && fsb) { e.preventDefault(); fsGo(); return; } else return;
      e.preventDefault(); seek(n); showTip(Math.max(0, Math.min(d, n))); wake();
    });
    S.kill = function () {
      for (var nm in S.ev) v.removeEventListener(nm, S.ev[nm]); clearTimeout(wt); if (raf) cancelAnimationFrame(raf);
      host.removeEventListener("keydown", S.kd); document.removeEventListener("keydown", S.esc, true); document.removeEventListener("fullscreenchange", fsSync); document.removeEventListener("webkitfullscreenchange", fsSync);
      if (fsIn()) fsGo();
      if (S.fs) { host.classList.remove("ak-vbfs", "idle"); if (S.ti == null) host.removeAttribute("tabindex"); else host.setAttribute("tabindex", S.ti); }
      el.remove(); v.__vb = null;
    };
    v.__vb = S; lay(); btn(); fsIcon(); paint(v.currentTime || 0); buf(); ui();
    if (!v.paused && !raf) raf = requestAnimationFrame(loop);
  }

  /* ---------- media added inside any box (admin case-box.js): data-bxm = JSON list [{id,t,w,al,r,at,cap,alt,play,ar}],
     data-bxm-<id> = the file / link, data-bxm-<id>-p = a video's cover. Drawn as data-ak-transient (page keys never shift):
     inside the box (at = "a" above its content, else below), or next to it for text and list boxes ---------- */
  var LEAF = /^(P|H[1-6]|BLOCKQUOTE|FIGCAPTION|SPAN|A|LABEL|LI|B|I|EM|STRONG|S|SMALL|BUTTON)$/;
  function mList(b) { try { var a = JSON.parse(b.getAttribute("data-bxm") || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function mOut(b) {
    if (LEAF.test(b.tagName) || !b.firstElementChild || b.hasAttribute("data-ak-list")) return true;
    var cs = getComputedStyle(b);           // a row of things (avatar + bubble, a 3-column row): next to it, not squeezed into the row
    if (/flex/.test(cs.display) && !/column/.test(cs.flexDirection)) return true;
    return /grid/.test(cs.display) && cs.gridTemplateColumns.split(/\s+/).filter(Boolean).length > 1;
  }
  function mSrc(b, a) { var u = String(b.getAttribute(a) || "").trim(); return /^(https?:\/\/|data:(image|video)\/|media\/)/i.test(u) ? u : ""; }
  function mFig(b, m) {
    var src = mSrc(b, "data-bxm-" + m.id), f = document.createElement("figure"), md, st = "";
    f.className = "ak-bxm-f"; f.setAttribute("data-t", m.t || "img"); f.setAttribute("data-id", m.id);
    if (m.al) f.setAttribute("data-al", m.al);
    if (+m.w) st += "--w:" + (+m.w) + ";";
    if (m.r != null && isFinite(+m.r)) st += "--r:" + (+m.r) + "px;";
    if (/^\d+(\.\d+)?\/\d+(\.\d+)?$/.test(m.ar || "")) st += "--ar:" + m.ar + ";";
    if (st) f.setAttribute("style", st);
    if (m.t === "video") {
      md = document.createElement("video"); md.className = "ak-bxm-m"; if (src) md.src = src;
      var p = mSrc(b, "data-bxm-" + m.id + "-p"); if (p) md.poster = p;
      md.setAttribute("playsinline", ""); md.preload = "metadata";
      if (m.play === "loop" && !reduce()) { md.muted = true; md.loop = true; md.setAttribute("data-fx-play", "1"); if (VIO) VIO.observe(md); }
      else md.controls = true;
    } else if (m.t === "embed") {
      md = document.createElement("div"); md.className = "ak-bxm-m ak-bxm-e";
      var fr = document.createElement("iframe");
      fr.src = /^https:\/\//i.test(src) ? src : "about:blank"; fr.title = m.alt || "Embedded content"; fr.loading = "lazy";
      fr.setAttribute("allow", "fullscreen; autoplay; clipboard-write; encrypted-media; picture-in-picture"); fr.setAttribute("allowfullscreen", "");
      fr.referrerPolicy = "strict-origin-when-cross-origin";
      md.appendChild(fr);
    } else {
      md = document.createElement("img"); md.className = "ak-bxm-m"; if (src) md.src = src; md.alt = m.alt || "";
      md.loading = "lazy"; md.decoding = "async"; md.draggable = false;
    }
    md.setAttribute("data-ak-noedit", "");
    f.appendChild(md);
    if (m.cap) { var c = document.createElement("figcaption"); c.className = "ak-bxm-c"; c.setAttribute("data-ak-noedit", ""); c.textContent = m.cap; f.appendChild(c); }
    return f;
  }
  function buildMedia() {
    var keep = [];
    [].forEach.call(main.querySelectorAll("[data-bxm]"), function (b) {
      if (b.closest('[data-fx-lib="1"]') || b.closest(".ak-bxm") || gone(b)) return;
      var list = mList(b), out = mOut(b), s = b.__bxm;
      var sig = (out ? "o" : "i") + b.getAttribute("data-bxm") + list.map(function (m) {
        var u = b.getAttribute("data-bxm-" + m.id) || "", p = b.getAttribute("data-bxm-" + m.id + "-p") || "";
        return "|" + u.length + u.slice(0, 48) + u.slice(-32) + "/" + p.length + p.slice(-32);
      }).join("");
      if (s && s.sig === sig && s.nodes.every(function (n) { return n.isConnected && n.parentNode === (out ? b.parentNode : b); })) { keep = keep.concat(s.nodes); return; }
      if (s) s.nodes.forEach(function (n) { n.remove(); });
      var nodes = [];
      ["a", "b"].forEach(function (at) {
        var its = list.filter(function (m) { return m && m.id && (m.at === "a") === (at === "a"); }); if (!its.length) return;
        var w = document.createElement("div");
        w.className = "ak-bxm"; w.setAttribute("data-ak-transient", ""); w.setAttribute("data-ak-noedit", ""); w.setAttribute("data-at", at); w.__owner = b;
        its.forEach(function (m) { w.appendChild(mFig(b, m)); });
        if (out) b.parentNode.insertBefore(w, at === "a" ? b : b.nextSibling);
        else if (at === "a") b.insertBefore(w, b.firstChild); else b.appendChild(w);
        nodes.push(w);
      });
      b.__bxm = { sig: sig, nodes: nodes }; keep = keep.concat(nodes);
    });
    [].forEach.call(main.querySelectorAll(".ak-bxm"), function (n) { if (keep.indexOf(n) < 0) n.remove(); });
  }

  /* ---------- admin edits: re-read after list changes, hides and Edit on/off ---------- */
  var rt = 0;
  function refresh() { clearTimeout(rt); rt = setTimeout(function () { buildFrames(); buildCars(); buildCmps(); buildVids(); buildMedia(); }, 30); }
  document.addEventListener("ak-list-changed", refresh);
  var wasEd = false;
  new MutationObserver(function () { var ed = editing(); if (ed !== wasEd) { wasEd = ed; scheduleAll(); buildMedia(); } }).observe(body, { attributes: true, attributeFilter: ["class"] });
  new MutationObserver(refresh).observe(main, { attributes: true, attributeFilter: ["data-aks-hidden", "data-bxm", "data-fx-ch", "data-fx-play", "data-fx-bar"], subtree: true });
  window.AK_CASE_RT = { refresh: refresh };
  var mrz = 0, mrw = main.clientWidth;
  addEventListener("resize", function () { clearTimeout(mrz); mrz = setTimeout(function () { if (main.clientWidth !== mrw) { mrw = main.clientWidth; buildMedia(); } }, 200); });

  buildFrames(); buildCars(); buildCmps(); buildVids(); buildMedia();
})();

/* ==== prev / next case studies (was next-case.js) ==== */
/* Previous / Next case-study row inside the Export box (.ex) at the end of a case-study page (case-*.html).
   Order + hidden flags come from portfolio-data.json (ui-ux items, duplicates by title skipped, first wins, wraps round);
   rendered at runtime as data-ak-transient so page DOM keys never shift. */
(function () {
  var CAT = "ui-ux";
  var FALLBACK = [
    { id: "mwca2026astrahub", title: "Astrahub", tag: "Recruitment, Automation, Website", page: "case-astrahub.html", cover: "media/ui-ux/astrahub-cover.webp?v=5" },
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
    tabs(list, i);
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

  /* ---- project tabs: exact copy of the Gen AI / 3D open-project bar (admin.js renderDetail strip + wireTabScroller +
     tab cover preview + initBarHide). nav.ak-cbar is baked empty inside header.tb, so nothing shifts. ---- */
  var cbar = document.querySelector("header.tb .ak-cbar"), hdr = document.querySelector("header.tb");
  var _tp = { el: null, hideT: 0, touchActive: false, suppressClick: false, holdT: 0, peeked: false, sx: 0, sy: 0 };
  function tpEl() {
    if (_tp.el && document.body.contains(_tp.el)) return _tp.el;
    _tp.el = document.createElement("div"); _tp.el.className = "ak-tab-preview"; _tp.el.setAttribute("data-ak-transient", ""); _tp.el.setAttribute("aria-hidden", "true");
    _tp.el.innerHTML = '<span class="ak-tp-arrow"></span><div class="ak-tp-card"></div>';
    document.body.appendChild(_tp.el);
    addEventListener("resize", tpHide, { passive: true });
    return _tp.el;
  }
  function tpShow(btn, x) {
    clearTimeout(_tp.hideT);
    var el = tpEl();
    el.querySelector(".ak-tp-card").innerHTML = (x.cover ? '<img class="ak-tp-img" alt="" src="' + esc(x.cover) + '">' : '<div class="ak-tp-empty">Preview coming soon</div>') +
      '<div class="ak-tp-meta">' + (x.tag ? '<span class="ak-tp-tag">' + esc(x.tag) + "</span>" : "") + '<span class="ak-tp-title">' + esc(x.title || "Untitled") + "</span></div>";
    el.style.display = "block";
    var r = btn.getBoundingClientRect(), pw = el.offsetWidth || 248, m = 10, vw = window.innerWidth;
    var left = Math.max(m, Math.min(r.left + r.width / 2 - pw / 2, vw - pw - m));
    el.style.left = left + "px"; el.style.top = (r.bottom + 12) + "px";
    el.querySelector(".ak-tp-arrow").style.left = (Math.max(16, Math.min(r.left + r.width / 2 - left, pw - 16)) - 6) + "px";
    requestAnimationFrame(function () { if (_tp.el) _tp.el.classList.add("show"); });
  }
  function tpHide() {
    if (!_tp.el) return;
    _tp.el.classList.remove("show");
    _tp.hideT = setTimeout(function () { if (_tp.el) _tp.el.style.display = "none"; }, 200);
  }
  function tpCancelPeek() { clearTimeout(_tp.holdT); if (_tp.peeked) { _tp.peeked = false; tpHide(); } _tp.suppressClick = false; }
  function attachTabPreview(btn, x) {
    btn.addEventListener("mouseenter", function () { if (!_tp.touchActive) tpShow(btn, x); });
    btn.addEventListener("mouseleave", function () { if (!_tp.touchActive) tpHide(); });
    btn.addEventListener("focus", function () { if (!_tp.touchActive) tpShow(btn, x); });
    btn.addEventListener("blur", tpHide);
    btn.addEventListener("pointerdown", function (e) {
      if (e.pointerType !== "touch") return;
      _tp.touchActive = true; _tp.peeked = false; _tp.sx = e.clientX; _tp.sy = e.clientY;
      clearTimeout(_tp.holdT);
      _tp.holdT = setTimeout(function () { _tp.peeked = true; _tp.suppressClick = true; tpShow(btn, x); }, 300);
    });
    function endTouch(e) {
      if (e.pointerType && e.pointerType !== "touch") return;
      clearTimeout(_tp.holdT);
      if (_tp.peeked) tpHide();
      _tp.peeked = false;
      setTimeout(function () { _tp.touchActive = false; _tp.suppressClick = false; }, 450);
    }
    btn.addEventListener("pointerup", endTouch); btn.addEventListener("pointercancel", endTouch);
    btn.addEventListener("contextmenu", function (e) { if (_tp.touchActive) e.preventDefault(); });
  }
  function prefetch(a) {
    if (a.__pf || !/^case-/.test(a.getAttribute("href") || "")) return; a.__pf = 1;
    var l = document.createElement("link"); l.rel = "prefetch"; l.href = a.getAttribute("href"); l.setAttribute("data-ak-transient", ""); document.head.appendChild(l);
  }
  function wireTabScroller(strip, prev, next) {
    function update() {
      var max = strip.scrollWidth - strip.clientWidth, x = strip.scrollLeft, l = x > 2 ? 1 : 0, r = x < max - 2 ? 1 : 0;
      strip.style.setProperty("--l", l); strip.style.setProperty("--r", r);
      prev.classList.toggle("show", !!l); next.classList.toggle("show", !!r);
    }
    strip.addEventListener("scroll", update, { passive: true });
    strip.addEventListener("wheel", function (e) {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      var max = strip.scrollWidth - strip.clientWidth; if (max <= 0) return;
      e.preventDefault(); strip.scrollLeft += e.deltaY;
    }, { passive: false });
    function step(dir) { strip.scrollBy({ left: dir * Math.max(170, strip.clientWidth * 0.7), behavior: "smooth" }); }
    prev.addEventListener("click", function () { step(-1); }); next.addEventListener("click", function () { step(1); });
    var down = false, sx = 0, sl = 0, moved = false, supTap = 0;
    strip.addEventListener("pointerdown", function (e) { if (e.button != null && e.button > 0) return; down = true; moved = false; sx = e.clientX; sl = strip.scrollLeft; });
    strip.addEventListener("pointermove", function (e) {
      if (!down) return;
      var dx = e.clientX - sx;
      if (!moved) { if (Math.abs(dx) < 6) return; moved = true; strip.classList.add("is-dragging"); try { strip.setPointerCapture(e.pointerId); } catch (_) {} }
      e.preventDefault(); strip.scrollLeft = sl - dx;
    });
    function end(e) { if (!down) return; down = false; try { strip.releasePointerCapture(e.pointerId); } catch (_) {} if (moved) { strip.classList.remove("is-dragging"); supTap = Date.now(); } }
    strip.addEventListener("pointerup", end); strip.addEventListener("pointercancel", end);
    strip.addEventListener("click", function (e) { if (supTap && Date.now() - supTap < 300) { e.stopPropagation(); e.preventDefault(); supTap = 0; } }, true);
    strip.addEventListener("dragstart", function (e) { e.preventDefault(); });
    var active = strip.querySelector(".tab.active");
    if (active) { strip.style.scrollBehavior = "auto"; strip.scrollLeft = Math.max(0, active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2); strip.style.scrollBehavior = ""; }
    if (window.ResizeObserver) { try { new ResizeObserver(update).observe(strip); } catch (_) {} }
    requestAnimationFrame(update);
  }
  function tabs(list, cur) {
    if (!cbar || !list.length) return;
    cbar.innerHTML = '<div class="inner"><a class="cs-back" href="project-ui-ux.html" aria-label="Back to projects"><span class="arr" aria-hidden="true">&larr;</span><span class="lbl">Back<span class="bk-rest"> to projects</span></span></a>' +
      '<div class="tabwrap"><div class="tabbar">' + list.map(function (x, j) {
        return '<a class="tab' + (j === cur ? ' active" aria-current="page' : "") + '" href="' + esc(hrefOf(x)) + '" draggable="false"><span class="nd" aria-hidden="true"><i></i></span>' + esc(x.title || "Untitled") + "</a>";
      }).join("") + '</div><button class="tabnav prev" type="button" aria-label="Scroll left">\u2039</button><button class="tabnav next" type="button" aria-label="Scroll right">\u203a</button></div></div>';
    var strip = cbar.querySelector(".tabbar");
    strip.addEventListener("click", function (e) { if (_tp.suppressClick) { _tp.suppressClick = false; e.stopPropagation(); e.preventDefault(); } }, true);
    strip.addEventListener("pointermove", function (e) { if (_tp.touchActive && (Math.abs(e.clientX - _tp.sx) > 8 || Math.abs(e.clientY - _tp.sy) > 8)) tpCancelPeek(); }, { passive: true });
    strip.addEventListener("scroll", function () { if (_tp.touchActive) tpCancelPeek(); }, { passive: true });
    [].forEach.call(strip.querySelectorAll(".tab"), function (a, j) {
      a.addEventListener("pointerenter", function () { prefetch(a); }); a.addEventListener("touchstart", function () { prefetch(a); }, { passive: true });
      if (j !== cur) attachTabPreview(a, list[j]);
    });
    wireTabScroller(strip, cbar.querySelector(".tabnav.prev"), cbar.querySelector(".tabnav.next"));
    tbh();
  }
  /* --tbh = visible header height (Layers panel top + frame anchors follow it) */
  function tbh() { if (hdr) document.documentElement.style.setProperty("--tbh", (hdr.classList.contains("nav-hidden") ? 0 : hdr.offsetHeight) + "px"); }
  if (hdr && window.ResizeObserver) try { new ResizeObserver(tbh).observe(hdr); } catch (_) {}
  /* initBarHide: top nav + bar hide together on scroll down past 120px, back on scroll up and at the end of the page */
  (function () {
    if (!hdr) return;
    var last = window.scrollY || document.documentElement.scrollTop, ticking = false;
    function update() {
      var y = window.scrollY || document.documentElement.scrollTop, prev = last; last = y; ticking = false;
      tpHide();
      if (document.body.classList.contains("aks-editing")) { hdr.classList.remove("nav-hidden"); tbh(); return; }
      var foot = document.querySelector("#cs .foot"), vh = window.innerHeight || document.documentElement.clientHeight;
      var atEnd = foot ? foot.getBoundingClientRect().top < vh - 40 : false;
      /* keyboard focus inside the header keeps it shown; a mouse click (the lamp, a tab) no longer pins it open */
      var kbIn = false; try { kbIn = !!hdr.querySelector(":focus-visible"); } catch (_) { kbIn = hdr.contains(document.activeElement); }
      var hide = !atEnd && y > prev && y > 120 && !kbIn;
      if (y < prev || atEnd || y <= 120) hide = false;
      if (hide !== hdr.classList.contains("nav-hidden")) { hdr.classList.toggle("nav-hidden", hide); tbh(); }
    }
    addEventListener("scroll", function () { if (!ticking) { requestAnimationFrame(update); ticking = true; } }, { passive: true });
    hdr.addEventListener("focusin", function () { var fv = true; try { fv = !!hdr.querySelector(":focus-visible"); } catch (_) {} if (fv && hdr.classList.contains("nav-hidden")) { hdr.classList.remove("nav-hidden"); tbh(); } });
  })();
  tbh();

  fetch("portfolio-data.json", { cache: "no-cache" })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) { render(d && d[CAT] && d[CAT].items && d[CAT].items.length ? d[CAT].items : FALLBACK); })
    .catch(function () { render(FALLBACK); });
})();
