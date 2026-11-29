/* ==========================================================================
   case-free.js — admin tools for Free frames on the case pages (loaded by case-admin.js).

   A Free frame = article.fr.fx › .fb › .fxb[data-fx] = list "block" of .fxk[data-fx-t] items.
   The page file ships one block of every type; data-fx-lib="1" ones are the hidden library a
   new block is copied from (AK_EDIT.listInsert = fresh copy of that file item, then lib "0").
   Every setting is a --fx-* variable in the block's style attribute (one setAttr per change,
   so Undo, drafts and Publish work like any other edit):
     --fx-s size × · --fx-c colour · --fx-ff font · --fx-a + --fx-pi align · --fx-w width %
     --fx-ml/--fx-mr place · --fx-mt/--fx-mb space · --fx-p padding · --fx-r corners
     --fx-shk shadow (→ --fx-shb on a filled box, else --fx-shm on its media) · --fx-bg fill
     content: --fx-ar aspect · --fx-fit · --fx-cols · --fx-split · data-fx-flip · video
     src/poster/data-fx-play · iframe src (+ data-fx-src = the link as pasted)
   Canvas (per frame): .fxb data-fx-mode="canvas" + --fx-h = height in units of a 1000-wide
   artboard; each block --fx-x / --fx-y / --fx-cw. Grip = move, right edge = width, bottom
   bar = canvas height. Below 760px the canvas stacks its blocks top to bottom (page CSS).
   window.AK_CASEFREE = { addFrame, canAdd, refresh }
   ========================================================================== */
