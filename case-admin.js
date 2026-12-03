/* ==========================================================================
   case-admin.js — admin tools for the Figma-style case-study pages + the
   "New case study page" wizard. Loaded by site-edit.js on every case page while
   admin is unlocked, and on demand from Add → New case study page.

   Every change goes through AK_EDIT (setText · setImg · setAttr · setHref · hide ·
   listOp · batch · setMeta), so it is an ordinary page draft: Undo works, Publish
   bakes it into the page, uploads ship as media/site/<page>-image-<n>.

   Bar button "Case page" → Frames · Screens · Before / after · Look · Links · Page (+ checklist).
   Free frames (blocks you add, style and place yourself, Blocks or Canvas layout) live in
   case-free.js, loaded at boot; Frames → Add a frame → Free frame adds a blank one.
   Edit mode: per-frame chip on each frame label (move · duplicate · hide · remove)
   and "Manage screens" on each carousel.
   New pages: localStorage ak-new-pages[key] = {base, title, at, seed, seeded, live};
   edited as <base>.html?as=<key> until Publish ships <key>.html.
   Import a PDF or images (case-import.js, on demand): the wizard reads the file,
   stores the result in IndexedDB case-import:<key> (seed.imp), and the first
   visit of the stand-in fills the template from it. Page tab → Fill from a PDF
   or images does the same on any case page (one undo step).
   ========================================================================== */