(function () {
  "use strict";
  if (window.AK_CASEFREE) return;
  var E = window.AK_EDIT, CP = window.AK_CASEPAGE, K = CP && CP.kit, main = document.getElementById("cs");
  if (!E || !K || !main) return;
  var h = K.h, I = E.icons, UW = 1000, SNAP = 10;
  function sv(p, fill) { return '<svg viewBox="0 0 24 24" fill="' + (fill ? "currentColor" : "none") + '" stroke="' + (fill ? "none" : "currentColor") + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + p + "</svg>"; }
  var IC = {
    heading: sv('<path d="M6 4v16M18 4v16M6 12h12"/>'),
    paragraph: sv('<path d="M4 6h16M4 10h16M4 14h16M4 18h10"/>'),
    bullets: sv('<path d="M9 7h11M9 12h11M9 17h11"/><circle cx="4.5" cy="7" r=".6"/><circle cx="4.5" cy="12" r=".6"/><circle cx="4.5" cy="17" r=".6"/>'),
    image: I.img,
    gallery: sv('<rect x="3" y="5" width="8" height="14" rx="1.5"/><rect x="13" y="5" width="8" height="14" rx="1.5"/>'),
    imagetext: sv('<rect x="3" y="5" width="9" height="14" rx="1.5"/><path d="M15 8h6M15 12h6M15 16h4"/>'),
    video: sv('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m10 9 5 3-5 3Z"/>'),
    compare: sv('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 2v20"/>'),
    quote: sv('<path d="M5 7h5v5c0 3-2 5-5 5.5M14 7h5v5c0 3-2 5-5 5.5"/>'),
    numbers: sv('<path d="M5 19V10M12 19V5M19 19v-6"/>'),
    screens: sv('<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18h2"/>'),
    embed: sv('<path d="m8 8-5 4 5 4M16 8l5 4-5 4M13.5 5l-3 14"/>'),
    grip: sv('<circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/>', true),
    style: sv('<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>'),
    copy: sv('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>'),
    none: sv('<path d="M5 19 19 5"/>'),
    up: sv('<path d="M12 19V5M5 12l7-7 7 7"/>'),
    film: sv('<path d="M12 15V3M7 8l5-5 5 5M5 21h14"/>')
  };
  /* type: [name, what it is, canvas width when added] */
  var TYPES = {
    heading: ["Heading", "Eyebrow + title", 700], paragraph: ["Paragraph", "A block of text", 620],
    bullets: ["Bullet points", "A short list", 520], image: ["Image", "One picture + caption", 600],
    gallery: ["Image grid", "2\u20134 pictures in a row", 1000], imagetext: ["Image + text", "Side by side", 1000],
    video: ["Video", "Upload a clip or link one", 800], compare: ["Before / after", "Drag to compare", 800],
    quote: ["Quote", "A line someone said", 720], numbers: ["Numbers", "Metrics in a row", 1000],
    screens: ["Phone screens", "A carousel of screens", 1000], embed: ["Embed", "Figma, YouTube, Vimeo, Loom", 800]
  };
  var ORDER = ["heading", "paragraph", "bullets", "image", "gallery", "imagetext", "video", "compare", "quote", "numbers", "screens", "embed"];
  var MEDIA_T = { image: 1, gallery: 1, imagetext: 1, video: 1, compare: 1, embed: 1 };
  var STYLE_KEYS = ["--fx-s", "--fx-c", "--fx-ff", "--fx-a", "--fx-pi", "--fx-w", "--fx-ml", "--fx-mr", "--fx-mt", "--fx-mb", "--fx-p", "--fx-r", "--fx-shk", "--fx-shb", "--fx-shm", "--fx-bg"];
  var SH = { soft: "0 1px 2px rgba(0,0,0,.08),0 14px 32px -16px rgba(0,0,0,.4)", strong: "0 2px 6px rgba(0,0,0,.14),0 30px 64px -24px rgba(0,0,0,.6)" };
  var TXT = [["", "Theme"], ["var(--k-mu)", "Muted"], ["var(--k-acci)", "Accent"], ["var(--k-bink)", "Blue"], ["#FFFFFF", "White"], ["#111111", "Black"]];
  var BG = [["", "None"], ["var(--k-chip)", "Subtle"], ["var(--k-inv)", "Inverted"], ["color-mix(in srgb, var(--k-acc) 14%, transparent)", "Accent tint"], ["var(--k-acc)", "Accent"], ["var(--k-gbg)", "Green"]];
  var FONTS = [["", "Theme"], ["var(--mono)", "Mono"], ["ui-serif, Georgia, serif", "Serif"]];

  /* ---------------------------------------------------------------- model */
  function on() { return E.on(); }
  function isLib(b) { return b.getAttribute("data-fx-lib") === "1"; }
  function boxes() { return [].filter.call(main.querySelectorAll(".fxb[data-fx]"), function (b) { return !b.closest('[data-fx-lib="1"]'); }); }
  function blocks(box) { return E.listItems(box).filter(function (b) { return !isLib(b); }); }
  function typeOf(b) { return b.getAttribute("data-fx-t") || ""; }
  function canvas(box) { return box.getAttribute("data-fx-mode") === "canvas"; }
  function laidOut(box) { return canvas(box) && getComputedStyle(box).display === "block"; }   // canvas drawn (frame ≥ 760px)
  function wide() { return main.clientWidth >= 760; }
  function blockOf(el) {
    var b = el && el.closest ? el.closest(".fxk") : null;
    return b && !isLib(b) && b.parentElement && b.parentElement.matches(".fxb[data-fx]") && main.contains(b) ? b : null;
  }
  function byLi(box, id) { return id == null ? null : box.querySelector(':scope > [data-ak-li="' + id + '"]'); }
  function vars(el) {
    var o = {};
    (el.getAttribute("style") || "").split(";").forEach(function (d) { var i = d.indexOf(":"); if (i > 0) { var k = d.slice(0, i).trim(); if (k) o[k] = d.slice(i + 1).trim(); } });
    return o;
  }
  function derive(o) {
    delete o["--fx-shb"]; delete o["--fx-shm"];
    var s = SH[o["--fx-shk"]]; if (s) o[o["--fx-bg"] ? "--fx-shb" : "--fx-shm"] = s;
  }
  function setVars(el, ch) {
    var o = vars(el);
    for (var k in ch) { if (ch[k] == null || ch[k] === "") delete o[k]; else o[k] = String(ch[k]); }
    if (el.classList.contains("fxk")) derive(o);
    E.setAttr(el, { style: Object.keys(o).map(function (k) { return k + ":" + o[k]; }).join(";") });
  }
  function num(v, d) { var n = parseFloat(v); return isFinite(n) ? n : d; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function snap(v, s) { return Math.round(v / s) * s; }
  function kOf(box) { return UW / Math.max(1, box.clientWidth); }
  function boxH(box) { return num(vars(box)["--fx-h"], 600); }
  function bottomOf(box) {
    var k = kOf(box), br = box.getBoundingClientRect(), m = 0;
    blocks(box).forEach(function (b) { var r = b.getBoundingClientRect(); if (r.height) m = Math.max(m, (r.bottom - br.top) * k); });
    return Math.ceil(m);
  }
  /* canvas taller when a block reaches past its bottom. Canvas not drawn here (frame under 760px): estimate from block b's stacked height */
  function grow(box, b) {
    var need;
    if (laidOut(box)) need = bottomOf(box) + 30;
    else if (b && canvas(box) && document.contains(b)) need = num(vars(b)["--fx-y"], 0) + Math.ceil(b.getBoundingClientRect().height * kOf(box)) + 30;
    else return;
    if (need > boxH(box)) setVars(box, { "--fx-h": Math.ceil(need / SNAP) * SNAP });
  }
  function pIdx(box, t) { var P = E.listPristine(box); for (var i = 0; i < P.length; i++) if (P[i].getAttribute("data-fx-t") === t) return i; return -1; }
  function rt() { K.rt(); }

  /* --------------------------------------------------------------- blocks */
  function addBlock(box, t, after) {
    var i = pIdx(box, t);
    if (i < 0) { E.toast("\u26A0 This frame has no " + TYPES[t][0].toLowerCase() + " block to copy from"); return null; }
    var vis = blocks(box), anchor = after || vis[vis.length - 1] || null, cv = canvas(box), live = laidOut(box);
    /* on a narrow screen the canvas isn't drawn, so the new block goes under the whole canvas (not on top of the last block) */
    var y0 = !cv ? 0 : live ? bottomOf(box) : vis.length ? boxH(box) : 0;
    var n = null;
    E.batch(function () {
      n = E.listInsert(box, i, anchor); if (!n) return;
      E.setAttr(n, { "data-fx-lib": "0" });
      if (cv) {
        setVars(n, { "--fx-x": 0, "--fx-y": snap(y0 + (vis.length ? 30 : 40), SNAP), "--fx-cw": TYPES[t][2] });
        grow(box, n);
      }
    });
    rt();
    if (!n) return null;
    setActive(n);
    E.toast("Added " + TYPES[t][0].toLowerCase() + " \u2014 click its text to write, Style for the look");
    if (t === "video" || t === "embed") openStyle(n);
    return n;
  }
  function removeBlock(b) { var box = b.parentElement; E.listOp(box, b, "remove"); hideUI(); rt(); }
  function dupBlock(b) {
    var box = b.parentElement, cv = canvas(box), n = null;
    E.batch(function () {
      n = E.listOp(box, b, "add");
      if (n && cv) { var v = vars(n), w = num(v["--fx-cw"], UW); setVars(n, { "--fx-x": clamp(num(v["--fx-x"], 0) + 20, 0, Math.max(0, UW - w)), "--fx-y": num(v["--fx-y"], 0) + 20 }); grow(box, n); }
    });
    rt(); if (n) setActive(n);
  }
  /* one visible step, stepping over hidden library blocks */
  function moveBlock(b, dir) {
    var box = b.parentElement, vis = blocks(box), i = vis.indexOf(b), t = vis[i + (dir === "prev" ? -1 : 1)];
    if (!t) return;
    var id = b.getAttribute("data-ak-li"), tid = t.getAttribute("data-ak-li");
    E.batch(function () {
      for (var g = 0; g < 40; g++) {
        var all = E.listItems(box), ci = all.indexOf(byLi(box, id)), ti = all.indexOf(byLi(box, tid));
        if (ci < 0 || ti < 0 || (dir === "prev" ? ci < ti : ci > ti)) break;
        E.listOp(box, all[ci], dir);
      }
    });
    rt(); setActive(byLi(box, id));
  }
  /* lazy pictures that haven't loaded yet measure 0px tall — load them before the canvas copies the layout */
  function imgsReady(box) {
    var pend = [].filter.call(box.querySelectorAll("img"), function (im) { return !im.closest('[data-fx-lib="1"]') && im.getAttribute("src") && !(im.complete && im.naturalWidth); });
    if (!pend.length) return Promise.resolve();
    E.toast("Loading the pictures in this frame\u2026");
    return new Promise(function (res) {
      var left = pend.length, done = false, flip = [];
      function one() { if (--left <= 0) fin(); }
      function fin() { if (done) return; done = true; flip.forEach(function (im) { im.setAttribute("loading", "lazy"); }); res(); }
      pend.forEach(function (im) {
        if (im.getAttribute("loading") === "lazy") { im.setAttribute("loading", "eager"); flip.push(im); }
        if (im.complete) { one(); return; }          // loaded already (an SVG without a size) or broken
        im.addEventListener("load", one, { once: true }); im.addEventListener("error", one, { once: true });
      });
      setTimeout(fin, 4000);
    });
  }
  var modeBusy = false;
  function setMode(box, mode) {
    if ((mode === "canvas") === canvas(box) || modeBusy) return;
    if (mode === "canvas") {
      if (!wide()) { E.toast("\u26A0 Canvas needs a wider screen to arrange \u2014 open this page on a laptop or tablet"); rows(); return; }
      modeBusy = true;
      imgsReady(box).then(function () { modeBusy = false; if (!canvas(box) && document.contains(box)) toCanvas(box); });
      return;
    }
    toBlocks(box);
  }
  function toCanvas(box) {
    /* lay the blocks out on a 1000px-wide frame for a moment, so 1 canvas unit = 1px at text size 16 — the canvas then
       looks exactly like the blocks did, scaled to the frame's width */
    var ow = box.style.width, om = box.style.maxWidth, row = box.querySelector(":scope > .aks-fxadd");
    box.style.width = UW + "px"; box.style.maxWidth = "none"; if (row) row.style.display = "none";
    box.setAttribute("data-fx-measure", "");          // same screens / caption / gap sizes the canvas uses (page CSS), at 1 unit = 1px
    var br = box.getBoundingClientRect(), vis = blocks(box), pos = vis.map(function (b) { var r = b.getBoundingClientRect(); return { b: b, r: r }; });
    box.removeAttribute("data-fx-measure");
    box.style.width = ow; box.style.maxWidth = om; if (row) row.style.display = "";
    if (!box.getAttribute("style")) box.removeAttribute("style");
    E.batch(function () {
      pos.forEach(function (p) {
        setVars(p.b, { "--fx-x": clamp(Math.round(p.r.left - br.left), 0, UW - 40), "--fx-y": Math.max(0, Math.round(p.r.top - br.top)), "--fx-cw": clamp(Math.round(p.r.width), 40, UW) });
      });
      setVars(box, { "--fx-h": Math.max(200, Math.ceil(br.height / SNAP) * SNAP + 20) });
      E.setAttr(box, { "data-fx-mode": "canvas" });
    });
    E.toast("Canvas \u2014 drag \u2807 to move a block, its right edge to resize");
    rt(); soon();
  }
  function toBlocks(box) {
    var order = blocks(box).map(function (b) { var v = vars(b); return { id: b.getAttribute("data-ak-li"), y: num(v["--fx-y"], 0), x: num(v["--fx-x"], 0) }; })
      .sort(function (a, c) { return a.y - c.y || a.x - c.x; });
    E.batch(function () {
      order.forEach(function (o, i) {
        for (var g = 0; g < 60; g++) { var cur = blocks(box), ci = cur.indexOf(byLi(box, o.id)); if (ci <= i) break; E.listOp(box, cur[ci], "prev"); }
      });
      E.setAttr(box, { "data-fx-mode": "blocks" });
    });
    E.toast("Blocks \u2014 top to bottom, in the order they sat on the canvas");
    rt(); soon();
  }
  function fitHeight(box) { if (!laidOut(box)) return; setVars(box, { "--fx-h": Math.max(120, Math.ceil((bottomOf(box) + 30) / SNAP) * SNAP) }); place(); }

  /* ---------------------------------------------------- frame: add a blank one */
  function starterIdx() {
    var P = E.listPristine(main);
    for (var i = 0; i < P.length; i++) if (P[i].hasAttribute("data-frame") && P[i].querySelector(".fxb[data-fx]")) return i;
    return -1;
  }
  function canAdd() { return starterIdx() >= 0; }
  function addFrame() {
    var i = starterIdx(); if (i < 0) return null;
    var fs = K.frames(), n = null;
    E.batch(function () {
      n = E.listInsert(main, i, fs[fs.length - 1] || null);
      if (n && E.hidden(n)) E.hide(n, false);
      K.renumber();
    });
    rt();
    if (!n) return null;
    if (!on() && E.toggle) E.toggle();
    setTimeout(function () { K.jump(n); }, 60);
    E.toast("Free frame added \u2014 add blocks, or switch it to Canvas");
    soon();
    return n;
  }

  /* ------------------------------------------------------------------ css */
  function css() {
    if (document.getElementById("aks-fx-css")) return;
    document.head.appendChild(h("style", { id: "aks-fx-css", html: [
      "body.aks-editing .fxb[data-fx-mode=\"canvas\"]{outline:1px dashed color-mix(in srgb,var(--k-blue,#0C8CE9) 60%,transparent);outline-offset:6px;background-image:radial-gradient(circle,var(--k-dot,#333) 1px,transparent 1.4px);background-size:20px 20px}",
      ".aks-fxadd{flex:0 0 100%;order:999999;display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:6px;border:1.5px dashed var(--k-ln,#373634);border-radius:12px;font:600 12px/1 'Inter',system-ui,sans-serif;color:var(--k-mu,#aaa)}",
      ".aks-fxadd .fxa-add{display:inline-flex;align-items:center;gap:7px;height:34px;padding:0 14px;border-radius:9px;border:0;background:var(--k-blue,#0C8CE9);color:#fff;font:inherit;cursor:pointer}",
      ".aks-fxadd .fxa-add:hover{background:var(--k-blue2,#0B76D1)}.aks-fxadd svg{width:15px;height:15px}",
      ".aks-fxadd .fxa-sp{flex:1}.aks-fxadd .fxa-l{padding:0 2px 0 6px}",
      ".aks-fxadd .fxa-gh{height:32px;padding:0 12px;border-radius:8px;border:1px solid var(--k-ln,#373634);background:transparent;color:var(--k-ink,#fff);font:inherit;cursor:pointer}",
      ".aks-fxadd .fxa-gh:hover{background:var(--k-chip,#262626)}",
      "@container cs (min-width:760px){.fxb[data-fx-mode=\"canvas\"]>.aks-fxadd{position:absolute;left:0;right:0;top:calc(100% + 14px)}body.aks-editing .fxb[data-fx-mode=\"canvas\"]{margin-bottom:58px}}",
      /* measuring for Canvas: the page's canvas sizes at 1 unit = 1px (keep in step with the case pages' free frame CSS) */
      ".fxb[data-fx-measure] .stage{max-height:none}.fxb[data-fx-measure] .stage.strip{aspect-ratio:16/10}.fxb[data-fx-measure] .fxk .caps{margin-top:12px}" +
      ".fxb[data-fx-measure] .cap-t{font-size:20px}.fxb[data-fx-measure] .cap-d{margin-top:4px;font-size:15px}.fxb[data-fx-measure] .fx-gal{gap:14px}.fxb[data-fx-measure] .fx-it{gap:36px}",
      ".aks-fxseg{display:flex;flex-wrap:wrap;gap:3px;padding:3px;border-radius:9px;background:color-mix(in srgb,var(--text,#fff) 7%,transparent)}",
      ".aks-fxseg button{flex:1 0 auto;height:28px;padding:0 9px;border:0;border-radius:7px;background:transparent;color:var(--muted,#C9C8C6);font:600 11.5px/1 'Inter',system-ui,sans-serif;cursor:pointer}",
      ".aks-fxseg button:hover{color:var(--text,#fff)}.aks-fxseg button.on{background:var(--surface,#1D1C1A);color:var(--text,#fff);box-shadow:0 1px 3px rgba(0,0,0,.3)}",
      ".aks-fxadd .aks-fxseg{flex:none;flex-wrap:nowrap}.aks-fxadd .aks-fxseg button{color:var(--k-mu,#aaa)}.aks-fxadd .aks-fxseg button.on{background:var(--k-fr,#111);color:var(--k-ink,#fff)}",
      /* block toolbar + selection */
      ".aks-fxbar{position:fixed;z-index:2147482992;display:none;align-items:center;gap:1px;padding:3px;border-radius:10px;background:var(--surface,#1D1C1A);border:1px solid var(--line,#373634);box-shadow:0 10px 28px rgba(0,0,0,.32);font:600 12px/1 'Inter',system-ui,sans-serif;color:var(--muted,#C9C8C6)}",
      ".aks-fxbar .fxt-nm{display:inline-flex;align-items:center;gap:6px;padding:0 8px 0 6px;color:var(--text,#fff);white-space:nowrap}.aks-fxbar .fxt-nm svg{width:14px;height:14px;color:var(--muted,#C9C8C6)}",
      ".aks-fxbar button{display:inline-flex;align-items:center;justify-content:center;gap:5px;height:30px;min-width:30px;padding:0 7px;border:0;border-radius:7px;background:transparent;color:inherit;font:inherit;cursor:pointer}",
      ".aks-fxbar button:hover{background:color-mix(in srgb,var(--text,#fff) 9%,transparent);color:var(--text,#fff)}.aks-fxbar button.dgr:hover{color:#f87171}",
      ".aks-fxbar button[disabled]{opacity:.3;pointer-events:none}.aks-fxbar svg{width:15px;height:15px;flex:none}",
      ".aks-fxbar .fxt-grip{cursor:grab;touch-action:none;color:var(--k-bink,#4DB0FF)}.aks-fxbar .fxt-grip:active{cursor:grabbing}",
      ".aks-fxbar .fxt-sep{width:1px;height:18px;margin:0 3px;background:var(--line,#373634)}",
      "@media(pointer:coarse){.aks-fxbar button{height:40px;min-width:40px}}",
      "@media(max-width:560px){.aks-fxbar .fxt-lb{display:none}}",
      ".aks-fxsel{position:fixed;z-index:2147482991;display:none;pointer-events:none;border:1.5px dashed var(--k-blue,#0C8CE9);border-radius:4px}",
      ".aks-fxsel.cv{border-style:solid}.aks-fxsel.dr{border-color:var(--k-bink,#4DB0FF)}",
      ".aks-fxrs{position:absolute;right:-7px;top:50%;width:12px;height:34px;margin-top:-17px;border-radius:6px;background:#fff;border:1.5px solid var(--k-blue,#0C8CE9);pointer-events:auto;cursor:ew-resize;touch-action:none;display:none}",
      ".aks-fxrs::after{content:'';position:absolute;inset:-10px -12px}.aks-fxsel.cv .aks-fxrs{display:block}",
      ".aks-fxpos{position:absolute;left:-1px;top:calc(100% + 6px);padding:3px 6px;border-radius:4px;background:var(--k-blue2,#0B76D1);color:#fff;font:500 10.5px/1.2 ui-monospace,monospace;white-space:nowrap;display:none}.aks-fxsel.dr .aks-fxpos{display:block}",
      ".aks-fxhh{position:fixed;z-index:2147482990;display:none;height:14px;cursor:ns-resize;touch-action:none}",
      ".aks-fxhh span{position:absolute;left:50%;top:50%;width:64px;height:6px;margin:-3px 0 0 -32px;border-radius:6px;background:var(--k-blue,#0C8CE9);box-shadow:0 0 0 2px var(--k-fr,#0A0A0A)}",
      ".aks-fxhh:hover span{background:var(--k-bink,#4DB0FF)}",
      /* add a block */
      ".aks-fxpk{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:4px 0 6px}",
      "@media(min-width:621px){.aks-m.aks-fxpm{width:min(660px,100%)}}",
      "@media(max-width:520px){.aks-fxpk{grid-template-columns:repeat(2,minmax(0,1fr))}}",
      ".aks-fxpk button{display:grid;grid-template-columns:28px minmax(0,1fr);gap:2px 10px;align-items:center;text-align:left;padding:11px 12px;border-radius:12px;border:1px solid var(--line,#373634);background:transparent;color:var(--text,#fff);font:600 .84rem/1.25 'Inter',system-ui,sans-serif;cursor:pointer;transition:border-color .15s,background .15s}",
      ".aks-fxpk button:hover,.aks-fxpk button:focus-visible{border-color:var(--accent,#E5783A);background:color-mix(in srgb,var(--accent,#E5783A) 8%,transparent);outline:none}",
      ".aks-fxpk .fxp-i{grid-row:span 2;width:28px;height:28px;border-radius:8px;display:grid;place-items:center;background:color-mix(in srgb,var(--text,#fff) 7%,transparent)}.aks-fxpk svg{width:16px;height:16px}",
      ".aks-fxpk small{font-weight:500;font-size:.7rem;color:var(--muted,#C9C8C6)}",
      /* style inspector */
      ".aks-fxi{position:fixed;z-index:2147482993;right:16px;top:64px;width:324px;max-height:calc(100vh - 160px);display:flex;flex-direction:column;background:var(--surface,#1D1C1A);color:var(--text,#fff);border:1px solid var(--line,#373634);border-radius:16px;box-shadow:0 24px 60px -18px rgba(0,0,0,.6);font:500 12.5px/1.4 'Inter',system-ui,sans-serif;animation:aksfxi .22s cubic-bezier(.2,.9,.25,1)}",
      "@keyframes aksfxi{from{opacity:0;transform:translateX(14px)}}",
      "@media(max-width:620px){.aks-fxi{left:8px;right:8px;top:auto;bottom:calc(74px + env(safe-area-inset-bottom));width:auto;max-height:54vh;animation-name:aksfxu}}",
      "@keyframes aksfxu{from{opacity:0;transform:translateY(14px)}}",
      "@media (prefers-reduced-motion:reduce){.aks-fxi{animation:none}}",
      ".aks-fxi .fxi-hd{flex:none;display:flex;align-items:center;gap:9px;padding:10px 8px 10px 14px;border-bottom:1px solid var(--line,#373634)}",
      ".aks-fxi .fxi-hd b{flex:1;min-width:0;font-size:13.5px;font-weight:650}.aks-fxi .fxi-hd small{display:block;font-weight:500;font-size:11px;color:var(--muted,#C9C8C6)}",
      ".aks-fxi .fxi-ic{flex:none;width:28px;height:28px;border-radius:8px;display:grid;place-items:center;background:color-mix(in srgb,var(--text,#fff) 7%,transparent)}.aks-fxi .fxi-ic svg{width:15px;height:15px}",
      ".aks-fxi .fxi-x{flex:none;width:36px;height:36px;border:0;border-radius:9px;background:transparent;color:var(--muted,#C9C8C6);display:grid;place-items:center;cursor:pointer}.aks-fxi .fxi-x:hover{background:color-mix(in srgb,var(--text,#fff) 8%,transparent);color:var(--text,#fff)}.aks-fxi .fxi-x svg{width:16px;height:16px}",
      ".aks-fxi .fxi-body{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:4px 14px 8px}",
      ".aks-fxi .fxi-sec{padding:10px 0 4px}.aks-fxi .fxi-sec+.fxi-sec{border-top:1px solid color-mix(in srgb,var(--line,#373634) 70%,transparent)}",
      ".aks-fxi .fxi-st{font-size:10.5px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted,#C9C8C6);margin:2px 0 10px}",
      ".aks-fxi .fxi-r{display:grid;grid-template-columns:74px minmax(0,1fr);align-items:center;gap:8px;min-height:34px;margin-bottom:8px}",
      ".aks-fxi .fxi-l{font-size:11.5px;color:var(--muted,#C9C8C6)}.aks-fxi .fxi-c{min-width:0;display:grid;gap:6px}",
      ".aks-fxi .fxi-sw{display:flex;flex-wrap:wrap;gap:6px;align-items:center}",
      ".aks-fxi .fxi-sw button,.aks-fxi .fxi-sw input{width:28px;height:28px;padding:0;border-radius:8px;border:2px solid transparent;cursor:pointer;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--text,#fff) 20%,transparent);background-color:transparent;display:grid;place-items:center;color:var(--muted,#C9C8C6)}",
      ".aks-fxi .fxi-sw button.on,.aks-fxi .fxi-sw input.on{border-color:var(--accent,#E5783A)}.aks-fxi .fxi-sw svg{width:14px;height:14px}",
      ".aks-fxi .fxi-rg{display:flex;align-items:center;gap:10px}.aks-fxi .fxi-rg input{flex:1;min-width:0;accent-color:var(--accent,#E5783A)}",
      ".aks-fxi .fxi-rg b{min-width:44px;text-align:right;font:600 11px ui-monospace,monospace;color:var(--text,#fff)}",
      ".aks-fxi .fxi-in{width:100%;height:34px;padding:0 10px;border-radius:8px;border:1px solid var(--line,#373634);background:var(--bg,#0A0A0A);color:var(--text,#fff);font:500 16px 'Inter',system-ui,sans-serif}",
      "@media(min-width:621px){.aks-fxi .fxi-in{font-size:12.5px}}.aks-fxi .fxi-in:focus{outline:none;border-color:var(--accent,#E5783A)}",
      ".aks-fxi .fxi-3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}.aks-fxi .fxi-3 label{display:grid;gap:3px;font-size:10.5px;font-weight:600;color:var(--muted,#C9C8C6)}",
      ".aks-fxi .fxi-med{display:grid;grid-template-columns:64px minmax(0,1fr);gap:8px;align-items:center;margin-bottom:8px}",
      ".aks-fxi .fxi-th{position:relative;width:64px;height:44px;border-radius:7px;overflow:hidden;padding:0;border:0;outline:1px solid var(--line,#373634);background:var(--bg,#0A0A0A);cursor:pointer}",
      ".aks-fxi .fxi-th:hover,.aks-fxi .fxi-th:focus-visible{outline:2px solid var(--accent,#E5783A)}.aks-fxi .fxi-th img{width:100%;height:100%;object-fit:cover;display:block}",
      ".aks-fxi .fxi-th span{position:absolute;left:3px;bottom:3px;padding:2px 4px;border-radius:4px;background:rgba(0,0,0,.66);color:#fff;font:600 9px/1 ui-monospace,monospace}",
      ".aks-fxi .fxi-bt{display:inline-flex;align-items:center;justify-content:center;gap:6px;height:34px;padding:0 12px;border-radius:9px;border:1px solid var(--line,#373634);background:transparent;color:var(--text,#fff);font:600 12px 'Inter',system-ui,sans-serif;cursor:pointer}",
      ".aks-fxi .fxi-bt:hover{background:color-mix(in srgb,var(--text,#fff) 7%,transparent)}.aks-fxi .fxi-bt svg{width:14px;height:14px}",
      ".aks-fxi .fxi-bt.pri{background:var(--accent,#E5783A);border-color:transparent;color:#fff}",
      ".aks-fxi .fxi-nt{font-size:11.5px;line-height:1.45;color:var(--muted,#C9C8C6);margin:0 0 10px}",
      ".aks-fxi .fxi-ft{flex:none;display:flex;gap:8px;padding:10px 14px 12px;border-top:1px solid var(--line,#373634)}.aks-fxi .fxi-ft .fxi-bt{flex:1}"
    ].join("\n") }));
  }

  /* --------------------------------------------------------- in-frame rows */
  function segm(opts, cur, fn, cls) {
    var g = h("div", { class: "aks-fxseg " + (cls || ""), role: "group" });
    opts.forEach(function (o) {
      var b = h("button", { type: "button", class: o[0] === cur ? "on" : "", "aria-pressed": o[0] === cur ? "true" : "false", title: o[2] || null }, [o[1]]);
      b.addEventListener("click", function (e) {
        e.preventDefault(); e.stopPropagation();
        [].forEach.call(g.children, function (c) { c.classList.remove("on"); c.setAttribute("aria-pressed", "false"); });
        b.classList.add("on"); b.setAttribute("aria-pressed", "true"); fn(o[0]);
      });
      g.appendChild(b);
    });
    return g;
  }
  function rows() {
    [].forEach.call(document.querySelectorAll(".aks-fxadd"), function (n) { n.remove(); });
    if (!on()) return;
    css();
    boxes().forEach(function (box) {
      var cv = canvas(box);
      var add = h("button", { type: "button", class: "fxa-add" }, [h("span", { html: I.plus }), h("span", {}, ["Add a block"])]);
      add.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); pickType(box, null); });
      var kids = [add, h("span", { class: "fxa-sp" }), h("span", { class: "fxa-l" }, ["Layout"]),
        segm([["blocks", "Blocks", "Rows that wrap \u2014 give blocks a width to sit side by side"], ["canvas", "Canvas", "Place blocks anywhere"]], cv ? "canvas" : "blocks", function (v) { setMode(box, v); })];
      if (cv && laidOut(box)) {
        var fit = h("button", { type: "button", class: "fxa-gh", title: "Make the canvas exactly as tall as its blocks" }, ["Fit height"]);
        fit.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); fitHeight(box); });
        kids.push(fit);
      }
      box.appendChild(h("div", { class: "aks-ui aks-fxadd", "data-ak-transient": "" }, kids));
    });
  }

  /* ------------------------------------------------------- pick a block type */
  function pickType(box, after) {
    css();
    K.modal(function (m, close) {
      m.appendChild(h("h3", {}, ["Add a block"]));
      m.appendChild(h("div", { class: "aks-cpsub" }, [after ? "It goes after this block." : "It goes at the end of the frame. Move, style or switch the frame to Canvas afterwards."]));
      var g = h("div", { class: "aks-fxpk" });
      ORDER.forEach(function (t) {
        var T = TYPES[t];
        var b = h("button", { type: "button" }, [h("span", { class: "fxp-i", html: IC[t] }), h("span", {}, [T[0]]), h("small", {}, [T[1]])]);
        b.addEventListener("click", function () { close(); addBlock(box, t, after); });
        g.appendChild(b);
      });
      m.appendChild(g);
      m.appendChild(h("div", { class: "aks-acts", style: "border:0;padding:8px 0 0" }, [K.btn("Cancel", close)]));
      var f = g.querySelector("button"); if (f) f.focus();
    }, "wide aks-fxpm");
  }

  /* ------------------------------------------------ toolbar + selection UI */
  var bar = null, sel = null, rsz = null, pos = null, hh = null, act = null, actBox = null, actId = null, hideT = 0, drag = null, raf = 0;
  function ui() {
    if (bar) return;
    css();
    bar = h("div", { class: "aks-ui aks-fxbar", "data-ak-transient": "", role: "toolbar", "aria-label": "Block" });
    sel = h("div", { class: "aks-ui aks-fxsel", "data-ak-transient": "" });
    rsz = h("span", { class: "aks-fxrs", title: "Drag to change the width", "aria-label": "Resize block" });
    pos = h("span", { class: "aks-fxpos" });
    sel.appendChild(rsz); sel.appendChild(pos);
    hh = h("div", { class: "aks-ui aks-fxhh", "data-ak-transient": "", title: "Drag to change the canvas height" }, [h("span")]);
    document.body.appendChild(sel); document.body.appendChild(hh); document.body.appendChild(bar);
    rsz.addEventListener("pointerdown", function (e) { if (act) startDrag(e, act, "w"); });
    hh.addEventListener("pointerdown", function (e) { if (actBox) startDrag(e, actBox, "h"); });
    bar.addEventListener("pointerover", function () { clearTimeout(hideT); });
  }
  function tbtn(icon, title, fn, off, cls, label) {
    var b = h("button", { type: "button", title: title, "aria-label": title, class: cls || "", html: icon + (label ? '<span class="fxt-lb">' + label + "</span>" : "") });
    b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); fn(); });
    if (off) b.disabled = true;
    return b;
  }
  function setActive(b) {
    if (!b || !document.contains(b) || !on()) { hideUI(); return; }
    ui();
    act = b; actBox = b.parentElement; actId = b.getAttribute("data-ak-li");
    paintBar(); place();
    if (ins && insFor !== b) { insFor = b; paintIns(); }
  }
  function paintBar() {
    if (!bar || !act) return;
    bar.innerHTML = "";
    var box = actBox, cv = laidOut(box), vis = blocks(box), i = vis.indexOf(act), t = typeOf(act), T = TYPES[t] || ["Block"];
    if (cv) {
      var g = h("button", { type: "button", class: "fxt-grip", title: "Drag to move \u00b7 arrow keys nudge (Shift = 1)", "aria-label": "Move block", html: IC.grip });
      g.addEventListener("pointerdown", function (e) { startDrag(e, act, "move"); });
      g.addEventListener("keydown", function (e) {
        var d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return;
        e.preventDefault(); e.stopPropagation();
        var s = e.shiftKey ? 1 : SNAP, v = vars(act), w = num(v["--fx-cw"], UW), b = act;
        E.batch(function () { setVars(b, { "--fx-x": clamp(num(v["--fx-x"], 0) + d[0] * s, 0, Math.max(0, UW - w)), "--fx-y": Math.max(0, num(v["--fx-y"], 0) + d[1] * s) }); grow(box); });
        place();
      });
      bar.appendChild(g);
    }
    bar.appendChild(h("span", { class: "fxt-nm", html: (IC[t] || "") }, [T[0]]));
    bar.appendChild(h("span", { class: "fxt-sep" }));
    bar.appendChild(tbtn(IC.style, "Style \u2014 size, colour, width, spacing, fill", function () { openStyle(act); }, false, "", "Style"));
    bar.appendChild(tbtn(I.plus, "Add a block after this one", function () { pickType(box, act); }));
    bar.appendChild(tbtn(I.up, cv ? "Send back" : "Move up", function () { moveBlock(act, "prev"); }, i <= 0));
    bar.appendChild(tbtn(I.down, cv ? "Bring forward" : "Move down", function () { moveBlock(act, "next"); }, i >= vis.length - 1));
    bar.appendChild(tbtn(IC.copy, "Duplicate", function () { dupBlock(act); }));
    bar.appendChild(tbtn(I.trash, "Remove block", function () { removeBlock(act); }, false, "dgr"));
  }
  function hideUI() {
    act = null;
    if (bar) { bar.style.display = "none"; sel.style.display = "none"; hh.style.display = "none"; }
  }
  function place() {
    if (!bar) return;
    if (act && !document.contains(act)) { var re = actBox && document.contains(actBox) ? byLi(actBox, actId) : null; if (re) { act = re; paintBar(); } else { hideUI(); return; } }
    if (!act || !on()) { hideUI(); return; }
    var r = act.getBoundingClientRect(), cv = laidOut(actBox);
    if (!r.width || r.bottom < 0 || r.top > innerHeight) { bar.style.display = "none"; sel.style.display = "none"; }
    else {
      sel.style.display = "block";
      sel.style.left = (r.left - 4) + "px"; sel.style.top = (r.top - 4) + "px"; sel.style.width = (r.width + 8) + "px"; sel.style.height = (r.height + 8) + "px";
      sel.classList.toggle("cv", cv);
      bar.style.display = "flex";
      /* above the block; else under it; a tall block keeps the bar pinned near its top (never down behind the admin bar) */
      var bw = bar.offsetWidth, bh = bar.offsetHeight, top = r.top - bh - 10;
      if (top < 58) top = r.bottom + 10 + bh <= innerHeight - 84 ? r.bottom + 10 : clamp(r.top + 8, 58, Math.max(58, innerHeight - bh - 84));
      bar.style.top = Math.max(8, top) + "px";
      bar.style.left = clamp(r.right - bw, 8, Math.max(8, innerWidth - bw - 8)) + "px";
    }
    if (cv && actBox) {
      var br = actBox.getBoundingClientRect();
      if (br.bottom > 0 && br.bottom < innerHeight) {
        hh.style.display = "block"; hh.style.left = br.left + "px"; hh.style.width = br.width + "px"; hh.style.top = (br.bottom - 7) + "px";
      } else hh.style.display = "none";
    } else hh.style.display = "none";
  }
  function placeSoon() { if (raf) return; raf = requestAnimationFrame(function () { raf = 0; place(); }); }

  /* drag: "move" (grip) · "w" (right edge) on a block · "h" (bottom bar) on the canvas */
  function startDrag(e, el, mode) {
    if (e.button > 0) return;
    e.preventDefault(); e.stopPropagation();
    var box = mode === "h" ? el : el.parentElement; if (!laidOut(box)) return;
    var k = kOf(box), v = vars(el), px = e.clientX, py = e.clientY, tgt = e.currentTarget;
    var x0 = num(v["--fx-x"], 0), y0 = num(v["--fx-y"], 0), w0 = num(v["--fx-cw"], UW), h0 = num(v["--fx-h"], 600), minH = mode === "h" ? bottomOf(box) + 10 : 0;
    var cur = {}, moved = false;
    try { tgt.setPointerCapture(e.pointerId); } catch (x) {}
    drag = { el: el }; sel.classList.add("dr"); clearTimeout(hideT);
    function mv(ev) {
      var dx = (ev.clientX - px) * k, dy = (ev.clientY - py) * k, s = ev.altKey ? 1 : SNAP;
      if (Math.abs(ev.clientX - px) + Math.abs(ev.clientY - py) > 2) moved = true;
      if (mode === "move") cur = { "--fx-x": clamp(snap(x0 + dx, s), 0, Math.max(0, UW - Math.min(w0, UW))), "--fx-y": Math.max(0, snap(y0 + dy, s)) };
      else if (mode === "w") cur = { "--fx-cw": clamp(snap(w0 + dx, s), 60, UW - x0) };
      else cur = { "--fx-h": Math.max(minH, snap(h0 + dy, s)) };
      for (var key in cur) el.style.setProperty(key, cur[key]);
      pos.textContent = mode === "move" ? "x " + cur["--fx-x"] + " \u00b7 y " + cur["--fx-y"] : mode === "w" ? "w " + cur["--fx-cw"] : "h " + cur["--fx-h"];
      place();
    }
    function up() {
      tgt.removeEventListener("pointermove", mv); tgt.removeEventListener("pointerup", up); tgt.removeEventListener("pointercancel", up);
      drag = null; sel.classList.remove("dr");
      if (!moved) return;
      E.batch(function () { setVars(el, cur); if (mode !== "h") grow(box); });
      place(); if (ins) paintIns();
    }
    tgt.addEventListener("pointermove", mv); tgt.addEventListener("pointerup", up); tgt.addEventListener("pointercancel", up);
  }

  /* -------------------------------------------------------- style inspector */
  var ins = null, insFor = null;
  function openStyle(b) {
    if (!b) return;
    css(); insFor = b;
    if (!ins) { ins = h("div", { class: "aks-ui aks-fxi", "data-ak-transient": "", role: "dialog", "aria-label": "Block style" }); document.body.appendChild(ins); }
    paintIns();
    if (act !== b) setActive(b);
  }
  function closeIns() { if (ins) ins.remove(); ins = null; insFor = null; }
  function rng(val, min, max, step, unit, onIn, onCh) {
    var inp = h("input", { type: "range", min: String(min), max: String(max), step: String(step) }), out = h("b", {});
    inp.value = String(val); out.textContent = val + unit;
    inp.addEventListener("input", function () { out.textContent = inp.value + unit; onIn(+inp.value); });
    inp.addEventListener("change", function () { onCh(+inp.value); });
    return h("div", { class: "fxi-rg" }, [inp, out]);
  }
  function swatch(list, cur, fn) {
    cur = cur || "";
    var g = h("div", { class: "fxi-sw" }), known = false;
    list.forEach(function (o) {
      var isOn = o[0] === cur; if (isOn) known = true;
      var b = h("button", { type: "button", title: o[1], "aria-label": o[1], "aria-pressed": isOn ? "true" : "false", class: isOn ? "on" : "", style: o[0] ? "background:" + o[0] : "", html: o[0] ? "" : IC.none });
      b.addEventListener("click", function () { fn(o[0]); });
      g.appendChild(b);
    });
    var pk = h("input", { type: "color", title: "Custom colour", "aria-label": "Custom colour", class: !known && cur ? "on" : "" });
    pk.value = /^#[0-9a-f]{6}$/i.test(cur) ? cur : "#888888";
    pk.addEventListener("change", function () { fn(pk.value); });
    g.appendChild(pk);
    return g;
  }
  function numF(label, val, min, max, fn) {
    var i = h("input", { type: "number", class: "fxi-in", min: String(min), max: String(max), step: "10", inputmode: "numeric" });
    i.value = String(Math.round(val));
    i.addEventListener("change", function () { var n = parseFloat(i.value); if (isFinite(n)) fn(clamp(Math.round(n), min, max)); });
    return h("label", {}, [label, i]);
  }
  function txtF(val, ph, fn, type) {
    var i = h("input", { type: type || "text", class: "fxi-in", placeholder: ph || "", spellcheck: "false" });
    i.value = val || "";
    i.addEventListener("change", function () { fn(i.value.trim()); });
    i.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); i.blur(); } });
    return i;
  }
  function fbtn(label, fn, icon, cls) {
    var b = h("button", { type: "button", class: "fxi-bt " + (cls || ""), html: (icon || "") + "<span></span>" });
    b.lastChild.textContent = label;
    b.addEventListener("click", function (e) { e.preventDefault(); fn(); });
    return b;
  }
  function medRow(im, label) {
    var th = h("button", { type: "button", class: "fxi-th", title: "Replace " + label.toLowerCase(), "aria-label": "Replace " + label.toLowerCase() }, [h("img", { src: im.currentSrc || im.getAttribute("src") || "", alt: "" }), h("span", {}, [label])]);
    th.addEventListener("click", function () {
      K.pickFiles("image/*").then(function (fs) {
        if (!fs[0]) return;
        return K.askImg(fs[0]).then(function (r) { if (r && r.url) { E.setImg(im, r.url); rt(); paintIns(); } });
      });
    });
    var alt = txtF(im.getAttribute("alt") || "", "Describe it (alt text)", function (v) { E.setAttr(im, { alt: v }); });
    alt.setAttribute("aria-label", label + " \u2014 alt text");
    return h("div", { class: "fxi-med" }, [th, alt]);
  }
  function embedURL(u) {
    u = String(u || "").trim(); if (!u) return "";
    if (!/^https?:\/\//i.test(u)) u = "https://" + u;
    var m;
    if ((m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{6,})/i.exec(u))) return "https://www.youtube-nocookie.com/embed/" + m[1];
    if ((m = /vimeo\.com\/(?:video\/)?(\d+)/i.exec(u))) return "https://player.vimeo.com/video/" + m[1];
    if ((m = /loom\.com\/(?:share|embed)\/([\w-]+)/i.exec(u))) return "https://www.loom.com/embed/" + m[1];
    if (/figma\.com\/embed/i.test(u)) return u;
    if (/figma\.com\/(file|design|proto|board|slides|deck|make)\//i.test(u)) return "https://www.figma.com/embed?embed_host=share&url=" + encodeURIComponent(u);
    return u;
  }
  function paintIns() {
    if (!ins) return;
    var b = insFor;
    if (b && !document.contains(b)) { var re = b.parentElement && document.contains(b.parentElement) ? byLi(b.parentElement, b.getAttribute("data-ak-li")) : (actBox && document.contains(actBox) ? byLi(actBox, b.getAttribute("data-ak-li")) : null); b = insFor = re; }
    if (!b) { closeIns(); return; }
    var old = ins.querySelector(".fxi-body"), y = old ? old.scrollTop : 0;
    ins.innerHTML = "";
    var box = b.parentElement, t = typeOf(b), T = TYPES[t] || ["Block", ""], v = vars(b), cv = canvas(box), media = !!MEDIA_T[t];
    function live(k, val) { b.style.setProperty(k, val); placeSoon(); }
    function commit(o) { E.batch(function () { setVars(b, o); if (canvas(box)) grow(box, b); }); paintIns(); placeSoon(); }
    var x = h("button", { type: "button", class: "fxi-x", title: "Close (Esc)", "aria-label": "Close style", html: I.x });
    x.addEventListener("click", closeIns);
    ins.appendChild(h("div", { class: "fxi-hd" }, [h("span", { class: "fxi-ic", html: IC[t] || "" }), h("b", {}, [T[0], h("small", {}, ["Style \u00b7 saved on this device until you publish"])]), x]));
    var body = h("div", { class: "fxi-body" }); ins.appendChild(body);
    function S(title, kids) { if (kids.length) body.appendChild(h("div", { class: "fxi-sec" }, [h("div", { class: "fxi-st" }, [title])].concat(kids))); }
    function R(label, ctl) { return h("div", { class: "fxi-r" }, [h("span", { class: "fxi-l" }, [label]), h("div", { class: "fxi-c" }, [].concat(ctl))]); }
    function note(s) { return h("p", { class: "fxi-nt" }, [s]); }

    /* content */
    var C = [];
    if (t === "image" || t === "gallery" || t === "imagetext" || t === "compare") {
      [].forEach.call(b.querySelectorAll("img"), function (im, i) {
        C.push(medRow(im, t === "compare" ? (im.classList.contains("cmp-b") ? "Before" : "After") : t === "gallery" ? "Image " + (i + 1) : "Image"));
      });
    }
    if (t === "gallery") {
      C.push(R("Columns", segm([["", "2"], ["3", "3"], ["4", "4"]], v["--fx-cols"] || "", function (c) { commit({ "--fx-cols": c || null }); })));
      var gal = b.querySelector(".fx-gal");
      if (gal) C.push(fbtn("Add an image", function () {
        var its = E.listItems(gal); if (!its.length) return;
        var n = E.listOp(gal, its[its.length - 1], "add"), im = n && n.querySelector("img");
        paintIns(); if (!im) return;
        K.pickFiles("image/*").then(function (fs) { if (!fs[0]) return; return K.askImg(fs[0]).then(function (r) { if (r && r.url) { E.setImg(im, r.url); paintIns(); } }); });
      }, I.plus));
    }
    if (t === "image" || t === "gallery" || t === "imagetext") {
      var A = t === "image" ? [["", "Original"], ["16/9", "16:9"], ["4/3", "4:3"], ["1/1", "1:1"], ["3/4", "3:4"]] : [["", "4:3"], ["16/9", "16:9"], ["1/1", "1:1"], ["3/4", "3:4"], ["auto", "Original"]];
      C.push(R("Shape", segm(A, v["--fx-ar"] || "", function (a) { commit({ "--fx-ar": a || null }); })));
      if (v["--fx-ar"] !== "auto" && !(t === "image" && !v["--fx-ar"])) C.push(R("Fit", segm([["", "Fill"], ["contain", "Whole picture"]], v["--fx-fit"] || "", function (f) { commit({ "--fx-fit": f || null }); })));
    }
    if (t === "imagetext") {
      C.push(R("Image", segm([["0", "Left"], ["1", "Right"]], b.getAttribute("data-fx-flip") === "1" ? "1" : "0", function (s) { E.setAttr(b, { "data-fx-flip": s }); paintIns(); placeSoon(); })));
      C.push(R("Image size", segm([["0.67fr", "40%"], ["", "50%"], ["1.5fr", "60%"]], v["--fx-split"] || "", function (s) { commit({ "--fx-split": s || null }); })));
    }
    if (t === "compare") {
      var cmp = b.querySelector(".cmp");
      if (cmp) C.push(R("Split", segm([["x", "Side by side"], ["y", "Top / bottom"]], cmp.getAttribute("data-dir") === "y" ? "y" : "x", function (d) { E.setAttr(cmp, { "data-dir": d }); rt(); E.toast("Saved \u2014 the slider shows it after a reload"); })));
      [].forEach.call(b.querySelectorAll(".cmp-t"), function (lb) {
        C.push(R(lb.getAttribute("data-side") === "b" ? "Left label" : "Right label", txtF(lb.textContent, "Empty = no label", function (s) { E.setText(lb, s); })));
      });
    }
    if (t === "video") {
      var vid = b.querySelector("video");
      if (vid) {
        var src = vid.getAttribute("src") || "";
        C.push(note(src ? (/^data:/.test(src) ? "Your uploaded clip \u2014 it ships with Publish as its own file." : "Plays " + src.replace(/^https?:\/\//, "").slice(0, 60)) : "No video yet. MP4 or WebM, best under 20 MB. YouTube or Vimeo? Use an Embed block."));
        C.push(fbtn(src ? "Replace the video" : "Upload a video", function () {
          K.pickFiles("video/mp4,video/webm").then(function (fs) {
            var f = fs[0]; if (!f) return;
            var go = f.size > 25e6 ? E.confirm({ title: "This video is " + Math.round(f.size / 1e6) + " MB", sub: "Big files load slowly on phones. A clip under 20 MB (H.264 MP4) plays faster. Use it anyway?", ok: "Use it" }) : Promise.resolve(true);
            return go.then(function (ok) { if (!ok) return; return E.readDataURL(f).then(function (u) { E.setAttr(vid, { src: u }); rt(); paintIns(); E.toast("Video added"); }); });
          });
        }, IC.film, "pri"));
        C.push(R("Or a link", txtF(/^data:/.test(src) ? "" : src, "https://\u2026/clip.mp4", function (u) {
          if (!u) return;
          if (/youtu|vimeo|loom/i.test(u)) { E.toast("\u26A0 YouTube, Vimeo and Loom go in an Embed block"); return; }
          if (!/^https?:\/\//i.test(u)) u = "https://" + u;
          E.setAttr(vid, { src: u }); rt(); paintIns();
        }, "url")));
        var pst = h("img", {}); pst.setAttribute("src", vid.getAttribute("poster") || "");
        var th = h("button", { type: "button", class: "fxi-th", title: "Replace the cover picture", "aria-label": "Replace the cover picture" }, [pst, h("span", {}, ["Cover"])]);
        th.addEventListener("click", function () { K.pickFiles("image/*").then(function (fs) { if (!fs[0]) return; return K.askImg(fs[0]).then(function (r) { if (r && r.url) { E.setAttr(vid, { poster: r.url }); paintIns(); } }); }); });
        C.push(R("Cover", th));
        C.push(R("Plays", segm([["0", "With controls"], ["1", "Autoplay \u00b7 loop"]], vid.getAttribute("data-fx-play") === "1" ? "1" : "0", function (p) { E.setAttr(vid, { "data-fx-play": p }); rt(); })));
        C.push(R("Shape", segm([["", "16:9"], ["4/3", "4:3"], ["1/1", "1:1"], ["9/16", "9:16"]], v["--fx-ar"] || "", function (a) { commit({ "--fx-ar": a || null }); })));
      }
    }
    if (t === "embed") {
      var fr = b.querySelector("iframe");
      if (fr) {
        C.push(R("Link", txtF(fr.getAttribute("data-fx-src") || (fr.getAttribute("src") === "about:blank" ? "" : fr.getAttribute("src")), "Figma, YouTube, Vimeo or Loom link", function (u) {
          var e2 = embedURL(u);
          E.setAttr(fr, { src: e2 || "about:blank", "data-fx-src": u });
          rt(); paintIns(); if (e2) E.toast("Embedded \u2014 check it plays, then publish");
        }, "url")));
        C.push(note("Figma: Share \u2192 Copy link (anyone with the link can view). Prototypes, files and boards all work."));
        C.push(R("Title", txtF(fr.getAttribute("title") || "", "What it is, for screen readers", function (s) { E.setAttr(fr, { title: s || "Embedded content" }); })));
        C.push(R("Shape", segm([["", "16:9"], ["4/3", "4:3"], ["1/1", "1:1"], ["9/16", "Phone"]], v["--fx-ar"] || "", function (a) { commit({ "--fx-ar": a || null }); })));
      }
    }
    if (t === "screens") {
      var stg = b.querySelector(".stage");
      if (stg) C.push(R("Screens", segm([["1", "Phone"], ["0", "Web"]], stg.classList.contains("strip") ? "1" : "0", function (p) { E.setAttr(stg, { class: p === "1" ? "stage strip" : "stage" }); rt(); placeSoon(); })));
      C.push(fbtn("Manage screens \u2014 add, replace, captions", function () { if (CP.open) CP.open("screens"); }, I.img));
    }
    if (t === "bullets" || t === "numbers") C.push(note("Click a " + (t === "bullets" ? "point" : "number") + " to rewrite it \u2014 the + in its toolbar adds another, the arrows move it."));
    S("Content", C);

    /* text */
    S("Text", [
      R("Size", rng(Math.round(num(v["--fx-s"], 1) * 100), 60, 250, 5, "%", function (n) { live("--fx-s", n / 100); }, function (n) { commit({ "--fx-s": n === 100 ? null : n / 100 }); })),
      R("Colour", swatch(TXT, v["--fx-c"], function (c) { commit({ "--fx-c": c || null }); })),
      R("Font", segm(FONTS, v["--fx-ff"] || "", function (f) { commit({ "--fx-ff": f || null }); })),
      R("Align", segm([["", "Left"], ["center", "Centre"], ["right", "Right"]], v["--fx-a"] || "", function (a) { commit({ "--fx-a": a || null, "--fx-pi": a === "center" ? "auto" : a === "right" ? "auto 0" : null }); }))
    ]);

    /* box */
    var B = [];
    if (cv) {
      B.push(R("Position", h("div", { class: "fxi-3" }, [
        numF("X", num(v["--fx-x"], 0), 0, UW - 40, function (n) { commit({ "--fx-x": Math.min(n, Math.max(0, UW - num(v["--fx-cw"], UW))) }); }),
        numF("Y", num(v["--fx-y"], 0), 0, 20000, function (n) { commit({ "--fx-y": n }); }),
        numF("Width", num(v["--fx-cw"], UW), 40, UW, function (n) { commit({ "--fx-cw": n, "--fx-x": Math.min(num(v["--fx-x"], 0), UW - n) }); })
      ])));
      B.push(note(laidOut(box) ? "In units of a 1000-wide canvas. Drag \u2807 to move, the right edge to resize. On phones the blocks stack top to bottom." : "This screen is too narrow to show the canvas \u2014 here the blocks stack top to bottom, like on phones."));
    } else {
      var w = num(v["--fx-w"], 100);
      B.push(R("Width", [
        segm([["100", "Full"], ["66.666", "\u2154"], ["50", "\u00bd"], ["33.333", "\u2153"], ["25", "\u00bc"]], String(w), function (s) { commit({ "--fx-w": s === "100" ? null : s }); }),
        rng(Math.round(w), 20, 100, 1, "%", function (n) { live("--fx-w", n); }, function (n) { commit({ "--fx-w": n === 100 ? null : n }); })
      ]));
      B.push(note("Blocks that add up to 100% sit side by side (two \u00bd, three \u2153). On phones every block is full width."));
      if (w < 100) B.push(R("Place", segm([["", "Left"], ["c", "Centre"], ["r", "Right"]], v["--fx-mr"] === "auto" ? "c" : v["--fx-ml"] === "auto" ? "r" : "", function (p) { commit({ "--fx-ml": p ? "auto" : null, "--fx-mr": p === "c" ? "auto" : null }); })));
      B.push(R("Space above", rng(num(v["--fx-mt"], 0), 0, 200, 4, "px", function (n) { live("--fx-mt", n); }, function (n) { commit({ "--fx-mt": n || null }); })));
      B.push(R("Space below", rng(num(v["--fx-mb"], 0), 0, 200, 4, "px", function (n) { live("--fx-mb", n); }, function (n) { commit({ "--fx-mb": n || null }); })));
    }
    B.push(R("Padding", rng(num(v["--fx-p"], 0), 0, 96, 2, "px", function (n) { live("--fx-p", n); }, function (n) { commit({ "--fx-p": n || null }); })));
    B.push(R("Corners", rng(num(v["--fx-r"], media ? 8 : 0), 0, 48, 1, "px", function (n) { live("--fx-r", n); }, function (n) { commit({ "--fx-r": n }); })));
    B.push(R("Shadow", segm([["", "None"], ["soft", "Soft"], ["strong", "Strong"]], v["--fx-shk"] || "", function (s) { commit({ "--fx-shk": s || null }); })));
    B.push(R("Fill", swatch(BG, v["--fx-bg"], function (c) {
      var o = { "--fx-bg": c || null };
      if (c && !v["--fx-p"]) o["--fx-p"] = 24;
      if (!c && v["--fx-p"] === "24") o["--fx-p"] = null;
      if (c === "var(--k-inv)" && !v["--fx-c"]) o["--fx-c"] = "var(--k-invi)";
      if (c === "var(--k-acc)" && !v["--fx-c"]) o["--fx-c"] = "#111111";
      if (!c && (v["--fx-c"] === "var(--k-invi)" || (v["--fx-bg"] === "var(--k-acc)" && v["--fx-c"] === "#111111"))) o["--fx-c"] = null;
      commit(o);
    })));
    S("Box", B);

    var reset = fbtn("Reset style", function () {
      var o = {}; STYLE_KEYS.forEach(function (k) { o[k] = null; });
      setVars(b, o); paintIns(); placeSoon(); E.toast("Style reset \u00b7 Undo brings it back");
    }, I.reset);
    var done = fbtn("Done", closeIns, "", "pri");
    ins.appendChild(h("div", { class: "fxi-ft" }, [reset, done]));
    body.scrollTop = y;
  }

  /* ---------------------------------------------------------------- events */
  document.addEventListener("pointerover", function (e) {
    if (!on() || drag) return;
    var t = e.target; if (!t || !t.closest) return;
    if (t.closest(".aks-fxbar,.aks-fxsel,.aks-fxhh,.aks-fxi")) { clearTimeout(hideT); return; }
    var b = blockOf(t);
    if (b) { clearTimeout(hideT); if (b !== act) setActive(b); return; }
    if (act && e.pointerType === "mouse" && !ins) {
      clearTimeout(hideT);
      hideT = setTimeout(function () { if (!drag && !ins) hideUI(); }, 900);
    }
  }, true);
  document.addEventListener("pointerdown", function (e) {
    if (!on() || drag) return;
    var t = e.target; if (!t || !t.closest || t.closest(".aks-ui")) return;
    var b = blockOf(t); if (b && b !== act) setActive(b);
  }, true);
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" || !ins || document.querySelector(".aks-mov")) return;
    var a = document.activeElement; if (a && a.isContentEditable && !ins.contains(a)) return;   // first Esc ends the text edit (site-edit)
    e.stopPropagation(); e.preventDefault(); closeIns();
  }, true);
  addEventListener("scroll", placeSoon, { passive: true });
  addEventListener("resize", function () { placeSoon(); soon(); });
  var st = 0;
  function soon() { clearTimeout(st); st = setTimeout(refresh, 40); }
  function refresh() {
    rows();
    if (!on()) { hideUI(); closeIns(); return; }
    if (act && !document.contains(act)) { var re = actBox && document.contains(actBox) ? byLi(actBox, actId) : null; if (re) setActive(re); else hideUI(); }
    else if (act) { paintBar(); place(); }
    if (ins) paintIns();
  }
  document.addEventListener("ak-list-changed", soon);
  new MutationObserver(soon).observe(document.body, { attributes: true, attributeFilter: ["class"] });

  window.AK_CASEFREE = { addFrame: addFrame, canAdd: canAdd, refresh: refresh };
  soon();
})();