(function () {
  "use strict";
  if (window.AK_CASEPAGE) return;
  var E = window.AK_EDIT; if (!E) return;
  var I = E.icons, CAT = "ui-ux", FLAG = "ak-local-edits:" + CAT, TPL = "case-template";
  var main = document.getElementById("cs");
  var ON_CASE = !!(main && main.querySelector("[data-frame]"));
  var PH = { cover: "media/site/case-template-cover.svg", phone: "media/site/case-template-screen.svg", web: "media/site/case-template-web.svg" };
  var SWATCH = ["#00E0A4", "#12805C", "#306BD9", "#7C5FE6", "#FF6B5C", "#F59E0B", "#E5484D", "#0EA5E9"];
  var IC = {
    swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 2v20M8.5 10 6.5 12l2 2M15.5 10l2 2-2 2"/></svg>',
    copy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
    frames: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v18M16 3v18M3 8h18M3 16h18"/></svg>',
    jump: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg>'
  };

  /* ---------------------------------------------------------------- helpers */
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === "html") e.innerHTML = attrs[k];
      else if (k === "style") e.style.cssText = attrs[k];
      else if (k.slice(0, 2) === "on" && typeof attrs[k] === "function") e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] != null && attrs[k] !== false) e.setAttribute(k, attrs[k] === true ? "" : attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function pad(x) { return (x < 10 ? "0" : "") + x; }
  function norm(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
  function esc(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function slugOf(s) { return String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32); }
  function pgKey(p) { return String(p || "").split(/[?#]/)[0].replace(/\.html$/, ""); }
  function rt() { if (window.AK_CASE_RT) window.AK_CASE_RT.refresh(); }
  function modal(build, cls, onClose) {
    var ov = h("div", { class: "aks-ui aks-mov" }), box = h("div", { class: "aks-m " + (cls || "") });
    ov.addEventListener("click", function (e) { if (e.target === ov) close(); });
    ov.appendChild(box); document.body.appendChild(ov);
    function top() { var a = document.querySelectorAll(".aks-mov"); return a[a.length - 1] === ov; }
    function onKey(e) { if (e.key === "Escape" && top()) { e.stopPropagation(); close(); } }
    function close() { if (!ov.parentNode) return; ov.remove(); document.removeEventListener("keydown", onKey, true); if (onClose) onClose(); }
    document.addEventListener("keydown", onKey, true);
    build(box, close);
    return close;
  }
  function btn(label, fn, cls, icon) {
    return h("button", { type: "button", class: "aks-b " + (cls || ""), onclick: function (e) { e.preventDefault(); fn(); } }, [icon ? h("span", { html: icon }) : null, label ? h("span", {}, [label]) : null]);
  }
  function ib(icon, title, fn, off, cls) {
    var b = h("button", { type: "button", class: "aks-ic " + (cls || ""), title: title, "aria-label": title, html: icon });
    b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); fn(); });
    if (off) b.disabled = true;
    return b;
  }
  /* an inset-label field; onCommit runs on change (blur / Enter) with the trimmed value */
  function fld(label, val, onCommit, o) {
    o = o || {};
    var el = o.multi ? h("textarea", { rows: String(o.rows || 2), placeholder: o.ph || "" }) : h("input", { type: o.type || "text", placeholder: o.ph || "", spellcheck: o.spell === false ? "false" : null });
    el.value = val == null ? "" : val;
    if (o.multi) el.textContent = el.value; else el.setAttribute("value", el.value);
    if (onCommit) el.addEventListener("change", function () { onCommit(el.value.trim()); });
    if (!o.multi) el.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); el.blur(); } });
    return { el: el, row: h("label", { class: "aks-cpf" + (o.full ? " full" : "") }, [h("span", {}, [label]), el]) };
  }
  function pickFiles(accept, multi) {
    return new Promise(function (res) {
      var inp = h("input", { type: "file", accept: accept, multiple: multi ? true : null, style: "position:fixed;left:-9999px" });
      inp.addEventListener("change", function () { var f = [].slice.call(inp.files || []); inp.remove(); res(f); });
      document.body.appendChild(inp); inp.click();
    });
  }
  function askImg(f) { return E.askImage ? E.askImage(f) : E.readDataURL(f).then(function (u) { return { url: u, fmt: f.type }; }); }
  var CI_SRC = "case-import.js?v=3", _ci = null;
  function loadCI() {
    if (window.AK_CASEIMPORT) return Promise.resolve(window.AK_CASEIMPORT);
    if (_ci) return _ci;
    _ci = new Promise(function (res, rej) {
      var s = h("script", { src: CI_SRC });
      s.onload = function () { window.AK_CASEIMPORT ? res(window.AK_CASEIMPORT) : rej(new Error("no importer")); };
      s.onerror = function () { _ci = null; s.remove(); rej(new Error("offline")); };
      document.head.appendChild(s);
    });
    return _ci;
  }

  /* idb (same store as the rest of admin) */
  var DB;
  function db() {
    if (DB) return DB;
    DB = new Promise(function (res, rej) {
      var rq = indexedDB.open("ak-portfolio", 1);
      rq.onupgradeneeded = function () { try { rq.result.createObjectStore("kv"); } catch (e) {} };
      rq.onsuccess = function () { res(rq.result); }; rq.onerror = function () { rej(rq.error); };
    });
    return DB;
  }
  function idbGet(k) { return db().then(function (d) { return new Promise(function (res) { var r = d.transaction("kv").objectStore("kv").get(k); r.onsuccess = function () { res(r.result); }; r.onerror = function () { res(null); }; }); })["catch"](function () { return null; }); }
  function idbSet(k, v) { return db().then(function (d) { return new Promise(function (res, rej) { var t = d.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = function () { res(); }; t.onerror = function () { rej(t.error); }; }); }); }

  /* ---- the UI/UX case studies (working copy) — the tile for each case page lives there */
  function liveCases() { var C = window.AK_CASES; return C && C.page === CAT && C.current ? C.current().data : null; }
  function loadCat() {
    var live = liveCases(); if (live) return Promise.resolve(live);
    return (lsGet(FLAG) ? idbGet("data:" + CAT) : Promise.resolve(null)).then(function (d) {
      if (d && Array.isArray(d.items)) return d;
      return fetch("portfolio-data.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; })["catch"](function () { return null; })
        .then(function (j) { var c = j && j[CAT]; return c && Array.isArray(c.items) ? JSON.parse(JSON.stringify(c)) : { items: [] }; });
    });
  }
  function saveCat(d) {
    if (liveCases() === d) { document.dispatchEvent(new CustomEvent("ak-data-replaced")); return Promise.resolve(); }
    lsSet(FLAG, "1"); return idbSet("data:" + CAT, d);
  }
  function itemFor(d, key) { return (d.items || []).filter(function (x) { return x && pgKey(x.page) === key; })[0] || null; }

  /* --------------------------------------------------------------- the page */
  function frames() { return main ? E.listItems(main).filter(function (f) { return f.hasAttribute("data-frame"); }) : []; }
  function flabel(f) { return f.querySelector(":scope > .fl > span:nth-child(2)"); }
  function fname(f) { var l = flabel(f); return l ? norm(l.textContent).replace(/^\d+\s*/, "") : "Frame"; }
  function fnum(f) { var l = flabel(f), m = l && /^(\d+)\s/.exec(norm(l.textContent)); return m ? m[1] : ""; }
  function renumber() {
    var n = 0;
    frames().forEach(function (f) {
      var l = flabel(f); if (!l || E.hidden(f)) return;
      n++;
      var t = norm(l.textContent), m = /^(\d+)\s+(.*)$/.exec(t); if (!m) return;
      var want = pad(n) + " " + m[2]; if (t !== want) E.setText(l, want);
    });
  }
  function frameOp(f, kind) { E.batch(function () { E.listOp(main, f, kind); renumber(); }); rt(); }
  /* frames from the page file that were removed — [{i, el, name}] */
  function removedFrames() {
    if (!main || !E.listPristine) return [];
    var have = {};
    E.listItems(main).forEach(function (c) { have[String(c.getAttribute("data-ak-li") || "").split(".")[0]] = 1; });
    return E.listPristine(main).map(function (p, i) { return { i: i, el: p }; }).filter(function (o) {
      return o.el.hasAttribute("data-frame") && !have[String(o.i)];
    }).map(function (o) { var l = o.el.querySelector(":scope > .fl > span:nth-child(2)"); o.name = l ? norm(l.textContent).replace(/^\d+\s*/, "") : "Frame"; return o; });
  }
  /* put a removed frame back where it was in the file (after the nearest earlier frame still on the page) */
  function restoreFrame(o) {
    var after = null;
    E.listItems(main).forEach(function (c) { var b = parseInt(String(c.getAttribute("data-ak-li") || "").split(".")[0], 10); if (!isNaN(b) && b < o.i) after = c; });
    var n = null;
    E.batch(function () { n = E.listRestore(main, o.i, after); renumber(); });
    rt(); repaint();
    E.toast("\u201c" + o.name + "\u201d is back" + (n && E.hidden(n) ? " \u2014 hidden until you switch it to Shown" : ""));
    return n;
  }
  function cars() {
    return main ? [].filter.call(main.querySelectorAll(".stage"), function (st) { return !st.closest('[data-fx-lib="1"]'); }).map(function (st) { return { st: st, cb: st.parentElement.querySelector(".caps") }; }) : [];
  }
  function slides(st) { return st.hasAttribute("data-ak-list") ? E.listItems(st) : [].slice.call(st.querySelectorAll(":scope > .sl")); }
  function capsOf(cb) { return !cb ? [] : cb.hasAttribute("data-ak-list") ? E.listItems(cb) : [].slice.call(cb.querySelectorAll(":scope > .cap")); }
  function projName() { var h1 = main && main.querySelector("h1.h1"); return h1 ? norm(h1.textContent) : ""; }
  function curAcc() { return (main.getAttribute("data-acc") || getComputedStyle(main).getPropertyValue("--k-acc") || "#FF6B5C").trim(); }
  function swatchEl() { return main.querySelector(".pr.fill .sw > span"); }
  function setAccent(hex) {
    E.batch(function () {
      E.setAttr(main, { style: "--k-acc:" + hex, "data-acc": hex });
      var sw = swatchEl(); if (sw) E.setText(sw, hex.toUpperCase());
    });
  }
  function setType(st, phone) { E.setAttr(st, { class: phone ? "stage strip" : "stage" }); rt(); }
  function isPhone(st) { return st.classList.contains("strip"); }
  function leafTexts(rootEl) {
    return [].filter.call(rootEl.querySelectorAll("*"), function (el) {
      if (el.children.length || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|svg|path)$/i.test(el.tagName)) return false;
      if (el.closest && el.closest(".aks-ui,[data-ak-transient],svg,#crumb,.dmn,.sc-h,#lyrRead,#pct,[data-fx-lib=\"1\"]")) return false;
      return norm(el.textContent).length > 0;
    });
  }
  /* rename the project everywhere it is written (texts + image alts) */
  function renameAll(from, to) {
    if (!from || !to || from === to) return 0;
    var rx = new RegExp(esc(from), "g"), n = 0;
    leafTexts(document.body).forEach(function (el) { var t = el.textContent; if (t.indexOf(from) >= 0) { E.setText(el, t.replace(rx, to)); n++; } });
    [].forEach.call(document.querySelectorAll("img[alt]"), function (im) {
      if (im.closest(".aks-ui,[data-ak-transient]")) return;
      var a = im.getAttribute("alt") || ""; if (a.indexOf(from) >= 0) { E.setAttr(im, { alt: a.replace(rx, to) }); n++; }
    });
    return n;
  }
  function countName(from) {
    if (!from) return 0;
    var n = 0;
    leafTexts(document.body).forEach(function (el) { if (el.textContent.indexOf(from) >= 0) n++; });
    return n;
  }

  /* ------------------------------------------------------------------- css */
  function css() {
    if (document.getElementById("aks-cp-css")) return;
    document.head.appendChild(h("style", { id: "aks-cp-css", html: [
      ".aks-cpm{width:min(720px,100%);padding:0;display:flex;flex-direction:column;max-height:88vh;overflow:hidden}",
      ".aks-cpm>.aks-cph,.aks-cpm>.aks-cpt{flex:none}",
      ".aks-cph{display:flex;align-items:center;gap:12px;padding:18px 18px 12px 22px}",
      ".aks-cph .gr{flex:1;min-width:0}.aks-cph h3{margin:0}.aks-cpsub{font-size:.74rem;line-height:1.45;color:var(--muted,#C9C8C6)}.aks-m .aks-cpsub{margin:0 0 14px}.aks-cph .aks-cpsub{margin:2px 0 0}",
      ".aks-cpx{flex:none;width:40px;height:40px;border:0;border-radius:10px;background:transparent;color:var(--muted,#C9C8C6);display:grid;place-items:center;cursor:pointer}",
      ".aks-cpx:hover{background:color-mix(in srgb,var(--text,#fff) 8%,transparent);color:var(--text,#fff)}.aks-cpx svg{width:17px;height:17px}",
      ".aks-cpt{display:flex;gap:4px;margin:0 18px;padding:4px;border-radius:12px;background:color-mix(in srgb,var(--text,#fff) 5%,transparent);overflow-x:auto;scrollbar-width:none}",
      ".aks-cpt button{flex:1 0 auto;height:38px;padding:0 14px;border:0;border-radius:9px;background:transparent;color:var(--muted,#C9C8C6);font:600 .8rem/1 inherit;cursor:pointer;white-space:nowrap}",
      ".aks-cpt button:hover{color:var(--text,#fff)}.aks-cpt button.on{background:var(--surface,#1D1C1A);color:var(--text,#fff);box-shadow:0 1px 3px rgba(0,0,0,.25)}",
      ".aks-cpb{flex:1;min-height:0;overflow:auto;padding:16px 22px 22px;overscroll-behavior:contain}",
      ".aks-cpf{display:flex;flex-direction:column;gap:5px;min-width:0}.aks-cpf>span{font-size:.68rem;font-weight:600;color:var(--muted,#C9C8C6)}",
      ".aks-cpf input,.aks-cpf textarea,.aks-cpf select{width:100%;min-height:40px;padding:9px 11px;border-radius:10px;border:1px solid var(--line,#373634);background:var(--bg,#1C1A14);color:var(--text,#fff);font:16px/1.35 inherit;resize:vertical}",
      "@media(min-width:621px){.aks-cpf input,.aks-cpf textarea,.aks-cpf select{font-size:.86rem}}",
      ".aks-cpf input:focus,.aks-cpf textarea:focus{outline:none;border-color:var(--accent,#E5783A)}",
      ".aks-cpg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.aks-cpg .full{grid-column:1/-1}",
      "@media(max-width:620px){.aks-cpg{grid-template-columns:minmax(0,1fr)}}",
      ".aks-cpr{display:flex;align-items:center;gap:8px;padding:8px 8px 8px 12px;border:1px solid var(--line,#373634);border-radius:12px;margin-bottom:8px;background:color-mix(in srgb,var(--text,#fff) 3%,transparent)}",
      ".aks-cpr.off{opacity:.55}.aks-cpr .n{flex:none;width:26px;font:600 .72rem ui-monospace,monospace;color:var(--muted,#C9C8C6)}",
      ".aks-cpr input{flex:1;min-width:0;height:40px;padding:0 10px;border-radius:9px;border:1px solid transparent;background:transparent;color:var(--text,#fff);font:600 .88rem inherit}",
      ".aks-cpr input:hover{border-color:var(--line,#373634)}.aks-cpr input:focus{outline:none;border-color:var(--accent,#E5783A);background:var(--bg,#1C1A14)}",
      ".aks-cpr .aks-ic,.aks-cps .aks-ic{width:36px;height:36px}.aks-ic[disabled]{opacity:.3;pointer-events:none}",
      ".aks-cps{display:grid;grid-template-columns:64px minmax(0,1fr) auto;gap:12px;align-items:start;padding:10px;border:1px solid var(--line,#373634);border-radius:12px;margin-bottom:8px}",
      ".aks-cps .th{width:64px;height:96px;border-radius:8px;overflow:hidden;background:var(--bg,#1C1A14);outline:1px solid var(--line,#373634)}",
      ".aks-cps.web .th{height:44px}.aks-cps .th img{width:100%;height:100%;object-fit:cover;display:block}",
      ".aks-cps .fs{display:grid;gap:8px}.aks-cps .ac{display:grid;grid-template-columns:repeat(2,36px);gap:6px}",
      "@media(max-width:560px){.aks-cps{grid-template-columns:52px minmax(0,1fr)}.aks-cps .ac{grid-column:1/-1;display:flex;justify-content:flex-end}}",
      ".aks-cpseg{display:inline-flex;gap:4px;padding:4px;border-radius:11px;background:color-mix(in srgb,var(--text,#fff) 5%,transparent)}",
      ".aks-cpseg button{height:36px;padding:0 14px;border:0;border-radius:8px;background:transparent;color:var(--muted,#C9C8C6);font:600 .8rem inherit;cursor:pointer}",
      ".aks-cpseg button.on{background:var(--surface,#1D1C1A);color:var(--text,#fff);box-shadow:0 1px 3px rgba(0,0,0,.25)}",
      ".aks-cpsw{display:flex;flex-wrap:wrap;gap:8px;align-items:center}",
      ".aks-cpsw button{position:relative;width:36px;height:36px;border-radius:10px;border:2px solid transparent;cursor:pointer;box-shadow:inset 0 0 0 1px rgba(255,255,255,.12)}",
      ".aks-cpsw button.on{border-color:var(--text,#fff)}",
      ".aks-cpsw input[type=color]{width:36px;height:36px;padding:0;border:0;border-radius:10px;background:transparent;cursor:pointer}",
      ".aks-cpk{display:flex;align-items:center;gap:12px;min-height:54px;padding:8px 2px;border-bottom:1px solid var(--line,#373634)}",
      ".aks-cpk .d{flex:none;width:22px;height:22px;border-radius:99px;display:grid;place-items:center;font-size:.72rem;font-weight:800}",
      ".aks-cpk[data-s=ok] .d{color:#22c55e;background:color-mix(in srgb,#22c55e 15%,transparent)}",
      ".aks-cpk[data-s=warn] .d{color:#f59e0b;background:color-mix(in srgb,#f59e0b 15%,transparent)}",
      ".aks-cpk .gr{flex:1;min-width:0}.aks-cpk .t{font-size:.84rem;font-weight:600;color:var(--text,#fff)}.aks-cpk .s{font-size:.74rem;line-height:1.45;color:var(--muted,#C9C8C6);margin-top:2px}",
      ".aks-cpw{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:18px 0 8px}.aks-cpw .aks-sec{margin:0}",
      ".aks-cpo{display:grid;gap:6px}.aks-cpo button{display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;padding:11px 14px;border-radius:12px;border:1px solid var(--line,#373634);background:transparent;color:var(--text,#fff);font:600 .86rem inherit;text-align:left;cursor:pointer}",
      ".aks-cpo button small{font-weight:500;font-size:.72rem;color:var(--muted,#C9C8C6)}.aks-cpo button.on{border-color:var(--accent,#E5783A);background:color-mix(in srgb,var(--accent,#E5783A) 8%,transparent)}",
      ".aks-cpcb{display:flex;align-items:center;gap:10px;font-size:.82rem;color:var(--text,#fff);cursor:pointer}.aks-cpcb input{width:18px;height:18px;accent-color:var(--accent,#E5783A)}",
      ".aks-cpft{display:flex;gap:8px;padding:12px 18px 16px;border-top:1px solid var(--line,#373634)}.aks-cpft .aks-b{flex:1;border:1px solid var(--line,#373634)}.aks-cpft .aks-b.pri{border-color:transparent}",
      ".aks-cpe{color:#f87171;font-size:.76rem;min-height:1em;margin-top:6px}",
      /* in-page chips (Edit mode) */
      ".aks-cmpadd{margin:0 0 10px}",
      ".aks-cmpsls{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:14px 0 6px}",
      ".aks-cmpsl{display:grid;gap:10px;padding:10px;border:1.5px dashed var(--line,#373634);border-radius:14px;background:none;color:inherit;font:inherit;text-align:left;cursor:pointer;transition:border-color .2s,background .2s}",
      ".aks-cmpsl:hover,.aks-cmpsl:focus-visible{border-color:var(--accent,#E5783A);background:color-mix(in srgb,var(--accent,#E5783A) 8%,transparent);outline:none}",
      ".aks-cmpsl.on{border-style:solid}",
      ".aks-cmpsl img,.aks-cmpsl .e{width:100%;aspect-ratio:16/10;border-radius:9px;object-fit:cover;display:block;background:var(--bg,#1C1A14)}",
      ".aks-cmpsl .e{display:grid;place-items:center;color:var(--muted,#C9C8C6)}.aks-cmpsl .e svg{width:26px;height:26px}",
      ".aks-cmpsl .l{display:grid;gap:2px}.aks-cmpsl .l b{font-size:.86rem}.aks-cmpsl .l span{font-size:.74rem;color:var(--muted,#C9C8C6)}",
      "@media(max-width:420px){.aks-cmpsls{grid-template-columns:1fr}}",
      ".aks-cmpr{display:grid;grid-template-columns:136px minmax(0,1fr) auto;gap:12px;align-items:start;padding:10px;border:1px solid var(--line,#373634);border-radius:12px;margin-bottom:8px}",
      ".aks-cmpths{display:grid;gap:6px}.aks-cmpth{position:relative;display:block;width:100%;aspect-ratio:16/10;padding:0;border:0;border-radius:8px;overflow:hidden;background:var(--bg,#1C1A14);outline:1px solid var(--line,#373634);cursor:pointer}",
      ".aks-cmpth img{width:100%;height:100%;object-fit:cover;display:block}.aks-cmpth:hover,.aks-cmpth:focus-visible{outline:2px solid var(--accent,#E5783A)}",
      ".aks-cmpth span{position:absolute;left:6px;bottom:6px;padding:4px 7px;border-radius:99px;background:rgba(0,0,0,.62);color:#fff;font:600 .6rem/1 ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase}",
      ".aks-cmpr .fs{display:grid;gap:8px;min-width:0}.aks-cmpr .ac{display:grid;grid-template-columns:36px;gap:6px}",
      ".aks-cmpo{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center}.aks-cmpo .aks-cpseg button{height:32px;padding:0 11px;font-size:.74rem}",
      ".aks-cmprg{display:flex;align-items:center;gap:10px;font-size:.72rem;font-weight:600;color:var(--muted,#C9C8C6)}.aks-cmprg input{flex:1;min-width:0;accent-color:var(--accent,#E5783A)}.aks-cmprg b{min-width:3ch;color:var(--text,#fff);font:600 .74rem ui-monospace,monospace}",
      "@media(max-width:560px){.aks-cmpr{grid-template-columns:minmax(0,1fr)}.aks-cmpths{grid-template-columns:1fr 1fr}.aks-cmpr .ac{display:flex;justify-content:flex-end}}",
      ".fl .aks-cpc,.sc-h .aks-cpc{margin-left:auto;display:inline-flex;gap:3px;padding:3px;border-radius:9px;background:var(--surface,#1D1C1A);border:1px solid var(--line,#373634);box-shadow:0 6px 18px rgba(0,0,0,.25)}",
      ".aks-cpc button{display:inline-flex;align-items:center;gap:6px;height:30px;min-width:30px;padding:0 8px;border:0;border-radius:7px;background:transparent;color:var(--muted,#C9C8C6);font:600 .72rem 'Inter',system-ui,sans-serif;cursor:pointer}",
      ".aks-cpc button:hover{background:color-mix(in srgb,var(--text,#fff) 8%,transparent);color:var(--text,#fff)}.aks-cpc button.dgr:hover{color:#f87171}",
      ".aks-cpc button[disabled]{opacity:.3;pointer-events:none}.aks-cpc svg{width:15px;height:15px}",
      "[data-aks-todo]{outline:2px dashed #f59e0b!important;outline-offset:3px}",
      ".aks-cpbn{position:fixed;z-index:2147482995;left:50%;top:calc(58px + env(safe-area-inset-top));transform:translateX(-50%);display:flex;align-items:center;gap:10px;max-width:calc(100vw - 24px);padding:8px 8px 8px 14px;border-radius:99px;background:var(--surface,#1D1C1A);border:1px solid #f59e0b;color:var(--text,#fff);font:500 .76rem 'Inter',system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.35)}",
      ".aks-cpbn i{flex:none;width:8px;height:8px;border-radius:50%;background:#f59e0b}.aks-cpbn span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".aks-cpbn button{flex:none;height:30px;padding:0 12px;border-radius:99px;border:1px solid var(--line,#373634);background:transparent;color:var(--text,#fff);font:600 .72rem inherit;cursor:pointer}",
      "@media(max-width:560px){.aks-cpbn{top:auto;bottom:calc(92px + env(safe-area-inset-bottom))}}"
    ].join("\n") }));
  }

  /* ==================================================================== PANEL */
  var TABS = [["frames", "Frames"], ["screens", "Screens"], ["compare", "Before / after"], ["look", "Look"], ["links", "Links & buttons"], ["page", "Page"]];
  var curTab = "frames", panel = null;
  function openPanel(tab) {
    css(); if (tab) curTab = tab;
    if (panel && document.contains(panel.el)) { panel.paint(); return; }
    panel = null;
    modal(function (box, close) {
      var body = h("div", { class: "aks-cpb" }), tabs = h("div", { class: "aks-cpt", role: "tablist" });
      box.appendChild(h("div", { class: "aks-cph" }, [
        h("div", { class: "gr" }, [h("h3", {}, ["Case page"]), h("div", { class: "aks-cpsub" }, [(projName() || "This case study") + " \u00b7 saved on this device until you publish"])]),
        h("button", { type: "button", class: "aks-cpx", "aria-label": "Close", html: I.x, onclick: close })
      ]));
      box.appendChild(tabs); box.appendChild(body);
      var tb = {};
      TABS.forEach(function (t) {
        tb[t[0]] = h("button", { type: "button", role: "tab", onclick: function () { curTab = t[0]; paint(); } }, [t[1]]);
        tabs.appendChild(tb[t[0]]);
      });
      function paint() {
        var y = body.scrollTop;
        Object.keys(tb).forEach(function (k) { tb[k].classList.toggle("on", k === curTab); tb[k].setAttribute("aria-selected", k === curTab ? "true" : "false"); });
        body.innerHTML = "";
        ({ frames: tabFrames, screens: tabScreens, compare: tabCompare, look: tabLook, links: tabLinks, page: tabPage }[curTab] || tabFrames)(body, close);
        body.scrollTop = y;
      }
      panel = { paint: paint, close: close, el: box };
      paint();
    }, "aks-cpm", function () { panel = null; clearTodo(); });
  }
  function repaint() { if (panel && document.contains(panel.el)) panel.paint(); chipsSoon(); }
  function sec(t, right) { return right ? h("div", { class: "aks-cpw" }, [h("div", { class: "aks-sec" }, [t]), right]) : h("div", { class: "aks-sec" }, [t]); }
  function note(html) { return h("div", { class: "aks-note", html: html }); }
  function jump(el) {
    if (panel) panel.close();
    var y = el.getBoundingClientRect().top + scrollY - 80;
    window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
  }

  /* ---------------------------------------------------------------- frames */
  function tabFrames(box) {
    var fs = frames();
    box.appendChild(note("Rename, reorder, duplicate, hide or remove a frame. Numbers and the Layers panel follow the order. Hidden frames stay here for you, not for visitors."));
    fs.forEach(function (f, i) {
      var hid = E.hidden(f), num = fnum(f);
      var inp = h("input", { type: "text", value: fname(f), "aria-label": "Frame name" });
      inp.addEventListener("change", function () {
        var v = norm(inp.value); if (!v) { inp.value = fname(f); return; }
        var l = flabel(f); if (l) { E.setText(l, (num ? num + " " : "") + v); rt(); repaint(); }
      });
      inp.addEventListener("keydown", function (e) { if (e.key === "Enter") inp.blur(); });
      box.appendChild(h("div", { class: "aks-cpr" + (hid ? " off" : "") }, [
        h("span", { class: "n" }, [hid ? "\u2014" : (num || pad(i + 1))]), inp,
        ib(IC.jump, "Go to this frame", function () { jump(f); }),
        ib(I.up, "Move up", function () { frameOp(f, "prev"); repaint(); }, i === 0),
        ib(I.down, "Move down", function () { frameOp(f, "next"); repaint(); }, i === fs.length - 1),
        ib(IC.copy, "Duplicate", function () { frameOp(f, "add"); repaint(); }),
        ib(hid ? I.eyeoff : I.eye, hid ? "Show to visitors" : "Hide from visitors", function () { E.batch(function () { E.hide(f, !hid); renumber(); }); rt(); repaint(); }, false, hid ? "off" : ""),
        ib(I.trash, "Remove", function () { removeFrame(f); }, fs.length < 2)
      ]));
    });
    box.appendChild(btn("Add a frame", function () { addFrame(); }, "aks-wide", I.plus));
    if (window.AK_CASEBOX) window.AK_CASEBOX.panel(box, repaint);
  }
  function removeFrame(f) {
    E.confirm({ title: "Remove \u201c" + fname(f) + "\u201d?", sub: "The frame and everything in it leaves this page. Undo brings it back.", ok: "Remove", danger: true }).then(function (go) {
      if (!go) return; frameOp(f, "remove"); repaint();
    });
  }
  function addFrame() {
    var fs = frames();
    modal(function (box, close) {
      box.appendChild(h("h3", {}, ["Add a frame"]));
      var FX = window.AK_CASEFREE;
      if (FX && FX.canAdd()) {
        box.appendChild(h("div", { class: "aks-cpsub" }, ["A blank frame you build yourself, or a copy of a layout. It goes to the end, before the full case study."]));
        box.appendChild(h("div", { class: "aks-cpo", style: "margin-bottom:14px" }, [h("button", { type: "button", onclick: function () { close(); FX.addFrame(); repaint(); } }, ["Free frame",
          h("small", {}, ["Blank — add text, images, video, before / after, embeds. Style every block; switch to Canvas to place them anywhere."])])]));
        box.appendChild(h("div", { class: "aks-sec" }, ["Or copy a layout"]));
      } else box.appendChild(h("div", { class: "aks-cpsub" }, ["Pick a layout. A copy goes to the end, before the full case study. Rewrite it, then publish."]));
      var g = h("div", { class: "aks-pick" });
      fs.forEach(function (src) {
        g.appendChild(h("button", { class: "aks-b", type: "button", onclick: function () {
          close();
          E.batch(function () {
            var n = E.listOp(main, src, "add"), id = n && n.getAttribute("data-ak-li");
            for (var k = 0; n && k < 30; k++) {             // walk the copy to the end, before the full case study
              var all = frames(), at = all.indexOf(n); if (at < 0 || at === all.length - 1) break;
              E.listOp(main, n, "next");
              n = main.querySelector(':scope > [data-ak-li="' + id + '"]');
            }
            renumber();
          });
          rt(); repaint();
          var last = frames().pop(); if (last) jump(last);
        } }, [fname(src), h("small", {}, [E.hidden(src) ? "hidden" : ""])]));
      });
      box.appendChild(g);
      var gone = removedFrames();
      if (gone.length) {
        box.appendChild(h("div", { class: "aks-sec", style: "margin-top:14px" }, ["Bring back a removed frame"]));
        var g2 = h("div", { class: "aks-pick" });
        gone.forEach(function (o) {
          g2.appendChild(h("button", { class: "aks-b", type: "button", onclick: function () { close(); var n = restoreFrame(o); if (n) jump(n); } }, [o.name, h("small", {}, ["original"])]));
        });
        box.appendChild(g2);
      }
      box.appendChild(h("div", { class: "aks-acts", style: "border:0;padding:8px 0 0" }, [btn("Cancel", close)]));
    });
  }

  /* --------------------------------------------------------------- screens */
  function tabScreens(box) {
    var cs = cars();
    if (!cs.length) { box.appendChild(note("This page has no screens carousel.")); return; }
    cs.forEach(function (c, ci) {
      var st = c.st, cb = c.cb, ss = slides(st), cps = capsOf(cb), phone = isPhone(st);
      var seg = h("div", { class: "aks-cpseg", role: "group", "aria-label": "Screen type" }, [
        h("button", { type: "button", class: phone ? "on" : "", onclick: function () { if (!phone) { setType(st, true); repaint(); } } }, ["Phone"]),
        h("button", { type: "button", class: phone ? "" : "on", onclick: function () { if (phone) { setType(st, false); repaint(); } } }, ["Web"])
      ]);
      box.appendChild(sec(cs.length > 1 ? "Carousel " + (ci + 1) : "Screens \u00b7 " + ss.length, seg));
      if (cb && cps.length !== ss.length) {
        box.appendChild(h("div", { class: "aks-warn" }, [ss.length + " screens but " + cps.length + " captions. ",
          h("button", { type: "button", class: "aks-lnk", onclick: function () { matchCaps(st, cb); repaint(); } }, ["Match them"])]));
      }
      ss.forEach(function (sl, i) {
        var im = sl.querySelector("img"), cap = cps[i], ct = cap && cap.querySelector(".cap-t"), cd = cap && cap.querySelector(".cap-d");
        var fk = fld("Label", sl.getAttribute("data-k") || "", function (v) {
          E.batch(function () { E.setAttr(sl, { "data-k": v }); if (im) E.setAttr(im, { alt: (projName() ? projName() + " \u00b7 " : "") + v }); });
          rt();
        });
        var fs = h("div", { class: "fs" }, [fk.row]);
        if (ct) fs.appendChild(fld("Caption", ct.textContent, function (v) { E.setText(ct, v); }).row);
        if (cd) fs.appendChild(fld("Caption text", cd.textContent, function (v) { E.setText(cd, v); }, { multi: true }).row);
        box.appendChild(h("div", { class: "aks-cps" + (phone ? "" : " web") }, [
          h("div", { class: "th" }, [im ? h("img", { src: im.getAttribute("src"), alt: "" }) : null]),
          fs,
          h("div", { class: "ac" }, [
            ib(I.up, "Move earlier", function () { moveScreen(st, cb, i, "prev"); }, i === 0),
            ib(I.img, "Replace image", function () { replaceScreen(im); }),
            ib(I.down, "Move later", function () { moveScreen(st, cb, i, "next"); }, i === ss.length - 1),
            ib(I.trash, "Remove", function () { removeScreen(st, cb, i); }, ss.length < 2)
          ])
        ]));
      });
      box.appendChild(btn("Add screens", function () { addScreens(st, cb); }, "aks-wide", I.plus));
    });
    box.appendChild(note("Phone screens take each image\u2019s own shape. Tip: export screens at 2\u20133\u00d7 so they stay sharp full size."));
  }
  /* ---------------------------------------------------------- before / after */
  function cmpBoxes() { return main ? [].slice.call(main.querySelectorAll(".cmps")) : []; }
  function cmpItems(bx) { return bx.hasAttribute("data-ak-list") ? E.listItems(bx) : [].slice.call(bx.querySelectorAll(":scope > .cmp-w")); }
  function cmpPH(w) { return [].every.call(w.querySelectorAll(".cmp > img"), function (im) { return /media\/site\/compare-/.test(im.getAttribute("src") || ""); }); }
  function cmpLive(cm, reset) { var a = cm && cm.__cmp; if (a) { if (reset) a.reset(); else a.set(a.get(), true); } }
  function sideFiles(fs) {
    var bf = fs.filter(function (f) { return /before|\bold\b/i.test(f.name); })[0], af = fs.filter(function (f) { return /after|\bnew\b/i.test(f.name); })[0];
    if (!bf || !af || bf === af) { bf = fs[0]; af = fs[1] || null; }
    return [bf, af];
  }
  function tabCompare(box) {
    var bxs = cmpBoxes();
    if (!bxs.length) {
      var back = removedFrames().filter(function (o) { return o.el.querySelector(".cmps"); })[0];
      if (back) {
        box.appendChild(sec("No before / after frame"));
        box.appendChild(note("The Before / after frame was removed from this page. Bring it back to add your images \u2014 it returns hidden, right where it was."));
        box.appendChild(btn("Bring back the Before / after frame", function () { restoreFrame(back); }, "aks-wide aks-cmpadd", I.plus));
      } else box.appendChild(note("This page has no before / after frame."));
      return;
    }
    bxs.forEach(function (bx) {
      var f = bx.closest("[data-frame]"), hid = !!(f && E.hidden(f)), its = cmpItems(bx);
      function vis(on) { if (!f || on === !hid) return; E.batch(function () { E.hide(f, !on); renumber(); }); rt(); repaint(); }
      var seg = f ? h("div", { class: "aks-cpseg", role: "group", "aria-label": "Frame on the page" }, [
        h("button", { type: "button", class: hid ? "" : "on", onclick: function () { vis(true); } }, ["Shown"]),
        h("button", { type: "button", class: hid ? "on" : "", onclick: function () { vis(false); } }, ["Hidden"])
      ]) : null;
      box.appendChild(sec((bxs.length > 1 && f ? fname(f) + " \u00b7 " : "") + its.length + (its.length === 1 ? " comparison" : " comparisons"), seg));
      if (hid) box.appendChild(h("div", { class: "aks-warn" }, ["Hidden from visitors. Add your two images, then switch the frame to Shown."]));
      var fresh = its.length === 1 && cmpPH(its[0]);
      box.appendChild(btn(fresh ? "Add your before / after images" : "Add another before / after", function () { addCmp(bx); }, "aks-wide aks-cmpadd", I.plus));
      its.forEach(function (w, i) {
        var cm = w.querySelector(".cmp"); if (!cm) return;
        var ia = cm.querySelector(":scope > .cmp-a"), ibf = cm.querySelector(":scope > .cmp-b"), cap = w.querySelector(".cmp-c"),
            tb = cm.querySelector(':scope > .cmp-t[data-side="b"]'), ta = cm.querySelector(':scope > .cmp-t[data-side="a"]');
        function thumb(im, label) {
          return h("button", { type: "button", class: "aks-cmpth", title: "Replace the " + label.toLowerCase() + " image", "aria-label": "Replace the " + label.toLowerCase() + " image", onclick: function () { replaceCmp(im, label); } }, [
            h("img", { src: im ? im.getAttribute("src") : "", alt: "" }), h("span", {}, [label])
          ]);
        }
        function opt(label, opts, cur, fn) {
          return h("div", { class: "aks-cmprg" }, [label, h("div", { class: "aks-cpseg", role: "group", "aria-label": label }, opts.map(function (o) {
            return h("button", { type: "button", class: o[0] === cur ? "on" : "", onclick: function () { if (o[0] !== cur) fn(o[0]); } }, [o[1]]);
          }))]);
        }
        var st0 = parseFloat(cm.getAttribute("data-start")); if (isNaN(st0)) st0 = 50;
        var rng = h("input", { type: "range", min: "5", max: "95", step: "1", value: String(st0), "aria-label": "Handle starts at" }), rv = h("b", {}, [st0 + "%"]);
        rng.addEventListener("input", function () { rv.textContent = rng.value + "%"; if (cm.__cmp) cm.__cmp.set(+rng.value, true); });
        rng.addEventListener("change", function () { E.setAttr(cm, { "data-start": rng.value }); cmpLive(cm, true); });
        var fs = h("div", { class: "fs" }, [
          h("div", { class: "aks-cpg" }, [
            tb ? fld("Before label", tb.textContent, function (v) { E.setText(tb, v); cmpLive(cm); }, { ph: "Empty = no label" }).row : h("span"),
            ta ? fld("After label", ta.textContent, function (v) { E.setText(ta, v); cmpLive(cm); }, { ph: "Empty = no label" }).row : h("span")
          ]),
          cap ? fld("Caption", cap.textContent, function (v) { E.setText(cap, v); }, { multi: true, ph: "Empty = no caption" }).row : null,
          h("div", { class: "aks-cmpo" }, [
            opt("Split", [["x", "\u2194 Side by side"], ["y", "\u2195 Top / bottom"]], cm.getAttribute("data-dir") === "y" ? "y" : "x", function (v) { E.setAttr(cm, { "data-dir": v }); cmpLive(cm); repaint(); }),
            opt("Moves on", [["0", "Drag"], ["1", "Hover"]], cm.getAttribute("data-hover") === "1" ? "1" : "0", function (v) { E.setAttr(cm, { "data-hover": v }); repaint(); })
          ]),
          h("label", { class: "aks-cmprg" }, ["Handle starts at", rng, rv])
        ]);
        box.appendChild(h("div", { class: "aks-cmpr" }, [
          h("div", { class: "aks-cmpths" }, [thumb(ibf, "Before"), thumb(ia, "After")]),
          fs,
          h("div", { class: "ac" }, [
            ib(I.up, "Move earlier", function () { E.listOp(bx, w, "prev"); rt(); repaint(); }, i === 0),
            ib(IC.swap, "Swap before and after", function () { swapCmp(ia, ibf); }),
            ib(I.down, "Move later", function () { E.listOp(bx, w, "next"); rt(); repaint(); }, i === its.length - 1),
            ib(I.trash, "Remove", function () { E.listOp(bx, w, "remove"); rt(); repaint(); }, its.length < 2)
          ])
        ]));
      });
    });
    box.appendChild(note("Use the same size and framing for both images; the After image sets the shape. Click a thumbnail to replace it. In Edit you can also click either half of a slider on the page."));
  }
  function replaceCmp(im, label) {
    if (!im) return;
    pickFiles("image/*").then(function (fs) {
      if (!fs[0]) return;
      askImg(fs[0]).then(function (p) { if (!p) return; E.setImg(im, p.url); E.toast(label + " image replaced"); rt(); repaint(); });
    });
  }
  function swapCmp(ia, ibf) {
    if (!ia || !ibf) return;
    var a = ia.getAttribute("src"), b = ibf.getAttribute("src");
    E.batch(function () { E.setImg(ia, b); E.setImg(ibf, a); });
    rt(); repaint();
  }
  /* two clear slots: Before + After (picking two files in either slot fills both) */
  function addCmp(bx) {
    var got = { b: null, a: null };
    E.sheet(function (m, close) {
      var addB = h("button", { class: "aks-b pri", type: "button", disabled: true }, ["Add before / after"]);
      var slots = h("div", { class: "aks-cmpsls" });
      function slot(side, label, hint) {
        var b = h("button", { type: "button", class: "aks-cmpsl" + (got[side] ? " on" : ""), "aria-label": "Choose the " + label.toLowerCase() + " image" }, [
          got[side] ? h("img", { src: got[side].url, alt: "" }) : h("div", { class: "e", html: I.plus }),
          h("div", { class: "l" }, [h("b", {}, [label]), h("span", {}, [got[side] ? "Click to change" : hint])])
        ]);
        b.addEventListener("click", function () {
          pickFiles("image/*", true).then(function (fs) {
            if (!fs.length) return;
            if (fs.length > 1) {
              var pr = sideFiles(fs);
              askImg(pr[0]).then(function (pb) {
                if (pb) got.b = pb;
                return pr[1] ? askImg(pr[1]) : null;
              }).then(function (pa) { if (pa) got.a = pa; paint(); });
            } else askImg(fs[0]).then(function (p) { if (p) { got[side] = p; paint(); } });
          });
        });
        return b;
      }
      function paint() {
        slots.innerHTML = "";
        slots.appendChild(slot("b", "Before", "The old screen"));
        slots.appendChild(slot("a", "After", "The new screen"));
        addB.disabled = !(got.b && got.a);
      }
      addB.addEventListener("click", function () {
        if (!(got.b && got.a)) return;
        close(); applyCmp(bx, got.b.url, got.a.url);
      });
      m.appendChild(h("h3", {}, ["Add a before / after"]));
      m.appendChild(h("div", { class: "sub" }, ["Choose the old screen and the new one. Export both at the same size and framing so they line up."]));
      m.appendChild(slots);
      m.appendChild(h("div", { class: "aks-acts", style: "border:0;padding:8px 0 0" }, [h("button", { class: "aks-b", type: "button", onclick: close }, ["Cancel"]), addB]));
      paint();
    });
  }
  function applyCmp(bx, ub, ua) {
    var its = cmpItems(bx), last = its[its.length - 1]; if (!last) return;
    var reuse = its.length === 1 && cmpPH(last), n = null;
    E.batch(function () {
      n = reuse ? last : E.listOp(bx, last, "add"); if (!n) return;
      var b2 = n.querySelector(".cmp-b"), a2 = n.querySelector(".cmp-a");
      if (b2) E.setImg(b2, ub);
      if (a2) E.setImg(a2, ua);
    });
    rt(); repaint();
    var f = bx.closest("[data-frame]");
    E.toast(f && E.hidden(f) ? "Before / after added \u2014 switch the frame to Shown when ready" : "Before / after added");
  }
  function moveScreen(st, cb, i, kind) {
    E.batch(function () {
      var s = slides(st)[i], c = capsOf(cb)[i];
      if (s) E.listOp(st, s, kind); if (c) E.listOp(cb, c, kind);
    });
    rt(); repaint();
  }
  function removeScreen(st, cb, i) {
    E.batch(function () {
      var s = slides(st)[i], c = capsOf(cb)[i];
      if (s) E.listOp(st, s, "remove"); if (c && capsOf(cb).length > 1) E.listOp(cb, c, "remove");
    });
    rt(); repaint();
  }
  function replaceScreen(im) {
    if (!im) return;
    pickFiles("image/*").then(function (fs) {
      if (!fs[0]) return;
      askImg(fs[0]).then(function (p) { if (!p) return; E.setImg(im, p.url); E.toast(p.fmt === "image/webp" ? "Screen replaced \u00b7 WebP" : "Screen replaced"); rt(); repaint(); });
    });
  }
  function addCap(cb, t, d) {
    var cs = capsOf(cb), last = cs[cs.length - 1]; if (!last) return;
    var n = E.listOp(cb, last, "add"); if (!n) return;
    var ct = n.querySelector(".cap-t"), cd = n.querySelector(".cap-d");
    if (ct) E.setText(ct, t || "What this screen is for."); if (cd) E.setText(cd, d || "One line on the key detail.");
  }
  function matchCaps(st, cb) {
    E.batch(function () {
      var want = slides(st).length;
      for (var g = 0; capsOf(cb).length < want && g < 40; g++) addCap(cb);
      for (var k = 0; capsOf(cb).length > want && capsOf(cb).length > 1 && k < 40; k++) E.listOp(cb, capsOf(cb).pop(), "remove");
    });
    rt();
  }
  function addScreens(st, cb) {
    pickFiles("image/*", true).then(function (files) {
      if (!files.length) return;
      var out = [];
      (function next(i) {
        if (i >= files.length) return done();
        askImg(files[i]).then(function (p) { if (p) out.push(p); next(i + 1); }, function () { next(i + 1); });
      })(0);
      function done() {
        if (!out.length) return;
        E.batch(function () {
          out.forEach(function (p) {
            var ss = slides(st), last = ss[ss.length - 1]; if (!last) return;
            var n = E.listOp(st, last, "add"); if (!n) return;
            var k = "Screen " + slides(st).length, im = n.querySelector("img");
            E.setAttr(n, { "data-k": k });
            if (im) { E.setImg(im, p.url); E.setAttr(im, { alt: (projName() ? projName() + " \u00b7 " : "") + k }); }
            if (cb) addCap(cb);
          });
        });
        rt(); repaint();
        E.toast("Added " + out.length + " screen" + (out.length === 1 ? "" : "s") + " \u2014 label and caption them, then publish");
      }
    });
  }

  /* ------------------------------------------------------------------ look */
  function tabLook(box) {
    var cur = curAcc().toUpperCase(), custom = !!main.getAttribute("data-acc");
    box.appendChild(sec("Accent colour"));
    box.appendChild(note("The project\u2019s own colour: the Fill swatch, metric numbers, quote rules and status dots. Text uses a darker or lighter shade of it, so it stays readable in both themes."));
    var row = h("div", { class: "aks-cpsw" });
    SWATCH.forEach(function (c) {
      row.appendChild(h("button", { type: "button", class: c === cur ? "on" : "", title: c, "aria-label": "Accent " + c, style: "background:" + c, onclick: function () { setAccent(c); repaint(); } }));
    });
    var pick = h("input", { type: "color", value: /^#[0-9a-f]{6}$/i.test(cur) ? cur : "#FF6B5C", "aria-label": "Custom accent colour", title: "Custom colour" });
    pick.addEventListener("change", function () { setAccent(pick.value); repaint(); });
    row.appendChild(pick);
    box.appendChild(row);
    var mt = main.querySelector(".mt-v");
    box.appendChild(h("div", { class: "aks-cpk", "data-s": "ok", style: "border:0" }, [
      h("span", { class: "d", style: "background:" + cur }),
      h("div", { class: "gr" }, [h("div", { class: "t" }, [cur + (custom ? "" : " \u00b7 page default")]),
        h("div", { class: "s" }, [mt ? h("span", { style: "font-weight:800;font-size:1.1rem;color:" + getComputedStyle(mt).color }, [norm(mt.textContent) || "+35%"]) : null, mt ? " \u2190 how metric numbers read in this theme" : ""])]),
      custom ? btn("Page default", function () { resetAccent(); }, "", I.reset) : null
    ]));
    box.appendChild(sec("Screens"));
    cars().forEach(function (c, i) {
      var phone = isPhone(c.st);
      box.appendChild(h("div", { class: "aks-cpk", "data-s": "ok" }, [
        h("div", { class: "gr" }, [h("div", { class: "t" }, [(cars().length > 1 ? "Carousel " + (i + 1) : "Screens carousel") + " \u00b7 " + slides(c.st).length + " screens"]),
          h("div", { class: "s" }, [phone ? "Phone: screens side by side on a dotted canvas" : "Web: one wide screen at a time"])]),
        h("div", { class: "aks-cpseg" }, [
          h("button", { type: "button", class: phone ? "on" : "", onclick: function () { if (!phone) { setType(c.st, true); repaint(); } } }, ["Phone"]),
          h("button", { type: "button", class: phone ? "" : "on", onclick: function () { if (phone) { setType(c.st, false); repaint(); } } }, ["Web"])
        ])
      ]));
    });
  }
  function resetAccent() {
    E.source().then(function (src) {
      var o = src && src.querySelector(".pr.fill .sw > span");
      E.batch(function () {
        E.setAttr(main, { style: "", "data-acc": "" });
        var sw = swatchEl(); if (sw && o) E.setText(sw, norm(o.textContent));
      });
      repaint();
    });
  }

  /* ----------------------------------------------------------------- links */
  function placeOf(a) {
    if (a.closest(".tb")) return "Header button";
    if (a.closest(".lyr")) return "Layers panel";
    if (a.closest(".ex")) return "End of page";
    if (a.closest(".foot")) return "Footer";
    return "In the page";
  }
  function btnText(a) { var s = a.querySelector("span:last-child"); return s && !s.children.length ? s : (a.children.length && !a.querySelector("span") ? null : a); }
  function tabLinks(box) {
    var all = [].filter.call(document.querySelectorAll("a[href]"), function (a) {
      if (a.closest(".aks-ui,[data-ak-transient]") || a.classList.contains("tb-ak")) return false;
      return /^(https?:|mailto:|#$)/i.test(a.getAttribute("href") || "") || !!a.closest(".ex");
    });
    var groups = {}, order = [];
    all.forEach(function (a) { var k = a.getAttribute("href"); if (!groups[k]) { groups[k] = []; order.push(k); } groups[k].push(a); });
    box.appendChild(sec("Links"));
    box.appendChild(note("One address per row \u2014 changing it updates every place that uses it."));
    order.forEach(function (k) {
      var g = groups[k], places = g.map(function (a) { return placeOf(a) + " \u00b7 " + (norm(a.textContent) || a.getAttribute("aria-label") || "icon"); });
      var f = fld(places.join("  \u2022  "), k, function (v) {
        if (!v) return;
        E.batch(function () { g.forEach(function (a) { E.setHref(a, v); }); });
        E.toast("Link updated in " + g.length + " place" + (g.length === 1 ? "" : "s")); repaint();
      }, { type: "url", spell: false });
      box.appendChild(h("div", { style: "margin-bottom:12px" }, [f.row]));
    });
    var bl = main && main.querySelector('.ex [data-ak-list="button"]');
    if (!bl) return;
    var bs = E.listItems(bl);
    box.appendChild(sec("Buttons at the end", btn("Add button", function () { addButton(bl); }, "", I.plus)));
    bs.forEach(function (a, i) {
      var te = btnText(a);
      var fl = te ? fld("Label", norm(te.textContent), function (v) { if (v) { E.setText(te, v); repaint(); } }) : null;
      var fu = fld("Link", a.getAttribute("href") || "", function (v) { if (v) { E.setHref(a, v); repaint(); } }, { type: "url", spell: false });
      box.appendChild(h("div", { class: "aks-cps", style: "grid-template-columns:minmax(0,1fr) auto" }, [
        h("div", { class: "fs aks-cpg" }, [fl ? fl.row : h("span"), fu.row]),
        h("div", { class: "ac" }, [
          ib(I.up, "Move earlier", function () { E.listOp(bl, a, "prev"); repaint(); }, i === 0),
          ib(I.down, "Move later", function () { E.listOp(bl, a, "next"); repaint(); }, i === bs.length - 1),
          ib(I.trash, "Remove", function () { E.listOp(bl, a, "remove"); repaint(); }, bs.length < 2)
        ])
      ]));
    });
  }
  function addButton(bl) {
    var bs = E.listItems(bl), src = bs.filter(function (a) { return a.classList.contains("bo"); })[0] || bs[bs.length - 1];
    if (!src) return;
    E.batch(function () {
      var n = E.listOp(bl, src, "add"); if (!n) return;
      var te = btnText(n); if (te) E.setText(te, "New button \u2197");
      E.setHref(n, "#");
    });
    repaint();
  }

  /* ------------------------------------------------------------------ page */
  function tabPage(box) {
    var name = projName(), reg = E.newPages()[E.page];
    box.appendChild(sec("Project name"));
    var fn = fld("Name \u2014 renamed everywhere it\u2019s written (" + countName(name) + " places)", name, null);
    var go = btn("Rename", function () {
      var v = norm(fn.el.value); if (!v || v === name) return;
      var n; E.batch(function () { n = renameAll(name, v); });
      var m = E.meta();
      if (m.title && m.title.indexOf(name) >= 0) E.setMeta("title", m.title.split(name).join(v));
      if (m.description && m.description.indexOf(name) >= 0) E.setMeta("description", m.description.split(name).join(v));
      var np = E.newPages(); if (np[E.page]) { np[E.page].title = v; E.setNewPages(np); }
      loadCat().then(function (d) { var it = itemFor(d, E.page); if (it && it.title === name) { it.title = v; return saveCat(d); } });
      rt(); E.toast("Renamed in " + n + " places"); repaint();
    }, "pri");
    box.appendChild(h("div", { style: "display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:end" }, [fn.row, go]));
    box.appendChild(sec("Search & sharing"));
    var m = E.meta();
    box.appendChild(h("div", { class: "aks-cpk", "data-s": "ok" }, [
      h("div", { class: "gr" }, [h("div", { class: "t" }, [m.title || "No title"]), h("div", { class: "s" }, [m.description || "No description"])]),
      btn("Edit SEO", function () { if (panel) panel.close(); E.open("seo"); }, "", I.pen)
    ]));
    box.appendChild(sec("Import"));
    box.appendChild(h("div", { class: "aks-cpk", "data-s": "ok" }, [
      h("div", { class: "gr" }, [h("div", { class: "t" }, ["Fill from a PDF or images"]), h("div", { class: "s" }, ["Reads a case study on this device: texts go to the matching frames, screens are cut out of the boards."])]),
      btn("Import", importModal, "", I.img)
    ]));
    var ck = h("div"); box.appendChild(sec("Before visitors see it")); box.appendChild(ck);
    ck.appendChild(note("Checking\u2026"));
    checklist(reg).then(function (rows) {
      ck.innerHTML = "";
      rows.forEach(function (r) {
        ck.appendChild(h("div", { class: "aks-cpk", "data-s": r.ok ? "ok" : "warn" }, [
          h("span", { class: "d" }, [r.ok ? "\u2713" : "!"]),
          h("div", { class: "gr" }, [h("div", { class: "t" }, [r.t]), h("div", { class: "s" }, [r.s])]),
          r.act || null
        ]));
      });
    });
  }
  var TODO = [];
  function clearTodo() { TODO.forEach(function (e) { e.removeAttribute("data-aks-todo"); }); TODO = []; }
  function showTodo(els) {
    clearTodo(); TODO = els.slice();
    TODO.forEach(function (e) { e.setAttribute("data-aks-todo", ""); });
    if (TODO[0]) { var el = TODO[0].closest(".sl") || TODO[0]; jump(el); }
    E.toast(TODO.length + " marked with an amber outline \u2014 Edit to rewrite them");
  }
  var NOTODO = ".fl,.sub,.core-l,.flow-l,.kl,.tt-h,.props-h,.note-h,.sel-t,.pk,.pc-l,.ex-h,.nt-n,.pt-n,.mt-k,.ft-n,.ln-nx,.foot";
  /* frames hidden from visitors (the shipped Before / after and Free frame) are not left-overs */
  function shown(el) { var f = el.closest("[data-frame]"); return !f || f.ownerDocument !== document || !E.hidden(f); }
  function contentTexts(rootEl) {
    return leafTexts(rootEl).filter(function (el) { return el.closest("main") && !el.closest(NOTODO) && norm(el.textContent).length >= 12 && shown(el); });
  }
  function checklist(reg) {
    var base = reg && reg.base;
    var baseDoc = base ? fetch(base + ".html", { cache: "no-store" }).then(function (r) { return r.ok ? r.text() : null; }).then(function (t) { return t ? new DOMParser().parseFromString(t, "text/html") : null; })["catch"](function () { return null; }) : Promise.resolve(null);
    return Promise.all([baseDoc, loadCat()]).then(function (r) {
      var bd = r[0], d = r[1], it = itemFor(d, E.page), rows = [];
      var baseName = base === TPL ? "the template" : (reg && reg.seed && reg.seed.from) || base;
      if (bd) {
        var bt = {}; contentTexts(bd.body).forEach(function (e) { bt[norm(e.textContent)] = 1; });
        var left = contentTexts(main).filter(function (e) { return bt[norm(e.textContent)]; });
        rows.push({ ok: !left.length, t: left.length ? left.length + " texts still from " + baseName : "Every text rewritten",
          s: left.length ? "They read exactly like the page you started from." : "Nothing left over from " + baseName + ".",
          act: left.length ? btn("Show", function () { showTodo(left); }) : null });
        var bi = {}; [].forEach.call(bd.querySelectorAll("main img"), function (im) { bi[(im.getAttribute("src") || "").split("?")[0]] = 1; });
        var imgs = [].filter.call(main.querySelectorAll("img"), function (im) { return !im.closest('[data-fx-lib="1"]') && shown(im) && (bi[(im.getAttribute("src") || "").split("?")[0]] || /case-template-/.test(im.getAttribute("src") || "")); });
        rows.push({ ok: !imgs.length, t: imgs.length ? imgs.length + " images still from " + baseName : "Every image replaced",
          s: imgs.length ? "Cover and screens \u2014 replace them in Edit or the Screens tab." : "Cover and screens are this project\u2019s own.",
          act: imgs.length ? btn("Show", function () { showTodo(imgs); }) : null });
      }
      var dead = [].filter.call(document.querySelectorAll("a[href]"), function (a) { return !a.closest(".aks-ui,[data-ak-transient]") && a.getAttribute("href") === "#"; });
      rows.push({ ok: !dead.length, t: dead.length ? dead.length + " button" + (dead.length === 1 ? "" : "s") + " without a link" : "Every button has a link",
        s: dead.length ? "Set them in Links & buttons." : "Behance, prototype and the rest point somewhere real.",
        act: dead.length ? btn("Fix", function () { curTab = "links"; repaint(); }) : null });
      var cv = main.querySelector("img.cover"), cvs = cv ? cv.getAttribute("src") || "" : "";
      if (it) {
        var same = it.cover && cvs && it.cover.split("?")[0] === cvs.split("?")[0];
        rows.push({ ok: !!(it.cover && !/case-template-/.test(it.cover)), t: "Tile cover", s: same ? "Same as the page cover \u2014 they stay in sync." : (/case-template-/.test(it.cover || "") ? "Still the placeholder." : "Its own image (set in Edit or Cover Studio)."),
          act: cvs && !same ? btn("Use page cover", function () { it.cover = cvs; delete it.coverPos; saveCat(d).then(function () { E.toast("Tile cover updated"); repaint(); }); }) : null });
        rows.push({ ok: !it.hidden, t: it.hidden ? "Hidden from visitors" : "Visible on the site",
          s: it.hidden ? "Not in the case-study lists yet. Show it once the checks above pass." : "Listed with the other case studies after you publish.",
          act: btn(it.hidden ? "Show on site" : "Hide", function () { if (it.hidden) delete it.hidden; else it.hidden = true; saveCat(d).then(function () { E.toast(it.hidden ? "Hidden \u2014 publish to apply" : "Visible \u2014 publish to apply"); repaint(); }); }, it.hidden ? "pri" : "") });
      } else {
        rows.push({ ok: false, t: "No case-study tile points here", s: "Visitors can only reach this page by its address." });
      }
      return rows;
    });
  }

  /* ========================================================= in-page chips */
  var chipT = 0;
  function chipsSoon() { clearTimeout(chipT); chipT = setTimeout(chips, 40); }
  function chips() {
    [].forEach.call(document.querySelectorAll(".aks-cpc"), function (n) { n.remove(); });
    if (!ON_CASE || !E.on()) return;
    css();
    var fs = frames();
    fs.forEach(function (f, i) {
      var fl = f.querySelector(":scope > .fl"); if (!fl) return;
      var hid = E.hidden(f), rm = window.AK_CASEBOX ? window.AK_CASEBOX.removed(f).length : 0;
      function b(icon, title, fn, off, cls, label) {
        var x = h("button", { type: "button", title: title, "aria-label": title, class: cls || "", html: icon + (label ? "<span>" + label + "</span>" : "") });
        x.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); fn(); });
        if (off) x.disabled = true; return x;
      }
      fl.appendChild(h("span", { class: "aks-ui aks-cpc", "data-ak-transient": "" }, [
        b(I.up, "Move frame up", function () { frameOp(f, "prev"); chipsSoon(); }, i === 0),
        b(I.down, "Move frame down", function () { frameOp(f, "next"); chipsSoon(); }, i === fs.length - 1),
        b(IC.copy, "Duplicate frame", function () { frameOp(f, "add"); chipsSoon(); }),
        b(hid ? I.eyeoff : I.eye, hid ? "Show frame to visitors" : "Hide frame from visitors", function () { E.batch(function () { E.hide(f, !hid); renumber(); }); rt(); chipsSoon(); }),
        b(I.trash, "Remove frame", function () { removeFrame(f); }, fs.length < 2, "dgr"),
        f.querySelector(".cmps") ? b(IC.swap, "Before / after images", function () { openPanel("compare"); }, false, "", "Images") : null,
        rm ? b(I.undo, "Bring back boxes removed from this frame", function () { window.AK_CASEBOX.sheet(f); }, false, "", rm + " removed") : null,
        b(IC.frames, "All frames", function () { openPanel("frames"); }, false, "", "Frames")
      ]));
    });
    cars().forEach(function (c) {
      var hd = c.st.parentElement.querySelector(".sc-h"); if (!hd) return;
      var x = h("button", { type: "button", html: I.img + "<span>Manage screens</span>" });
      x.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); openPanel("screens"); });
      hd.appendChild(h("span", { class: "aks-ui aks-cpc", "data-ak-transient": "" }, [x]));
    });
  }

  /* ============================================== new page: first visit seed */
  function seed() {
    var np = E.newPages(), r = np[E.page];
    if (!r || !r.seed || r.seeded) return;
    var s = r.seed;
    E.batch(function () {
      if (s.from && s.name) renameAll(s.from, s.name);
      if (s.tagline) { var t = main.querySelector(".ov-t .tag > span"); if (t) E.setText(t, s.tagline); }
      if (s.acc) { E.setAttr(main, { style: "--k-acc:" + s.acc, "data-acc": s.acc }); var sw = swatchEl(); if (sw) E.setText(sw, s.acc.toUpperCase()); }
      cars().forEach(function (c) {
        if (isPhone(c.st) !== (s.phone !== false)) E.setAttr(c.st, { class: s.phone !== false ? "stage strip" : "stage" });
        if (r.base === TPL && s.phone === false) slides(c.st).forEach(function (sl) { var im = sl.querySelector("img"); if (im && /case-template-screen/.test(im.getAttribute("src") || "")) E.setImg(im, PH.web); });
      });
    });
    E.setMeta("title", s.name + " \u2014 case study \u00b7 Ajay Katta");
    if (s.tagline) E.setMeta("description", s.name + ": " + s.tagline);
    if (s.imp) { rt(); seedImport(s); return; }
    r.seeded = Date.now(); np[E.page] = r; E.setNewPages(np);
    rt();
  }
  function markSeeded() { var np = E.newPages(), r = np[E.page]; if (r) { r.seeded = Date.now(); np[E.page] = r; E.setNewPages(np); } }
  /* the wizard's import (IndexedDB case-import:<key>) fills the template once, as one undo step */
  function seedImport(s) {
    var k = "case-import:" + E.page;
    Promise.all([idbGet(k), loadCI()]).then(function (a) {
      var pkg = a[0], CI = a[1];
      if (!pkg) { markSeeded(); return; }
      var rep; E.batch(function () { rep = CI.apply(E, main, pkg, { name: s.name }); });
      var F = pkg.fill || {};
      if (!s.tagline && (F.tagline || F.lead)) E.setMeta("description", s.name + ": " + (F.tagline || F.lead));
      markSeeded(); idbSet(k, null)["catch"](function () {});
      rt(); chipsSoon();
      E.toast("Imported \u00b7 " + rep.frames + " of 8 frames filled \u00b7 " + rep.screens + " screen" + (rep.screens === 1 ? "" : "s") + " \u2014 check the amber ones");
      setTimeout(function () { openPanel("page"); }, 700);
    }, function () { E.toast("Couldn\u2019t finish the import \u2014 reload the page to try again"); });
  }
  function importModal() {
    if (panel) panel.close();
    loadCI().then(function (CI) {
      modal(function (box, close) {
        box.appendChild(h("div", { class: "aks-cph", style: "padding:0 0 10px" }, [
          h("div", { class: "gr" }, [h("h3", {}, ["Fill from a PDF or images"]), h("div", { class: "aks-cpsub" }, ["Replaces the texts and screens it finds on this page. Anything it can\u2019t place stays as it is \u2014 Undo brings it all back."])]),
          h("button", { type: "button", class: "aks-cpx", "aria-label": "Close", html: I.x, onclick: close })
        ]));
        var c0 = cars()[0], ctl = CI.ui(box, { phone: c0 ? isPhone(c0.st) : true, kindSwitch: true });
        var err = h("div", { class: "aks-cpe" });
        var go = btn("Fill this page", function () {
          if (!ctl.ready()) { err.textContent = ctl.busy() ? "Still reading \u2014 one moment." : "Add a PDF or images first."; return; }
          go.disabled = true; err.textContent = "";
          ctl.pack().then(function (pkg) {
            var rep; E.batch(function () { rep = CI.apply(E, main, pkg, { name: projName() }); });
            close(); rt(); chipsSoon();
            E.toast("Filled " + rep.frames + " of 8 frames \u00b7 " + rep.screens + " screens \u2014 Undo reverts it");
          }, function () { go.disabled = false; err.textContent = "Couldn\u2019t prepare the screens."; });
        }, "pri", I.plus);
        box.appendChild(err);
        box.appendChild(h("div", { class: "aks-acts", style: "border:0;padding:12px 0 0" }, [btn("Cancel", close), go]));
      }, "wide");
    }, function () { E.toast("Couldn\u2019t load the importer \u2014 check your connection"); });
  }
  /* the page cover and the case-study tile cover are one picture: the tile cover leads when the page opens,
     a cover replaced on the page (Edit) becomes the tile cover */
  function isPH(u) { return !u || /case-template-/.test(u); }
  function coverSync() {
    var cv = main && main.querySelector("img.cover"); if (!cv) return;
    function toPage() {
      loadCat().then(function (d) {
        var it = d && itemFor(d, E.page); if (!it || isPH(it.cover) || it.cover === (cv.getAttribute("src") || "")) return;
        E.setImg(cv, it.cover);
      });
    }
    new MutationObserver(function () {
      var u = cv.getAttribute("src") || ""; if (isPH(u)) return;
      loadCat().then(function (d) {
        var it = d && itemFor(d, E.page); if (!it || it.cover === u) return;
        it.cover = u; delete it.coverPos;
        saveCat(d).then(function () { E.toast("Tile cover updated to match"); });
      });
    }).observe(cv, { attributes: true, attributeFilter: ["src"] });
    document.addEventListener("ak-data-replaced", toPage);
    toPage();
  }
  function banner() {
    if (!E.standIn) return;
    css();
    var r = E.newPages()[E.page] || {};
    document.body.appendChild(h("div", { class: "aks-ui aks-cpbn", role: "status" }, [
      h("i"), h("span", {}, ["New page \u00b7 " + E.page + ".html isn\u2019t live yet \u2014 Publish creates it"]),
      h("button", { type: "button", onclick: function () { openPanel("page"); } }, ["Checklist"])
    ]));
    if (r.title) document.title = r.title + " \u2014 draft \u00b7 Ajay Katta";
  }

  /* ================================================================ WIZARD */
  function newCase() {
    css();
    loadCat().then(function (d) {
      var seen = {}, bases = [{ key: TPL, title: "Blank template", sub: "All 8 frames with writing prompts and placeholder images", from: "Project name" },
        { key: TPL, imp: true, title: "Import a PDF or images", sub: "Reads your case study on this device \u2014 fills the frames and cuts out the screens. You check it before publishing.", from: "Project name" }];
      (d.items || []).forEach(function (it) {
        var k = pgKey(it.page); if (!/^case-/.test(k) || seen[k] || k === TPL) return;
        var np = E.newPages()[k]; if (np && !np.live) return;     // copy only pages that are live
        seen[k] = 1; bases.push({ key: k, title: "Copy of " + it.title, sub: "Same frames and layout \u2014 you rewrite the text and swap the images", from: it.title });
      });
      wizard(bases, d);
    });
  }
  function wizard(bases, d) {
    var st = { base: bases[0], phone: true, acc: SWATCH[2], hide: true, slugTouched: false };
    modal(function (box, close) {
      box.appendChild(h("div", { class: "aks-cph", style: "padding:0 0 10px" }, [
        h("div", { class: "gr" }, [h("h3", {}, ["New case study page"]), h("div", { class: "aks-cpsub" }, ["Same format as Jobly, MotoCare, FinTrack and CoinWave"])]),
        h("button", { type: "button", class: "aks-cpx", "aria-label": "Close", html: I.x, onclick: close })
      ]));
      var fN = fld("Project name", "", null, { ph: "e.g. Pulse" });
      var fS = fld("Page address", "", null, { ph: "case-pulse", spell: false });
      var fT = fld("One-line promise (optional)", "", null, { ph: "e.g. Book a doctor in two taps" });
      fN.el.addEventListener("input", function () { if (!st.slugTouched) fS.el.value = "case-" + slugOf(fN.el.value); });
      fS.el.addEventListener("input", function () { st.slugTouched = true; });
      var g = h("div", { class: "aks-cpg" }, [fN.row, fS.row]); fT.row.classList.add("full"); g.appendChild(fT.row);
      box.appendChild(g);
      box.appendChild(sec("Start from"));
      var opts = h("div", { class: "aks-cpo" });
      function paintOpts() {
        opts.innerHTML = "";
        bases.forEach(function (b) {
          opts.appendChild(h("button", { type: "button", class: b === st.base ? "on" : "", onclick: function () { st.base = b; paintOpts(); syncImp(); } }, [b.title, h("small", {}, [b.sub])]));
        });
      }
      paintOpts(); box.appendChild(opts);
      var impBox = h("div", { hidden: true }), ctl = null;
      box.appendChild(impBox);
      function syncImp() {
        impBox.hidden = !st.base.imp;
        if (!st.base.imp || impBox.firstChild) return;
        impBox.appendChild(note("Loading the importer\u2026"));
        loadCI().then(function (CI) {
          impBox.innerHTML = "";
          ctl = CI.ui(impBox, { phone: st.phone, onResult: function (r) {
            if (!norm(fN.el.value) && r.title) { fN.el.value = r.title; if (!st.slugTouched) fS.el.value = "case-" + slugOf(r.title); }
            if (!norm(fT.el.value) && r.tagline) fT.el.value = r.tagline;
            if (!st.accSet && r.accent) { st.acc = r.accent; paintSw(); }
            if (!st.phoneSet && r.kind) { st.phone = r.kind === "phone"; paintSeg(); ctl.setKind(st.phone); }
          } });
        }, function () { impBox.innerHTML = ""; impBox.appendChild(h("div", { class: "aks-warn" }, ["Couldn\u2019t load the importer \u2014 check your connection."])); });
      }
      var seg = h("div", { class: "aks-cpseg" });
      function paintSeg() {
        seg.innerHTML = "";
        [["Phone app", true], ["Web app", false]].forEach(function (o) {
          seg.appendChild(h("button", { type: "button", class: st.phone === o[1] ? "on" : "", onclick: function () { st.phone = o[1]; st.phoneSet = true; paintSeg(); if (ctl) ctl.setKind(st.phone); } }, [o[0]]));
        });
      }
      paintSeg();
      box.appendChild(sec("Screens", seg));
      var sw = h("div", { class: "aks-cpsw" });
      function paintSw() {
        sw.innerHTML = "";
        SWATCH.forEach(function (c) { sw.appendChild(h("button", { type: "button", class: c === st.acc ? "on" : "", style: "background:" + c, "aria-label": "Accent " + c, onclick: function () { st.acc = c; st.accSet = true; paintSw(); } })); });
        var p = h("input", { type: "color", value: st.acc, "aria-label": "Custom accent colour" });
        p.addEventListener("change", function () { st.acc = p.value.toUpperCase(); st.accSet = true; paintSw(); });
        sw.appendChild(p);
      }
      paintSw();
      box.appendChild(sec("Accent colour")); box.appendChild(sw);
      var cb = h("input", { type: "checkbox", checked: true });
      cb.addEventListener("change", function () { st.hide = cb.checked; });
      box.appendChild(h("label", { class: "aks-cpcb", style: "margin-top:18px" }, [cb, "Keep it hidden from visitors until I\u2019m done"]));
      var err = h("div", { class: "aks-cpe" }); box.appendChild(err);
      var make = btn("Create page", function () { create(); }, "pri", I.plus);
      box.appendChild(h("div", { class: "aks-acts", style: "border:0;padding:12px 0 0" }, [btn("Cancel", close), make]));
      box.addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); create(); } });
      setTimeout(function () { fN.el.focus(); }, 60);
      function create() {
        if (st.base.imp && !(ctl && ctl.ready())) { err.textContent = ctl && ctl.busy() ? "Still reading your file \u2014 one moment." : "Add a PDF or images first, or pick another starting point."; return; }
        var name = norm(fN.el.value), key = norm(fS.el.value).toLowerCase().replace(/\.html$/, "");
        if (!name) { err.textContent = "Give the project a name."; fN.el.focus(); return; }
        if (!/^case-/.test(key)) key = "case-" + key;
        key = "case-" + slugOf(key.slice(5));
        if (key === "case-") { err.textContent = "The page address needs letters or numbers."; return; }
        if (E.pages().indexOf(key) >= 0 || E.newPages()[key] || itemFor(d, key)) { err.textContent = key + ".html is already taken \u2014 pick another address."; return; }
        make.disabled = true; err.textContent = "";
        fetch(key + ".html", { method: "HEAD", cache: "no-store" }).then(function (r) { return r.ok; })["catch"](function () { return false; }).then(function (exists) {
          if (exists) { make.disabled = false; err.textContent = key + ".html already exists on the site \u2014 pick another address."; return; }
          return (st.base.imp ? ctl.pack() : Promise.resolve(null)).then(function (pkg) {
            var tagline = norm(fT.el.value), P = (pkg && pkg.fill && pkg.fill.props) || {};
            var item = { id: "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), title: name, tag: "Case study", desc: tagline, cover: PH.cover,
              meta: { role: P.role || "", timeline: P.timeline || "", platform: P.platform || (st.phone ? "iOS & Android" : "Web"), focus: "", software: (P.tools || []).join(", ") }, blocks: [], spacing: 0, size: "m", featured: false, page: key + ".html" };
            if (st.hide) item.hidden = true;
            return (pkg ? idbSet("case-import:" + key, pkg) : Promise.resolve()).then(function () {
              var np = E.newPages();
              np[key] = { base: st.base.key, title: name, at: Date.now(), seed: { name: name, from: st.base.from, tagline: tagline, acc: st.acc, phone: st.phone, imp: pkg ? 1 : 0 } };
              E.setNewPages(np);
              d.items = d.items || []; d.items.unshift(item);
              return saveCat(d);
            });
          }).then(function () {
            close();
            location.assign(st.base.key + ".html?as=" + encodeURIComponent(key) + "#edit");
          }, function () { make.disabled = false; err.textContent = "Couldn\u2019t save \u2014 this browser\u2019s storage may be full."; });
        });
      }
    }, "wide");
  }

  /* ================================================================== boot */
  window.AK_CASEPAGE = { newCase: newCase, open: openPanel,
    kit: { h: h, btn: btn, ib: ib, modal: modal, pickFiles: pickFiles, askImg: askImg, rt: rt, jump: jump, frames: frames, renumber: renumber, repaint: repaint } };
  if (ON_CASE) {
    css();
    E.addTool("Case page", IC.frames, function () { openPanel(); });
    seed();
    coverSync();
    banner();
    new MutationObserver(chipsSoon).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    document.addEventListener("ak-list-changed", chipsSoon);
    chipsSoon();
    if (!window.AK_CASEFREE) document.head.appendChild(h("script", { src: "case-free.js?v=2" }));
    if (!window.AK_CASEBOX) document.head.appendChild(h("script", { src: "case-box.js?v=3" }));
  }
})();
