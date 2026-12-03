/* ==========================================================================
   case-box.js — admin only, case pages (loaded by case-admin.js). In Edit mode
   every box inside a frame (heading, text, card, note, flow, step, picture,
   grid, table…) can be resized, copied, moved and removed:
   · hover = the nearest card / list item (else the frame's own box): blue outline,
     three handles and a toolbar · ↖ Parent / ↘ Inside walk the levels (the choice
     holds while the pointer stays inside it)
   · right edge = width (% of its container; cards in a grid snap to "n per row",
     stored on the grid — desktop ≥900 and tablets apart) · bottom edge = height
     (never below its text; pictures keep their shape, so it scales the width) ·
     corner = both · Alt = no snapping · double-click a handle = designed size
   · sizes = --bx-* vars in the box's style attribute (AK_EDIT.setAttr), drawn by
     case.css from a 561px-wide frame up; phones keep the designed layout
   · copy / move / remove = site-edit lists (every frame's .fb is a list of its
     boxes, data-ak-own); a box that isn't a list item is hidden instead. The
     "n removed" chip on a frame and Case page → Frames bring them back. Undo works.
   window.AK_CASEBOX = { removed(frame), bringBack(o), sheet(frame), panel(box, repaint) }
   ========================================================================== */
(function () {
  "use strict";
  if (window.AK_CASEBOX) return;
  var E = window.AK_EDIT, CP = window.AK_CASEPAGE, K = CP && CP.kit, main = document.getElementById("cs");
  if (!E || !K || !main || !E.keys) return;
  var h = K.h, I = E.icons, KEYS = E.keys, MINW = 561, BIG = 900;
  var BX = ["--bx-w", "--bx-h", "--bx-ml", "--bx-mr", "--bx-cols", "--bx-ct"];
  var ATOM = ".stage,.caps,.cmp-w,.cmp", NOPE = ".hn,.dmn,svg,br,script,style,template";
  function sv(p) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + "</svg>"; }
  var IC = {
    up: sv('<path d="M14 9 9 4 4 9"/><path d="M20 20h-7a4 4 0 0 1-4-4V4"/>'),
    inn: sv('<path d="m10 15 5 5 5-5"/><path d="M4 4h7a4 4 0 0 1 4 4v12"/>'),
    copy: sv('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>'),
    l: sv('<path d="M4 4v16"/><rect x="8" y="7" width="12" height="4" rx="1"/><rect x="8" y="13" width="7" height="4" rx="1"/>'),
    c: sv('<path d="M12 3v18"/><rect x="5" y="7" width="14" height="4" rx="1"/><rect x="7.5" y="13" width="9" height="4" rx="1"/>'),
    r: sv('<path d="M20 4v16"/><rect x="4" y="7" width="12" height="4" rx="1"/><rect x="9" y="13" width="7" height="4" rx="1"/>'),
    size: sv('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 8v4l2.5 2.5"/>'),
    back: sv('<path d="M3 7v6h6"/><path d="M3.5 13a9 9 0 1 0 2.1-6.4L3 9"/>'),
    media: sv('<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5L5 21"/>'),
    edit: sv('<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>'),
    film: sv('<rect x="2" y="5" width="14" height="14" rx="2"/><path d="m22 8-6 4 6 4z"/>'),
    link: sv('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>')
  };

  /* ---------------------------------------------------------------- model */
  function on() { return E.on(); }
  function frameOf(el) {
    var f = el && el.closest ? el.closest("[data-frame]") : null;
    return f && f.parentElement === main && !f.classList.contains("fx") ? f : null;
  }
  function fbOf(el) { var f = frameOf(el); return f ? f.querySelector(":scope > .fb") : null; }
  function isBox(el) {
    if (!el || el.nodeType !== 1 || KEYS.skip(el) || el.matches(NOPE) || el.closest("[data-ak-noedit],[data-ak-transient],.aks-ui,svg")) return false;
    var d = getComputedStyle(el).display;
    if (d === "inline" || d === "contents" || d === "none") return false;
    var r = el.getBoundingClientRect();
    return r.width >= 14 && r.height >= 10;
  }
  /* boxes under the pointer, deepest first, up to the frame's own boxes; a carousel / slider counts as one box */
  function pathFor(t) {
    var fb = fbOf(t); if (!fb || t === fb || !fb.contains(t)) return [];
    var chain = [], n = t;
    while (n && n !== fb) { chain.push(n); n = n.parentElement; }
    for (var i = chain.length - 1; i >= 0; i--) if (chain[i].matches(ATOM)) { chain = chain.slice(i); break; }
    return chain.filter(isBox);
  }
  /* the list that holds el as an item — screens / captions / comparisons keep their own tabs */
  function listOf(el) {
    var p = el && el.parentElement;
    if (!p || !p.hasAttribute("data-ak-list")) return null;
    if (p.hasAttribute("data-ak-own") && !p.classList.contains("fb")) return null;
    return E.listItems(p).indexOf(el) >= 0 ? p : null;
  }
  function defaultOf(path) {
    for (var i = 0; i < path.length; i++) { var lb = listOf(path[i]); if (lb && !lb.classList.contains("fb")) return path[i]; }
    return path[path.length - 1];
  }
  function parentOf(el) { var fb = fbOf(el), n = el.parentElement; while (n && n !== fb) { if (isBox(n)) return n; n = n.parentElement; } return null; }
  function insideOf(el) {
    var i = path.indexOf(el);
    if (i > 0) return path[i - 1];
    if (i === 0 || el.matches(ATOM)) return null;
    return [].filter.call(el.children, isBox)[0] || null;
  }
  function gridOf(el) {
    var p = el.parentElement;
    if (!p || p.classList.contains("fb") || listOf(el) !== p) return null;
    return /grid/.test(getComputedStyle(p).display) ? p : null;
  }
  function locked(el) {
    if (el.classList.contains("ak-bxm-f")) return true;
    if (/^(IMG|VIDEO|IFRAME|PICTURE)$/.test(el.tagName) || el.matches(".stage,.cmp,.cmp-w,.cmps")) return true;
    return !!el.querySelector(":scope > img.cover, :scope > img.dash, :scope > .stage, :scope > .cmp-w, :scope > picture");
  }
  var NAMES = [
    [".h1", "Title"], [".h2,.sel", "Heading"], [".lead", "Intro text"], [".tag", "Tagline"], ["img.cover", "Cover"], [".chips", "Tags"], [".chip", "Tag"],
    [".ov", "Overview"], [".ov-t", "Intro"], [".props", "Properties"], [".pr", "Property"], [".tools", "Tools"], [".tool", "Tool"],
    [".ask", "Question"], [".note", "Note"], [".note-b", "Speech bubble"], [".av", "Avatar"],
    [".notes", "Decisions"], [".nt", "Decision"], [".pt", "Point"], [".pc", "Card"], [".ft", "Feature"], [".mt", "Metric"], [".ln", "Learning"],
    [".core", "Feature group"], [".flow-b", "Flow"], [".flow", "Steps"], [".st", "Step"],
    [".stage", "Screens"], [".caps", "Captions"], [".cmps", "Before / after"], [".cmp-w,.cmp", "Comparison"],
    [".tt", "Table"], [".tr", "Row"], [".kl", "Divider"], [".status", "Status"], [".rs", "Research"], [".qs", "Quotes"], [".op", "Opportunity"],
    [".pc-q,.note-q,blockquote", "Quote"], [".pc-hd", "Card header"], [".pt-n,.ln-pin", "Number"], [".mt-v,.pt-v", "Big number"], [".flow-l,.pc-l,.mt-k,.nt-n,.ft-n,.core-l,.sub", "Label"],
    [".pt-t,.ft-t,.nt-t,.cap-t", "Title"],
    [".g,.lrn", "Grid"]
  ];
  var TAGS = [["img", "Image"], ["h1,h2,h3,h4", "Heading"], ["p", "Text"], ["ul,ol", "List"], ["li", "List item"], ["figure", "Figure"]];
  function nameOf(el, lb) {
    if (el.matches(".blk")) {
      if (el.querySelector(":scope > .stage")) return "Screens";
      if (el.querySelector(":scope > img.cover")) return "Cover";
    }
    var i;
    for (i = 0; i < NAMES.length; i++) if (el.matches(NAMES[i][0])) return NAMES[i][1];
    lb = lb || listOf(el);
    var ln = lb && lb.getAttribute("data-ak-list");
    if (ln && ln !== "box") return ln.charAt(0).toUpperCase() + ln.slice(1);
    var own = el.getAttribute("data-ak-list");
    if (own && own !== "box") return own.charAt(0).toUpperCase() + own.slice(1).replace(/y$/, "ie") + "s";
    for (i = 0; i < TAGS.length; i++) if (el.matches(TAGS[i][0])) return TAGS[i][1];
    if (el.matches(".blk")) return "Block";
    return el.firstElementChild ? "Box" : "Text";
  }
  function snip(el) { var s = String(el.textContent || "").replace(/\s+/g, " ").trim(); return s.length > 56 ? s.slice(0, 55) + "\u2026" : s; }
  function fname(f) { var l = f && f.querySelector(":scope > .fl > span:nth-child(2)"); return l ? String(l.textContent).replace(/\s+/g, " ").trim().replace(/^\d+\s*/, "") : "Frame"; }

  /* ------------------------------------------------------------ the sizes */
  function parse(s) { var o = {}; String(s || "").split(";").forEach(function (d) { var i = d.indexOf(":"); if (i > 0) { var k = d.slice(0, i).trim(); if (k) o[k] = d.slice(i + 1).trim(); } }); return o; }
  function ser(o) { return Object.keys(o).map(function (k) { return k + ":" + o[k]; }).join(";"); }
  function same(a, b) { var ka = Object.keys(a); return ka.length === Object.keys(b).length && ka.every(function (k) { return b[k] === a[k]; }); }
  function vars(el) { return parse(el.getAttribute("style")); }
  function restore(el, s) { if (s == null) el.removeAttribute("style"); else el.setAttribute("style", s); }
  function live(el, ch) { for (var k in ch) { if (ch[k] == null) el.style.removeProperty(k); else el.style.setProperty(k, String(ch[k])); } }
  /* one draft change: the style attribute with these vars set / dropped; back to the file's own style = no draft */
  function write(el, ch) {
    var o = vars(el), before = ser(o);
    for (var k in ch) { if (ch[k] == null || ch[k] === "") delete o[k]; else o[k] = String(ch[k]); }
    if (ser(o) === before) return false;
    var orig = E.origAttr ? E.origAttr(el, "style") : undefined;
    if (orig !== undefined && same(parse(orig), o)) {
      if (E.dropAttr) E.dropAttr(el, ["style"]);
      restore(el, orig);
      if (!E.dropAttr) E.setAttr(el, { style: orig || "" });
      return true;
    }
    E.setAttr(el, { style: ser(o) });
    return true;
  }
  function sized(el) {
    var o = vars(el), g = gridOf(el), go = g ? vars(g) : {};
    return BX.some(function (k) { return k in o; }) || "--bx-cols" in go || "--bx-ct" in go;
  }
  var SNAPS = [[25, "\u00bc"], [33.333, "\u2153"], [50, "\u00bd"], [66.667, "\u2154"], [75, "\u00be"], [100, "Full width"]];
  function snapPct(p, free) {
    p = Math.max(6, Math.min(100, p));
    if (!free) for (var i = 0; i < SNAPS.length; i++) if (Math.abs(p - SNAPS[i][0]) < 1.4) return SNAPS[i][0];
    return Math.round(p);
  }
  function pctLabel(p) { for (var i = 0; i < SNAPS.length; i++) if (Math.abs(p - SNAPS[i][0]) < .01) return SNAPS[i][1]; return Math.round(p) + "%"; }
  function tabN(n) { return n <= 3 ? n : n === 4 ? 2 : 3; }
  function tracks(g) { var t = getComputedStyle(g).gridTemplateColumns; return t && t !== "none" ? t.split(/\s+/).filter(Boolean).length : 1; }
  function cw(el) { var cs = getComputedStyle(el); return el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0); }
  function big() { return main.clientWidth >= BIG; }
  function wide() { return main.clientWidth >= MINW; }
  function summary(el) {
    if (actM && el === act) { var mi = mItem(actM.owner, actM.id), mw = mi && +mi.w; return mw && mw < 100 ? pctLabel(mw) + (/%$/.test(pctLabel(mw)) ? " wide" : "") : ""; }
    var o = vars(el), g = gridOf(el), go = g ? vars(g) : o, t = [];
    var n = big() ? go["--bx-cols"] : go["--bx-ct"];
    if (n) t.push(n + " per row");
    if (o["--bx-w"]) t.push(pctLabel(parseFloat(o["--bx-w"])) + (/%$/.test(pctLabel(parseFloat(o["--bx-w"]))) ? " wide" : ""));
    if (o["--bx-h"]) t.push(parseFloat(o["--bx-h"]) + "px tall");
    return t.join(" \u00b7 ");
  }
  function alignOf(el) { var o = vars(el); return o["--bx-ml"] === "auto" ? (o["--bx-mr"] === "auto" ? "c" : "r") : "l"; }
  function narrowed(el) { var w = parseFloat(vars(el)["--bx-w"]); return isFinite(w) && w < 99.9; }

  /* ---------------------------------------------------------- the actions */
  function flash(n, scroll) {
    if (!n || !document.contains(n)) return;
    if (scroll) {
      var r = n.getBoundingClientRect();
      if (r.top < 70 || r.bottom > innerHeight - 90) window.scrollTo({ top: Math.max(0, r.top + scrollY - 120), behavior: "smooth" });
    }
    n.setAttribute("data-aks-flash", "");
    setTimeout(function () { n.removeAttribute("data-aks-flash"); }, 1400);
  }
  function changed() { try { document.dispatchEvent(new CustomEvent("ak-list-changed")); } catch (e) {} }
  function byLi(box, id) { return id == null || !document.contains(box) ? null : box.querySelector(':scope > [data-ak-li="' + id + '"]'); }
  function dup(el) {
    var lb = listOf(el); if (!lb) return;
    var n = E.listOp(lb, el, "add");
    K.rt();
    if (n) { pin = true; setActive(n); flash(n); }
  }
  function move(el, kind) {
    var lb = listOf(el); if (!lb) return;
    var id = el.getAttribute("data-ak-li");
    E.listOp(lb, el, kind); K.rt();
    var n = byLi(lb, id); if (n) { pin = true; setActive(n); } else hideUI();
  }
  function removeBox(el) {
    var lb = listOf(el);
    if (lb) {
      if (E.listItems(lb).length < 2) { E.toast("\u26A0 It\u2019s the last one here \u2014 select its container (\u2196) to remove both"); return; }
      E.listOp(lb, el, "remove");
    } else {
      E.hide(el, true); changed();
      E.toast("Removed \u2014 Undo, or the frame\u2019s \u201cremoved\u201d chip, brings it back");
    }
    hideUI(); K.rt();
  }
  function showAgain(el) { E.hide(el, false); changed(); K.rt(); paintBar(); place(); E.toast("Back on the page"); }
  function cycleAlign(el) {
    var a = alignOf(el), nx = a === "l" ? "c" : a === "c" ? "r" : "l";
    write(el, { "--bx-ml": nx === "l" ? null : "auto", "--bx-mr": nx === "c" ? "auto" : null });
    paintBar(); place();
  }
  /* which: "e" width · "s" height · "c" / "all" both */
  function resetSize(el, which) {
    if (!el) return;
    var g = gridOf(el), all = which === "c" || which === "all", o = {}, go = null;
    if (which === "e" || all) {
      o["--bx-w"] = o["--bx-ml"] = o["--bx-mr"] = null;
      if (g) { var gv = vars(g); if ("--bx-cols" in gv || "--bx-ct" in gv) go = { "--bx-cols": null, "--bx-ct": null }; }
    }
    if (which === "s" || all) o["--bx-h"] = null;
    if (all) o["--bx-cols"] = o["--bx-ct"] = null;
    var ev = vars(el), need = Object.keys(o).some(function (k) { return k in ev; });
    if (!need && !go) return;
    E.batch(function () { if (need) write(el, o); if (go) write(g, go); });
    K.rt(); paintBar(); place(); E.toast("Back to the designed size \u00b7 Undo brings yours back");
  }

  /* removed boxes of a frame: hidden boxes + file items missing from their list */
  function removed(f) {
    if (!f || f.classList.contains("fx")) return [];
    var fb = f.querySelector(":scope > .fb"); if (!fb) return [];
    var out = [];
    [].forEach.call(fb.querySelectorAll("[data-aks-hidden]"), function (el) {
      var up = el.parentElement && el.parentElement.closest("[data-aks-hidden]");
      if (up && fb.contains(up)) return;
      out.push({ kind: "hide", el: el, frame: f, name: nameOf(el), text: snip(el) });
    });
    var lists = (fb.hasAttribute("data-ak-list") ? [fb] : []).concat([].slice.call(fb.querySelectorAll("[data-ak-list]")));
    lists.forEach(function (lb) {
      if (lb !== fb && lb.hasAttribute("data-ak-own")) return;
      if (lb.closest("[data-aks-hidden]") || lb.closest('[data-fx-lib="1"]')) return;
      var P = E.listPristine(lb); if (!P || !P.length) return;
      var have = {};
      E.listItems(lb).forEach(function (c) { have[String(c.getAttribute("data-ak-li") || "").split(".")[0]] = 1; });
      P.forEach(function (p, i) { if (!have[i]) out.push({ kind: "list", lb: lb, i: i, frame: f, name: nameOf(p, lb), text: snip(p) }); });
    });
    return out;
  }
  function bringBack(o, noScroll) {
    var n = null;
    if (o.kind === "hide") { if (document.contains(o.el)) { E.hide(o.el, false); n = o.el; changed(); } }
    else if (document.contains(o.lb)) {
      var after = null;
      E.listItems(o.lb).forEach(function (c) { var b = parseInt(String(c.getAttribute("data-ak-li") || "").split(".")[0], 10); if (!isNaN(b) && b < o.i) after = c; });
      n = E.listRestore(o.lb, o.i, after);
    }
    K.rt();
    if (n) { E.toast("Brought back \u2014 it\u2019s where it was"); flash(n, !noScroll); }
    return n;
  }
  function sheet(f) {
    var list = removed(f);
    if (!list.length) { E.toast("Nothing removed from this frame"); return; }
    E.sheet(function (m, close) {
      m.appendChild(h("h3", {}, ["Removed from \u201c" + fname(f) + "\u201d"]));
      m.appendChild(h("div", { class: "sub" }, ["Bring a box back to where it was. Visitors don\u2019t see removed boxes."]));
      var g = h("div", { class: "aks-pick" });
      list.forEach(function (o) {
        g.appendChild(h("button", { class: "aks-b", type: "button", onclick: function () { close(); bringBack(o); } }, [o.name, h("small", {}, [o.text || "empty"])]));
      });
      m.appendChild(g);
      m.appendChild(h("div", { class: "aks-acts" }, [h("button", { class: "aks-b", type: "button", onclick: close }, ["Close"])]));
    });
  }
  /* Case page → Frames: every removed box on the page */
  function panel(box, repaint) {
    var all = [];
    K.frames().forEach(function (f) { all = all.concat(removed(f)); });
    if (!all.length) return;
    box.appendChild(h("div", { class: "aks-sec", style: "margin-top:18px" }, ["Removed boxes \u00b7 bring one back"]));
    var g = h("div", { class: "aks-pick" });
    all.forEach(function (o) {
      g.appendChild(h("button", { class: "aks-b", type: "button", title: "Bring it back where it was", onclick: function () { bringBack(o, true); if (repaint) repaint(); } },
        [o.name + " \u00b7 " + fname(o.frame), h("small", {}, [o.text || "empty"])]));
    });
    box.appendChild(g);
  }

  /* ------------------------------------------------- media inside any box
     The box carries data-bxm (JSON list) + one data-bxm-<id> per file / link (+ "-p" = video cover), all through
     AK_EDIT.setAttr, so uploads publish as files and Undo works. case-page.js draws them. */
  var actM = null;
  function mGet(b) { try { var a = JSON.parse(b.getAttribute("data-bxm") || "[]"); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function mItem(b, id) { return mGet(b).filter(function (m) { return m && m.id === id; })[0] || null; }
  function aN(id, p) { return "data-bxm-" + id + (p ? "-p" : ""); }
  function newId(b) { var id; do { id = "m" + Math.random().toString(36).slice(2, 7); } while (b.hasAttribute(aN(id))); return id; }
  function mName(m) { return m.t === "video" ? "Video" : m.t === "embed" ? "Embed" : m.an ? "GIF" : "Image"; }
  function canMedia(el) { return !el.matches(ATOM + ",.cmps,img,video,iframe,picture,svg,.ak-bxm-f") && !el.closest(".ak-bxm"); }
  function isOut(b) {
    if (/^(P|H[1-6]|BLOCKQUOTE|FIGCAPTION|SPAN|A|LABEL|LI|B|I|EM|STRONG|S|SMALL|BUTTON)$/.test(b.tagName) || !b.firstElementChild || b.hasAttribute("data-ak-list")) return true;
    var cs = getComputedStyle(b);
    if (/flex/.test(cs.display) && !/column/.test(cs.flexDirection)) return true;
    return /grid/.test(cs.display) && cs.gridTemplateColumns.split(/\s+/).filter(Boolean).length > 1;
  }
  function ownerOf(f) { return f && f.parentElement ? f.parentElement.__owner || null : null; }
  function figOf(b, id) {
    var s = b && b.__bxm; if (!s) return null;
    for (var i = 0; i < s.nodes.length; i++) { var f = s.nodes[i].querySelector('.ak-bxm-f[data-id="' + id + '"]'); if (f && f.isConnected) return f; }
    return null;
  }
  /* a removed attribute that the published file already has is set empty (dropAttr only clears drafts) */
  function unset(b, names) {
    var drop = [], set = {};
    names.forEach(function (a) {
      if (!b.hasAttribute(a)) return;
      var o = E.origAttr ? E.origAttr(b, a) : undefined;
      if (o != null) set[a] = a === "data-bxm" ? "[]" : ""; else drop.push(a);
    });
    if (drop.length && E.dropAttr) E.dropAttr(b, drop);
    if (Object.keys(set).length) E.setAttr(b, set);
  }
  function mPut(b, list, set, drop) {
    E.batch(function () {
      var o = {}; for (var k in (set || {})) o[k] = set[k];
      if (list.length) o["data-bxm"] = JSON.stringify(list);
      if (Object.keys(o).length) E.setAttr(b, o);
      var d = (drop || []).slice(); if (!list.length) d.push("data-bxm");
      if (d.length) unset(b, d);
    });
    K.rt();
  }
  function mUpd(b, id, ch, set) {
    var L = mGet(b), it = L.filter(function (m) { return m.id === id; })[0]; if (!it) return;
    for (var k in ch) { if (ch[k] == null || ch[k] === "") delete it[k]; else it[k] = ch[k]; }
    if (set) it.u = Date.now() % 1e7;            // a new file: the list changes too, so Undo redraws it
    mPut(b, L, set);
  }
  function reselect(b, id) { setTimeout(function () { var f = figOf(b, id); if (f && on()) { pin = false; setActive(f); } }, 90); }
  function seq(fs, fn) {
    var out = [];
    return fs.reduce(function (p, f) { return p.then(function () { return fn(f).then(function (r) { if (r) out.push(r); }, function () {}); }); }, Promise.resolve()).then(function () { return out; });
  }
  function addItems(b, at, items) {
    if (!items.length) return;
    var L = mGet(b), set = {}, w = items.length === 1 ? null : items.length === 2 ? 50 : items.length === 3 ? 33.333 : 25;
    items.forEach(function (x) {
      var m = { id: newId(b), t: x.t, at: at === "a" ? "a" : undefined };
      if (w && x.t !== "embed") m.w = w;
      if (x.an) m.an = 1; if (x.play) m.play = x.play; if (x.ar) m.ar = x.ar;
      set[aN(m.id)] = x.src; L.push(m); x.id = m.id;
    });
    mPut(b, L, set);
    E.toast(items.length > 1 ? items.length + " added — drag an edge to resize, Edit for captions" : mName(items[0]) + " added — drag its edge to resize");
    reselect(b, items[items.length - 1].id);
  }
  /* a pasted link → {t, src, ar} (YouTube / Vimeo / Loom / Figma become embeds, files play or show as they are) */
  function fromLink(u) {
    u = String(u || "").trim(); if (!u) return null;
    if (/^www\./i.test(u)) u = "https://" + u;
    if (!/^https?:\/\//i.test(u)) return null;
    var m;
    if ((m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{6,})/i.exec(u))) return { t: "embed", src: "https://www.youtube-nocookie.com/embed/" + m[1], ar: /shorts\//i.test(u) ? "9/16" : null };
    if ((m = /vimeo\.com\/(?:video\/)?(\d+)/i.exec(u))) return { t: "embed", src: "https://player.vimeo.com/video/" + m[1] };
    if ((m = /loom\.com\/(?:share|embed)\/([\w-]+)/i.exec(u))) return { t: "embed", src: "https://www.loom.com/embed/" + m[1] };
    if (/figma\.com\/(file|design|proto|board|deck)\//i.test(u)) return { t: "embed", src: "https://www.figma.com/embed?embed_host=share&url=" + encodeURIComponent(u), ar: "16/10" };
    if (/\.(mp4|webm)(\?|#|$)/i.test(u)) return { t: "video", src: u, play: "ctrl" };
    if (/\.(png|jpe?g|gif|webp|avif|svg)(\?|#|$)/i.test(u)) return { t: "img", src: u, an: /\.gif(\?|#|$)/i.test(u) ? 1 : 0 };
    if (!/^https:/i.test(u)) return { bad: "Embeds need a secure link (https://)" };
    return { t: "embed", src: u };
  }
  function pickImgs(multi) {
    return K.pickFiles("image/*", multi).then(function (fs) {
      return seq([].slice.call(fs || []), function (f) {
        return K.askImg(f).then(function (r) { return r && r.url ? { t: "img", src: r.url, an: r.anim || /gif/i.test(r.fmt || f.type || "") ? 1 : 0 } : null; });
      });
    });
  }
  function bigOK(f) {
    return f.size > 25e6 ? E.confirm({ title: "This video is " + Math.round(f.size / 1e6) + " MB", sub: "Big files load slowly on phones. A clip under 20 MB (H.264 MP4) plays faster. Use it anyway?", ok: "Use it" }) : Promise.resolve(true);
  }
  function pickVideo() {
    return K.pickFiles("video/mp4,video/webm").then(function (fs) {
      var f = fs && fs[0]; if (!f) return null;
      var go = bigOK(f);
      return go.then(function (ok) { if (!ok) return null; E.toast("Reading the video\u2026"); return E.readDataURL(f).then(function (u) { return { t: "video", src: u, play: "ctrl" }; }); });
    });
  }
  function seg(opts, cur, fn) {
    var g = h("div", { class: "aks-bxseg", role: "group" });
    opts.forEach(function (o) {
      var b = h("button", { type: "button", class: String(o[0]) === String(cur) ? "on" : "", "aria-pressed": String(o[0]) === String(cur) ? "true" : "false" }, [o[1]]);
      b.addEventListener("click", function (e) {
        e.preventDefault();
        [].forEach.call(g.children, function (c) { c.classList.remove("on"); c.setAttribute("aria-pressed", "false"); });
        b.classList.add("on"); b.setAttribute("aria-pressed", "true"); fn(o[0]);
      });
      g.appendChild(b);
    });
    return g;
  }
  function row(label, ctl) { return h("div", { class: "aks-bxr" }, [h("span", { class: "bxr-l" }, [label]), h("div", { class: "bxr-c" }, [ctl])]); }
  function addSheet(b) {
    css();
    var at = "b", out = isOut(b);
    E.sheet(function (m, close) {
      m.appendChild(h("h3", {}, ["Add to \u201c" + nameOf(b) + "\u201d"]));
      m.appendChild(h("div", { class: "sub" }, [out ? "It sits right next to this box. Resize it, caption it or move it like any box." : "It goes inside this box. Resize it, caption it or move it like any box."]));
      m.appendChild(row("Place it", seg([["b", out ? "Below it" : "Below its content"], ["a", out ? "Above it" : "Above its content"]], at, function (v) { at = v; })));
      var g = h("div", { class: "aks-pick aks-bxpk" });
      function opt(icon, t, s, fn) {
        var x = h("button", { class: "aks-b", type: "button" }, [h("span", { class: "bxp-i", html: icon }), h("span", { class: "bxp-t" }, [t, h("small", {}, [s])])]);
        x.addEventListener("click", function () { close(); fn(); }); g.appendChild(x);
      }
      opt(IC.media, "Image or GIF", "JPG, PNG, WebP or GIF \u2014 pick several to put them side by side", function () { pickImgs(true).then(function (its) { addItems(b, at, its); }); });
      opt(IC.film, "Video", "An MP4 or WebM clip from this device", function () { pickVideo().then(function (x) { if (x) addItems(b, at, [x]); }); });
      m.appendChild(g);
      var inp = h("input", { type: "url", class: "aks-bxin", placeholder: "Paste a YouTube, Vimeo, Loom or Figma link", "aria-label": "Link to embed" });
      var err = h("div", { class: "aks-bxer", role: "alert" });
      var go = h("button", { class: "aks-b pri", type: "button" }, ["Add"]);
      function submit() {
        var x = fromLink(inp.value);
        if (!x) { err.textContent = "That doesn\u2019t look like a link (https://\u2026)"; return; }
        if (x.bad) { err.textContent = x.bad; return; }
        close(); addItems(b, at, [x]);
      }
      go.addEventListener("click", submit);
      inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); submit(); } });
      m.appendChild(h("div", { class: "aks-bxsec" }, [h("span", { html: IC.link }), "Or a link \u2014 a prototype, a video, a picture on the web"]));
      m.appendChild(h("div", { class: "aks-bxln" }, [inp, go]));
      m.appendChild(err);
      m.appendChild(h("div", { class: "aks-acts" }, [h("button", { class: "aks-b", type: "button", onclick: close }, ["Cancel"])]));
    });
  }
  function editSheet(b, id) {
    css();
    var it = mItem(b, id); if (!it) return;
    E.sheet(function (m, close) {
      function cur() { return mItem(b, id) || it; }
      function up(ch, set) { mUpd(b, id, ch, set); }
      m.appendChild(h("h3", {}, [mName(it) + " in \u201c" + nameOf(b) + "\u201d"]));
      m.appendChild(h("div", { class: "sub" }, ["Changes show at once. On phones it is always full width."]));
      var src = b.getAttribute(aN(id)) || "";
      if (it.t === "embed") {
        var inp = h("input", { type: "url", class: "aks-bxin", "aria-label": "Link" }); inp.value = src;
        var er = h("div", { class: "aks-bxer", role: "alert" });
        inp.addEventListener("change", function () {
          var x = fromLink(inp.value);
          if (!x || x.bad || x.t !== "embed") { er.textContent = x && x.bad ? x.bad : "Use a YouTube, Vimeo, Loom, Figma or https:// page link"; return; }
          er.textContent = ""; var s = {}; s[aN(id)] = x.src; up({}, s);
        });
        m.appendChild(row("Link", h("div", {}, [inp, er])));
      } else {
        var th = h("div", { class: "aks-bxth" });
        if (it.t === "video") { var pv = b.getAttribute(aN(id, 1)); if (pv) th.appendChild(h("img", { src: pv, alt: "" })); else th.appendChild(h("span", { html: IC.film })); }
        else th.appendChild(h("img", { src: src, alt: "" }));
        var rep = h("button", { class: "aks-b", type: "button" }, [it.t === "video" ? "Replace the video" : "Replace the picture"]);
        rep.addEventListener("click", function () {
          close();
          (it.t === "video" ? pickVideo().then(function (x) { return x ? [x] : []; }) : pickImgs(false)).then(function (xs) {
            var x = xs && xs[0]; if (!x) return;
            var s = {}; s[aN(id)] = x.src; up(it.t === "video" ? {} : { an: x.an ? 1 : null }, s); reselect(b, id);
          });
        });
        var kids = [th, rep];
        if (it.t === "video") {
          var cv = h("button", { class: "aks-b", type: "button" }, [b.getAttribute(aN(id, 1)) ? "Change the cover" : "Add a cover picture"]);
          cv.addEventListener("click", function () {
            close();
            pickImgs(false).then(function (xs) { var x = xs && xs[0]; if (!x) return; var s = {}; s[aN(id, 1)] = x.src; up({}, s); reselect(b, id); });
          });
          kids.push(cv);
        }
        m.appendChild(h("div", { class: "aks-bxfile" }, kids));
      }
      var cap = h("input", { type: "text", class: "aks-bxin", placeholder: "Optional \u2014 shows under it", "aria-label": "Caption" }); cap.value = it.cap || "";
      cap.addEventListener("change", function () { up({ cap: cap.value.trim() || null }); });
      m.appendChild(row("Caption", cap));
      if (it.t === "img" || it.t === "embed") {
        var alt = h("input", { type: "text", class: "aks-bxin", placeholder: it.t === "img" ? "What it shows, for screen readers" : "What it is, e.g. Prototype", "aria-label": "Description" }); alt.value = it.alt || "";
        alt.addEventListener("change", function () { up({ alt: alt.value.trim() || null }); });
        m.appendChild(row(it.t === "img" ? "Alt text" : "Title", alt));
      }
      var W = +it.w || 100;
      m.appendChild(row("Width", seg([[100, "Full"], [75, "\u00be"], [66.667, "\u2154"], [50, "\u00bd"], [33.333, "\u2153"], [25, "\u00bc"]], SNAPS.some(function (s) { return Math.abs(s[0] - W) < .01; }) ? W : "", function (v) { up({ w: +v >= 100 ? null : +v }); })));
      m.appendChild(row("Align", seg([["", "Left"], ["c", "Centre"], ["r", "Right"]], it.al || "", function (v) { up({ al: v || null }); })));
      m.appendChild(row("Place", seg([["b", "Below"], ["a", "Above"]], it.at === "a" ? "a" : "b", function (v) { up({ at: v === "a" ? "a" : null }); })));
      m.appendChild(row("Corners", seg([[0, "Square"], ["", "Soft"], [16, "Round"], [28, "Rounder"]], it.r == null ? "" : it.r, function (v) { up({ r: v === "" ? null : +v }); })));
      if (it.t === "video") m.appendChild(row("Plays", seg([["ctrl", "With controls"], ["loop", "On its own \u00b7 loops, muted"]], it.play === "loop" ? "loop" : "ctrl", function (v) { up({ play: v }); })));
      if (it.t === "embed") m.appendChild(row("Shape", seg([["", "16:9"], ["16/10", "16:10"], ["4/3", "4:3"], ["1/1", "1:1"], ["9/16", "Phone"]], it.ar || "", function (v) { up({ ar: v || null }); })));
      var rm = h("button", { class: "aks-b dgr", type: "button" }, ["Remove"]);
      rm.addEventListener("click", function () { close(); mRemove(b, id); });
      m.appendChild(h("div", { class: "aks-acts" }, [rm, h("button", { class: "aks-b pri", type: "button", onclick: function () { close(); reselect(b, id); } }, ["Done"])]));
      void cur;
    });
  }
  /* ---------------------------------------- a video baked into the page (video.fx-vid in a frame, e.g. Astrahub "08 In motion")
     Replace (file or link: length, size, shape and a cover frame are read from the new clip) · cover · how it plays ·
     chapter marks (data-fx-ch = the time bar's ticks) · description. Each change = one AK_EDIT.setAttr on the <video> (one undo step);
     case-page.js re-reads the bar when data-fx-ch / data-fx-play change. */
  function pageVid(el) {
    var vs = (el.tagName === "VIDEO" ? [el] : [].slice.call(el.querySelectorAll("video.fx-vid"))).filter(function (v) {
      return v.classList.contains("fx-vid") && !v.closest(".ak-bxm,[data-fx-lib],[data-ak-transient]");
    });
    if (vs.length !== 1) return null;
    for (var n = vs[0], d = 0; n && n !== el; n = n.parentElement) d++;
    return d <= 3 ? vs[0] : null;
  }
  function tFmt(s) {
    var c = Math.round((+s || 0) * 100), m = Math.floor(c / 6000), r = c - m * 6000, w = Math.floor(r / 100), f = r % 100;
    return m + ":" + (w < 10 ? "0" : "") + w + (f ? "." + (f < 10 ? "0" + f : String(f).replace(/0$/, "")) : "");
  }
  function chText(v) {
    return (v.getAttribute("data-fx-ch") || "").split("|").map(function (s) { var m = /^\s*([\d.]+)\s+(.+?)\s*$/.exec(s); return m ? tFmt(+m[1]) + "  " + m[2] : ""; }).filter(Boolean).join("\n");
  }
  function chParse(txt) {
    var bad = [], out = String(txt || "").split(/\n/).map(function (ln) {
      ln = ln.trim(); if (!ln) return null;
      var m = /^(?:(\d+):)?(\d+(?:\.\d+)?)\s+(.+)$/.exec(ln); if (!m) { bad.push(ln); return null; }
      return { t: (+m[1] || 0) * 60 + +m[2], n: m[3].replace(/\|/g, "/").trim() };
    }).filter(Boolean).sort(function (a, b) { return a.t - b.t; });
    return { bad: bad, s: out.map(function (c) { return Math.round(c.t * 100) / 100 + " " + c.n; }).join("|") };
  }
  function vInfo(v) {
    var d = parseFloat(v.getAttribute("data-fx-len")) || (isFinite(v.duration) ? v.duration : 0), w = +v.getAttribute("width") || v.videoWidth, hh = +v.getAttribute("height") || v.videoHeight;
    return [d ? tFmt(Math.round(d)) : "", w && hh ? w + " \u00d7 " + hh : ""].filter(Boolean).join(" \u00b7 ");
  }
  /* length, size and a cover frame (WebP) of a clip; links from other sites play but can't give a cover (no CORS) */
  function grab(url) {
    return new Promise(function (res) {
      var v = document.createElement("video"), done = false, d = 0, tm = setTimeout(function () { fin({ d: d, w: v.videoWidth, h: v.videoHeight }); }, 15000);
      function fin(o) { if (done) return; done = true; clearTimeout(tm); v.removeAttribute("src"); try { v.load(); } catch (e) {} res(o); }
      v.muted = true; v.playsInline = true; v.preload = "auto";
      v.onloadedmetadata = function () { d = isFinite(v.duration) ? v.duration : 0; try { v.currentTime = Math.min(1, (d || 1) * .1); } catch (e) { fin({ d: d, w: v.videoWidth, h: v.videoHeight }); } };
      v.onseeked = function () {
        var o = { d: d, w: v.videoWidth, h: v.videoHeight };
        try {
          var W = Math.min(1920, v.videoWidth), H = Math.round(W * v.videoHeight / v.videoWidth), c = document.createElement("canvas");
          c.width = W; c.height = H; c.getContext("2d").drawImage(v, 0, 0, W, H);
          o.poster = c.toDataURL("image/webp", .86); if (!/^data:image\/webp/.test(o.poster)) o.poster = c.toDataURL("image/jpeg", .86);
        } catch (e) { o.poster = ""; }
        fin(o);
      };
      v.onerror = function () { fin({ bad: 1 }); };
      v.src = url;
    });
  }
  function pickClip() {
    return K.pickFiles("video/mp4,video/webm").then(function (fs) {
      var f = fs && fs[0]; if (!f) return null;
      return bigOK(f).then(function (ok) { if (!ok) return null; E.toast("Reading the video\u2026"); return E.readDataURL(f).then(function (u) { return { src: u, file: f }; }); });
    });
  }
  function vReplace(v, x) {
    var url = x.file ? URL.createObjectURL(x.file) : x.src;
    if (!x.file) E.toast("Checking the link\u2026");
    return grab(url).then(function (g) {
      if (x.file) URL.revokeObjectURL(url);
      if (g.bad) { E.toast("\u26A0 That video won\u2019t play in a browser \u2014 use an MP4 (H.264) or WebM" + (x.file ? "" : " link")); return; }
      var a = { src: x.src, poster: g.poster || "" }, o = vars(v), was = ser(o), old = parseFloat(v.getAttribute("data-fx-len")) || 0, cut = false;
      if (g.w && g.h) {
        a.width = String(g.w); a.height = String(g.h);
        if (Math.abs(g.w / g.h - 16 / 9) < .01) delete o["--fx-ar"]; else o["--fx-ar"] = g.w + "/" + g.h;   // shows whole, at its own shape
        if (ser(o) !== was) a.style = ser(o);
      }
      if (g.d) {
        a["data-fx-len"] = String(Math.round(g.d * 10) / 10);
        if (v.getAttribute("data-fx-ch") && Math.abs(g.d - old) > 1) { a["data-fx-ch"] = ""; cut = true; }
      }
      E.setAttr(v, a);
      E.toast(cut ? "Video replaced \u2014 the chapter marks were for the old clip, so they\u2019re cleared" : "Video replaced" + (g.poster ? " \u00b7 cover taken from the clip" : ""));
      if (cut || !g.poster) setTimeout(function () { vidSheet(v); }, 400);
    });
  }
  function vidSheet(v) {
    css();
    E.sheet(function (m, close) {
      var src = v.getAttribute("src") || "", ps = v.getAttribute("poster") || "", hasBar = v.getAttribute("data-fx-bar") === "1";
      m.appendChild(h("h3", {}, ["Video"]));
      m.appendChild(h("div", { class: "sub" }, [/^data:/.test(src) ? "Your new clip \u2014 Publish writes it as its own file." : src ? "Plays " + src.split("?")[0].replace(/^https?:\/\//, "").split("/").pop() : "No video yet."]));
      var th = h("div", { class: "aks-bxth" }); th.appendChild(ps ? h("img", { src: ps, alt: "" }) : h("span", { html: IC.film }));
      var rep = h("button", { class: "aks-b pri", type: "button" }, ["Replace the video"]);
      rep.addEventListener("click", function () { close(); pickClip().then(function (x) { if (x) vReplace(v, x); }); });
      var cv = h("button", { class: "aks-b", type: "button" }, [ps ? "Change the cover" : "Add a cover picture"]);
      cv.addEventListener("click", function () {
        close();
        pickImgs(false).then(function (xs) { var x = xs && xs[0]; if (!x) return; E.setAttr(v, { poster: x.src }); E.toast("Cover changed"); });
      });
      m.appendChild(h("div", { class: "aks-bxfile" }, [th, rep, cv]));
      var inf = vInfo(v); if (inf) m.appendChild(h("div", { class: "aks-bxnote" }, [inf + " \u00b7 MP4 (H.264) or WebM, best under 20 MB"]));
      var inp = h("input", { type: "url", class: "aks-bxin", placeholder: "https://\u2026/clip.mp4", "aria-label": "Video link" }); if (/^https?:/i.test(src)) inp.value = src;
      var er = h("div", { class: "aks-bxer", role: "alert" }), use = h("button", { class: "aks-b", type: "button" }, ["Use"]);
      function link() {
        var u = inp.value.trim(); if (!u) { er.textContent = "Paste a link to an .mp4 or .webm file"; return; }
        if (!/^https?:\/\//i.test(u)) u = "https://" + u;
        if (/youtu\.?be|vimeo|loom|figma/i.test(u)) { er.textContent = "YouTube, Vimeo, Loom and Figma links go in as an embed \u2014 + Media on any box"; return; }
        if (u === src) { close(); return; }
        er.textContent = ""; close(); vReplace(v, { src: u });
      }
      use.addEventListener("click", link);
      inp.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); link(); } });
      m.appendChild(h("div", { class: "aks-bxsec" }, [h("span", { html: IC.link }), "Or a link to a video file"]));
      m.appendChild(h("div", { class: "aks-bxln" }, [inp, use]));
      m.appendChild(er);
      m.appendChild(row("Plays", seg([["1", "On its own \u00b7 loops, muted"], ["0", hasBar ? "When they press play" : "With controls"]], v.getAttribute("data-fx-play") === "1" ? "1" : "0", function (p) { E.setAttr(v, { "data-fx-play": p }); })));
      if (hasBar) {
        var ta = h("textarea", { class: "aks-bxin", rows: "6", spellcheck: "false", placeholder: "0:00  Intro\n0:06  For Clients", "aria-label": "Chapter marks" }); ta.value = chText(v);
        var ce = h("div", { class: "aks-bxer", role: "alert" });
        ta.addEventListener("change", function () {
          var r = chParse(ta.value);
          ce.textContent = r.bad.length ? "Skipped \u201c" + r.bad[0] + "\u201d \u2014 write a time, then the name (0:06 For Clients)" : "";
          if (r.s !== (v.getAttribute("data-fx-ch") || "")) E.setAttr(v, { "data-fx-ch": r.s });
        });
        m.appendChild(row("Chapters", h("div", {}, [ta, ce, h("div", { class: "aks-bxnote" }, ["One per line: a time, then its name. They mark the time bar and show when you hover it."])])));
      }
      var al = h("input", { type: "text", class: "aks-bxin", placeholder: "What it shows, for screen readers", "aria-label": "Description" }); al.value = v.getAttribute("aria-label") || "";
      al.addEventListener("change", function () { var s = al.value.trim(); if (s !== (v.getAttribute("aria-label") || "")) E.setAttr(v, { "aria-label": s }); });
      m.appendChild(row("Description", al));
      m.appendChild(h("div", { class: "aks-acts" }, [h("button", { class: "aks-b pri", type: "button", onclick: close }, ["Done"])]));
    });
  }
  function mRemove(b, id) {
    var L = mGet(b).filter(function (m) { return m.id !== id; });
    mPut(b, L, null, [aN(id), aN(id, 1)]);
    hideUI(); E.toast("Removed \u00b7 Undo brings it back");
  }
  function mDup(b, id) {
    var L = mGet(b), i = -1; L.forEach(function (m, j) { if (m.id === id) i = j; }); if (i < 0) return;
    var c = JSON.parse(JSON.stringify(L[i])), set = {}; c.id = newId(b);
    set[aN(c.id)] = b.getAttribute(aN(id)) || ""; if (b.hasAttribute(aN(id, 1)) && b.getAttribute(aN(id, 1))) set[aN(c.id, 1)] = b.getAttribute(aN(id, 1));
    L.splice(i + 1, 0, c); mPut(b, L, set); reselect(b, c.id);
  }
  function mMove(b, id, d) {
    var L = mGet(b), i = -1; L.forEach(function (m, j) { if (m.id === id) i = j; }); if (i < 0) return;
    var at = L[i].at === "a", j = i + d;
    while (j >= 0 && j < L.length && (L[j].at === "a") !== at) j += d;
    if (j < 0 || j >= L.length) return;
    var x = L.splice(i, 1)[0]; L.splice(j, 0, x); mPut(b, L); reselect(b, id);
  }
  function mNeighbours(b, id) {
    var L = mGet(b), me = mItem(b, id), g = L.filter(function (m) { return (m.at === "a") === (me && me.at === "a"); }), i = g.indexOf(me);
    return { first: i <= 0, last: i >= g.length - 1 };
  }
  function paintMedia() {
    var b = actM.owner, id = actM.id, it = mItem(b, id); if (!it) { hideUI(); return; }
    var nb = mNeighbours(b, id), w = +it.w || 100;
    bar.appendChild(h("span", { class: "bxt-nm" }, [mName(it)]));
    bar.appendChild(tbtn(IC.up, "Select the box it\u2019s in \u2014 " + nameOf(b), function () { pin = true; setActive(b); }));
    bar.appendChild(sep());
    bar.appendChild(tbtn(IC.edit, "Caption, width, corners, replace" + (it.t === "video" ? ", how it plays" : ""), function () { editSheet(b, id); }, false, "", "Edit"));
    bar.appendChild(tbtn(I.left, "Move earlier", function () { mMove(b, id, -1); }, nb.first));
    bar.appendChild(tbtn(I.right, "Move later", function () { mMove(b, id, 1); }, nb.last));
    bar.appendChild(tbtn(IC.copy, "Duplicate", function () { mDup(b, id); }));
    if (w < 100) {
      var a = it.al === "c" ? "c" : it.al === "r" ? "r" : "l", nx = { l: "c", c: "r", r: "l" }[a];
      bar.appendChild(tbtn(IC[a], "Place it " + { l: "left", c: "centre", r: "right" }[nx], function () { mUpd(b, id, { al: nx === "l" ? null : nx }); reselect(b, id); }));
    }
    bar.appendChild(sep());
    bar.appendChild(tbtn(I.trash, "Remove", function () { mRemove(b, id); }, false, "dgr"));
  }
  function mediaDrag(e, mode) {
    var fig = act, b = actM.owner, id = actM.id, tgt = e.currentTarget, px = e.clientX, py = e.clientY;
    var W = Math.max(1, fig.parentElement.clientWidth), r0 = fig.getBoundingClientRect(), w0 = r0.width, h0 = Math.max(1, r0.height), s0 = fig.getAttribute("style"), p = null;
    try { tgt.setPointerCapture(e.pointerId); } catch (x) {}
    drag = { el: fig }; sel.classList.add("dr"); clearTimeout(hideT);
    function mv(ev) {
      var dx = ev.clientX - px, dy = ev.clientY - py;
      if (p == null && Math.abs(dx) + Math.abs(dy) < 3) return;
      var nw = mode === "c" && Math.abs(dy) > Math.abs(dx) ? (h0 + dy) * w0 / h0 : w0 + dx;
      p = snapPct(Math.max(48, nw) / W * 100, ev.altKey);
      fig.style.setProperty("--w", String(p));
      sz.textContent = pctLabel(p) + (/%$/.test(pctLabel(p)) ? " wide" : "");
      placeSoon();
    }
    function upH() {
      tgt.removeEventListener("pointermove", mv); tgt.removeEventListener("pointerup", upH); tgt.removeEventListener("pointercancel", upH);
      drag = null; sel.classList.remove("dr");
      if (p == null) { place(); return; }
      restore(fig, s0);
      mUpd(b, id, { w: p >= 100 ? null : Math.round(p * 1000) / 1000 }); reselect(b, id);
    }
    tgt.addEventListener("pointermove", mv); tgt.addEventListener("pointerup", upH); tgt.addEventListener("pointercancel", upH);
  }
  function css() {
    if (document.getElementById("aks-bx-css")) return;
    document.head.appendChild(h("style", { id: "aks-bx-css", html: [
      ".aks-bxsel{position:fixed;z-index:2147482986;display:none;pointer-events:none;box-sizing:border-box;border:1.5px solid var(--k-blue,#0C8CE9);border-radius:3px}",
      ".aks-bxsel.hid{border-style:dashed;border-color:#ef4444}",
      ".aks-bxsel .bx-h{position:absolute;box-sizing:border-box;pointer-events:auto;touch-action:none;background:#fff;border:1.5px solid var(--k-blue,#0C8CE9);box-shadow:0 1px 3px rgba(0,0,0,.25);transition:background .12s}",
      ".aks-bxsel .bx-h::after{content:'';position:absolute;inset:-9px}",
      ".aks-bxsel .bx-h:hover,.aks-bxsel.dr .bx-h{background:var(--k-blue,#0C8CE9)}",
      ".aks-bxsel .bx-e{right:-5px;top:50%;width:8px;height:26px;margin-top:-13px;border-radius:5px;cursor:ew-resize}",
      ".aks-bxsel .bx-s{bottom:-5px;left:50%;width:26px;height:8px;margin-left:-13px;border-radius:5px;cursor:ns-resize}",
      ".aks-bxsel .bx-c{right:-6px;bottom:-6px;width:11px;height:11px;border-radius:2px;cursor:nwse-resize}",
      ".aks-bxsel.lk .bx-s,.aks-bxsel.nar .bx-h,.aks-bxsel.hid .bx-h{display:none}",
      ".aks-bxsel .bx-sz{position:absolute;left:-1.5px;top:calc(100% + 7px);padding:3px 6px;border-radius:4px;background:var(--k-blue2,#0B76D1);color:#fff;font:500 10.5px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;white-space:nowrap}",
      ".aks-bxsel .bx-sz:empty{display:none}",
      "@media(pointer:coarse){.aks-bxsel .bx-e{width:12px;height:38px;margin-top:-19px;right:-7px}.aks-bxsel .bx-s{width:38px;height:12px;margin-left:-19px;bottom:-7px}.aks-bxsel .bx-c{width:16px;height:16px;right:-8px;bottom:-8px}}",
      ".aks-bxbar{position:fixed;z-index:2147482988;display:none;align-items:center;gap:1px;padding:3px;border-radius:10px;background:var(--surface,#1D1C1A);border:1px solid var(--line,#373634);box-shadow:0 10px 28px rgba(0,0,0,.32);font:600 12px/1 'Inter',system-ui,sans-serif;color:var(--muted,#C9C8C6)}",
      ".aks-bxbar .bxt-nm{display:inline-flex;align-items:center;padding:0 8px 0 7px;color:var(--text,#fff);white-space:nowrap;max-width:150px;overflow:hidden;text-overflow:ellipsis}",
      ".aks-bxbar button{display:inline-flex;align-items:center;justify-content:center;gap:5px;height:30px;min-width:30px;padding:0 7px;border:0;border-radius:7px;background:transparent;color:inherit;font:inherit;cursor:pointer}",
      ".aks-bxbar button:hover,.aks-bxbar button:focus-visible{background:color-mix(in srgb,var(--text,#fff) 9%,transparent);color:var(--text,#fff);outline:none}",
      ".aks-bxbar button.dgr:hover{color:#f87171}.aks-bxbar button.pri{background:var(--accent,#E5783A);color:#fff;padding:0 10px}",
      ".aks-bxbar button[disabled]{opacity:.3;pointer-events:none}.aks-bxbar svg{width:15px;height:15px;flex:none}",
      ".aks-bxbar .bxt-sep{width:1px;height:18px;margin:0 3px;background:var(--line,#373634)}",
      "@media(pointer:coarse){.aks-bxbar button{height:40px;min-width:40px}}",
      "@media(max-width:560px){.aks-bxbar .bxt-lb{display:none}.aks-bxbar .bxt-nm{max-width:90px}}",
      /* media sheets */
      ".aks-bxr{display:grid;grid-template-columns:76px minmax(0,1fr);align-items:center;gap:10px;margin:10px 0}",
      ".aks-bxr .bxr-l{font-size:12px;font-weight:600;color:var(--muted,#C9C8C6)}.aks-bxr .bxr-c{min-width:0}",
      ".aks-bxseg{display:flex;flex-wrap:wrap;gap:3px;padding:3px;border-radius:10px;background:color-mix(in srgb,var(--text,#fff) 7%,transparent)}",
      ".aks-bxseg button{flex:1 0 auto;min-height:32px;padding:0 10px;border:0;border-radius:8px;background:transparent;color:var(--muted,#C9C8C6);font:600 12px/1.2 'Inter',system-ui,sans-serif;cursor:pointer}",
      ".aks-bxseg button:hover{color:var(--text,#fff)}.aks-bxseg button.on{background:var(--surface,#1D1C1A);color:var(--text,#fff);box-shadow:0 1px 3px rgba(0,0,0,.3)}",
      "@media(pointer:coarse){.aks-bxseg button{min-height:40px}}",
      ".aks-bxpk .aks-b{display:grid!important;grid-template-columns:34px minmax(0,1fr);gap:12px;align-items:center;text-align:left}",
      ".aks-bxpk .bxp-i{width:34px;height:34px;border-radius:9px;display:grid;place-items:center;background:color-mix(in srgb,var(--text,#fff) 7%,transparent)}.aks-bxpk .bxp-i svg{width:17px;height:17px}",
      ".aks-bxpk .bxp-t{display:grid;gap:2px;font-weight:650}.aks-bxpk small{font-weight:500;font-size:.72rem;color:var(--muted,#C9C8C6)}",
      ".aks-bxsec{display:flex;align-items:center;gap:8px;margin:14px 0 8px;font-size:12px;font-weight:600;color:var(--muted,#C9C8C6)}.aks-bxsec svg{width:14px;height:14px}",
      ".aks-bxln{display:flex;gap:8px}.aks-bxln .aks-bxin{flex:1}",
      ".aks-bxin{width:100%;min-width:0;height:40px;padding:0 12px;border-radius:10px;border:1px solid var(--line,#373634);background:var(--bg,#0A0A0A);color:var(--text,#fff);font:500 16px 'Inter',system-ui,sans-serif;box-sizing:border-box}",
      "@media(min-width:621px){.aks-bxin{font-size:13px}}.aks-bxin:focus{outline:none;border-color:var(--accent,#E5783A)}",
      ".aks-bxer{min-height:0;margin-top:6px;font-size:12px;color:#f87171}.aks-bxer:empty{display:none}",
      ".aks-bxfile{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0}",
      ".aks-bxth{width:76px;height:52px;border-radius:8px;overflow:hidden;display:grid;place-items:center;outline:1px solid var(--line,#373634);background:var(--bg,#0A0A0A);color:var(--muted,#C9C8C6)}",
      ".aks-bxth img{width:100%;height:100%;object-fit:cover;display:block}.aks-bxth svg{width:20px;height:20px}",
      ".aks-m .aks-b.dgr{color:#f87171}.aks-m .aks-acts .aks-b.dgr{margin-right:auto}",
      ".aks-bxnote{margin:-2px 0 6px;font-size:12px;line-height:1.45;color:var(--muted,#C9C8C6)}.bxr-c .aks-bxnote{margin:6px 0 0}",
      "textarea.aks-bxin{height:auto;min-height:132px;padding:10px 12px;resize:vertical;font-family:var(--mono,ui-monospace,monospace);line-height:1.6}"
    ].join("\n") }));
  }

  /* ------------------------------------------------ toolbar + selection UI */
  var bar = null, sel = null, sz = null, act = null, actKey = "", path = [], pin = false, hideT = 0, drag = null, raf = 0, inFor = null;
  function ui() {
    if (bar) return;
    css();
    bar = h("div", { class: "aks-ui aks-bxbar", "data-ak-transient": "", role: "toolbar", "aria-label": "Box" });
    sel = h("div", { class: "aks-ui aks-bxsel", "data-ak-transient": "" });
    [["e", "Drag to change the width \u00b7 Alt = no snapping \u00b7 double-click = designed width"],
     ["s", "Drag to change the height \u00b7 double-click = designed height"],
     ["c", "Drag to resize \u00b7 double-click = designed size"]].forEach(function (d) {
      var x = h("span", { class: "bx-h bx-" + d[0], title: d[1] });
      x.addEventListener("pointerdown", function (e) { startDrag(e, d[0]); });
      x.addEventListener("dblclick", function (e) { e.preventDefault(); e.stopPropagation(); if (actM) { var b = actM.owner, id = actM.id; mUpd(b, id, { w: null }); reselect(b, id); return; } resetSize(act, d[0]); });
      sel.appendChild(x);
    });
    sz = h("span", { class: "bx-sz" }); sel.appendChild(sz);
    document.body.appendChild(sel); document.body.appendChild(bar);
    bar.addEventListener("pointerover", function () { clearTimeout(hideT); });
  }
  function tbtn(icon, title, fn, off, cls, label) {
    var b = h("button", { type: "button", title: title, "aria-label": title, class: cls || "", html: icon + (label ? '<span class="bxt-lb">' + label + "</span>" : "") });
    b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); fn(); });
    if (off) b.disabled = true;
    return b;
  }
  function sep() { return h("span", { class: "bxt-sep", "aria-hidden": "true" }); }
  function setActive(el) {
    if (!el || !document.contains(el) || !on()) { hideUI(); return; }
    ui();
    act = el; actKey = KEYS.keyOf(el);
    actM = el.classList.contains("ak-bxm-f") && ownerOf(el) ? { owner: ownerOf(el), id: el.getAttribute("data-id") } : null;
    paintBar(); place();
  }
  function paintBar() {
    if (!bar || !act) return;
    bar.innerHTML = "";
    if (actM) { paintMedia(); return; }
    var el = act, lb = listOf(el), hid = E.hidden(el), up = parentOf(el), inn = insideOf(el);
    inFor = inn;
    var items = lb ? E.listItems(lb) : [], i = items.indexOf(el), y = lb && (lb.getAttribute("data-ak-axis") === "y" || lb.classList.contains("fb"));
    var nm = nameOf(el);
    bar.appendChild(h("span", { class: "bxt-nm", title: wide() ? nm : nm + " \u2014 sizes apply on tablets and laptops; phones keep the designed layout" }, [nm]));
    bar.appendChild(tbtn(IC.up, up ? "Select its container \u2014 " + nameOf(up) : "Already the frame\u2019s own box", function () { goUp(); }, !up));
    if (inn) bar.appendChild(tbtn(IC.inn, "Select inside \u2014 " + nameOf(inn), function () { goIn(); }));
    bar.appendChild(sep());
    if (hid) {
      bar.appendChild(tbtn(IC.back, "Bring it back \u2014 visitors see it again", function () { showAgain(el); }, false, "pri", "Bring back"));
      return;
    }
    var pv = pageVid(el);
    if (pv) bar.appendChild(tbtn(IC.film, "Replace the video \u00b7 cover, chapters, how it plays", function () { vidSheet(pv); }, false, "", "Video"));
    if (canMedia(el)) bar.appendChild(tbtn(I.plus, "Add an image, GIF, video or embed " + (isOut(el) ? "next to it" : "inside it"), function () { addSheet(el); }, false, "", "Media"));
    bar.appendChild(tbtn(IC.copy, lb ? "Duplicate" : "This one can\u2019t be copied on its own \u2014 copy its container (\u2196)", function () { dup(el); }, !lb));
    if (lb) {
      bar.appendChild(tbtn(y ? I.up : I.left, y ? "Move up" : "Move earlier", function () { move(el, "prev"); }, i <= 0));
      bar.appendChild(tbtn(y ? I.down : I.right, y ? "Move down" : "Move later", function () { move(el, "next"); }, i >= items.length - 1));
    }
    if (narrowed(el)) {
      var a = alignOf(el), nx = { l: "centre", c: "right", r: "left" }[a];
      bar.appendChild(tbtn(IC[a], "Place it " + nx, function () { cycleAlign(el); }));
    }
    if (sized(el)) bar.appendChild(tbtn(IC.size, "Back to the designed size", function () { resetSize(el, "all"); }));
    bar.appendChild(sep());
    bar.appendChild(tbtn(I.trash, lb && items.length < 2 ? "It\u2019s the last one \u2014 remove its container instead" : "Remove", function () { removeBox(el); }, lb && items.length < 2, "dgr"));
  }
  function goUp() { var u = act && parentOf(act); if (!u) return; pin = true; setActive(u); }
  function goIn() { var n = act && insideOf(act); if (!n) return; pin = true; setActive(n); }
  function hideUI() {
    act = null; actM = null; pin = false;
    if (bar) { bar.style.display = "none"; sel.style.display = "none"; }
  }
  function place() {
    if (!bar) return;
    if (act && actM && !document.contains(act)) {
      var nf = document.contains(actM.owner) ? figOf(actM.owner, actM.id) : null;
      if (nf) { act = nf; paintBar(); } else { hideUI(); return; }
    }
    if (act && !document.contains(act)) {
      var re = actKey ? KEYS.resolve(actKey) : null;
      if (re && fbOf(re)) { act = re; paintBar(); } else { hideUI(); return; }
    }
    if (!act || !on()) { hideUI(); return; }
    var r = act.getBoundingClientRect();
    if (!r.width || r.bottom < 0 || r.top > innerHeight) { bar.style.display = "none"; sel.style.display = "none"; return; }
    sel.style.display = "block";
    sel.style.left = (r.left - 3) + "px"; sel.style.top = (r.top - 3) + "px"; sel.style.width = (r.width + 6) + "px"; sel.style.height = (r.height + 6) + "px";
    sel.classList.toggle("lk", locked(act));
    sel.classList.toggle("nar", !wide());
    sel.classList.toggle("hid", !actM && E.hidden(act));
    if (!drag) sz.textContent = summary(act);
    bar.style.display = "flex";
    /* above the box at its right; under it when the text toolbar is up (desktop) or there's no room; a tall box pins it near its top */
    var bw = bar.offsetWidth, bh = bar.offsetHeight, tx = !!document.querySelector(".aks-tb") && innerWidth > 860;
    var top = tx ? r.bottom + 12 : r.top - bh - 10;
    if (tx && top + bh > innerHeight - 84) top = r.top - bh - 10;
    if (top < 58) top = r.bottom + 12 + bh <= innerHeight - 84 ? r.bottom + 12 : Math.min(Math.max(58, r.top + 8), Math.max(58, innerHeight - bh - 84));
    bar.style.top = Math.max(8, top) + "px";
    bar.style.left = Math.min(Math.max(8, r.right - bw), Math.max(8, innerWidth - bw - 8)) + "px";
  }
  function placeSoon() { if (raf) return; raf = requestAnimationFrame(function () { raf = 0; place(); }); }

  /* ----------------------------------------------------------------- drag */
  function measureH(el) {
    var s = el.getAttribute("style");
    el.style.removeProperty("--bx-h");
    var nat = el.getBoundingClientRect().height;
    el.style.setProperty("align-self", "start", "important");
    el.style.setProperty("min-height", "0px", "important");
    el.style.setProperty("height", "auto", "important");
    var need = el.getBoundingClientRect().height;
    restore(el, s);
    return { nat: nat, need: need };
  }
  function fullW(el) {
    var s = el.getAttribute("style");
    el.style.setProperty("--bx-w", "100%"); el.style.removeProperty("--bx-ml"); el.style.removeProperty("--bx-mr");
    var w = el.getBoundingClientRect().width;
    restore(el, s);
    return w;
  }
  function gridInfo(g, bg) {
    var s = g.getAttribute("style"), cs = getComputedStyle(g);
    g.style.removeProperty("--bx-ct"); if (bg) g.style.removeProperty("--bx-cols");
    var nat = tracks(g);
    restore(g, s);
    return { nat: nat, w: cw(g), gap: parseFloat(cs.columnGap) || 0, max: bg ? 6 : 3 };
  }
  function startDrag(e, mode) {
    if ((e.button && e.button > 0) || !act || !wide()) return;
    if (actM) { e.preventDefault(); e.stopPropagation(); mediaDrag(e, mode); return; }
    if (E.hidden(act)) return;
    e.preventDefault(); e.stopPropagation();
    var el = act, tgt = e.currentTarget, px = e.clientX, py = e.clientY;
    var lk = locked(el), g = gridOf(el), bg = big(), s0 = el.getAttribute("style"), gs0 = g ? g.getAttribute("style") : null;
    var r0 = el.getBoundingClientRect(), w0 = r0.width, h0 = Math.max(1, r0.height);
    var doW = mode !== "s" || lk, doH = mode !== "e" && !lk;
    var full = doW && !g ? Math.max(1, fullW(el)) : 0, mh = doH ? measureH(el) : null, gi = doW && g ? gridInfo(g, bg) : null;
    var cur = {}, gcur = null, moved = false;
    try { tgt.setPointerCapture(e.pointerId); } catch (x) {}
    drag = { el: el }; sel.classList.add("dr"); clearTimeout(hideT);
    function mv(ev) {
      var dx = ev.clientX - px, dy = ev.clientY - py, free = ev.altKey;
      if (!moved && Math.abs(dx) + Math.abs(dy) < 3) return;
      moved = true;
      restore(el, s0); if (g) restore(g, gs0);
      var W = lk && mode === "s" ? (h0 + dy) * w0 / h0 : w0 + dx, txt = [];
      cur = {}; gcur = null;
      if (doW && g) {
        var n = Math.max(1, Math.min(gi.max, Math.round((gi.w + gi.gap) / (Math.max(40, W) + gi.gap))));
        gcur = bg ? { "--bx-cols": n === gi.nat ? null : n, "--bx-ct": n === gi.nat ? null : tabN(n) } : { "--bx-ct": n === gi.nat ? null : n };
        txt.push(n + " per row" + (bg ? "" : " \u00b7 tablets"));
      } else if (doW) {
        var p = snapPct(Math.max(W, 60) / full * 100, free);
        cur["--bx-w"] = (Math.round(p * 1000) / 1000) + "%";
        if (p >= 100) { cur["--bx-ml"] = null; cur["--bx-mr"] = null; }
        txt.push(pctLabel(p) + (/%$/.test(pctLabel(p)) ? " wide" : ""));
      }
      if (doH) {
        var H = Math.max(mh.need, h0 + dy);
        H = Math.max(Math.ceil(mh.need), free ? Math.round(H) : Math.round(H / 4) * 4);
        cur["--bx-h"] = Math.abs(H - mh.nat) <= 2 ? null : H + "px";
        txt.push(cur["--bx-h"] ? H + "px tall" : "designed height");
      }
      live(el, cur); if (g && gcur) live(g, gcur);
      sz.textContent = txt.join(" \u00b7 ");
      placeSoon();
    }
    function up() {
      tgt.removeEventListener("pointermove", mv); tgt.removeEventListener("pointerup", up); tgt.removeEventListener("pointercancel", up);
      drag = null; sel.classList.remove("dr");
      if (!moved) { place(); return; }
      restore(el, s0); if (g) restore(g, gs0);
      var any = false;
      E.batch(function () {
        if (Object.keys(cur).length && write(el, cur)) any = true;
        if (g && gcur && write(g, gcur)) any = true;
      });
      K.rt(); paintBar(); place();
      if (any && !wide()) E.toast("Saved \u2014 phones keep the designed layout");
    }
    tgt.addEventListener("pointermove", mv); tgt.addEventListener("pointerup", up); tgt.addEventListener("pointercancel", up);
  }

  /* --------------------------------------------------------------- events */
  function track(t, pt) {
    if (!on() || drag || !t || !t.closest) return;
    if (t.closest(".aks-bxbar,.aks-bxsel")) { clearTimeout(hideT); return; }
    if (document.querySelector(".aks-mov,.aks-fxi")) { if (act) hideUI(); return; }
    var mf = t.closest(".ak-bxm-f");
    if (mf && ownerOf(mf) && fbOf(mf)) {
      clearTimeout(hideT);
      if (pin && act && !actM && act.contains(mf)) { placeSoon(); return; }
      if (act !== mf) { pin = false; setActive(mf); } else placeSoon();
      return;
    }
    var p = pathFor(t);
    if (!p.length) {
      if (act && pt === "mouse") { clearTimeout(hideT); hideT = setTimeout(function () { if (!drag) hideUI(); }, 700); }
      return;
    }
    clearTimeout(hideT);
    path = p;
    if (pin && act && document.contains(act) && act.contains(t)) { if (insideOf(act) !== inFor) paintBar(); placeSoon(); return; }
    pin = false;
    var d = defaultOf(p);
    if (d !== act) setActive(d); else { if (insideOf(act) !== inFor) paintBar(); placeSoon(); }
  }
  document.addEventListener("pointerover", function (e) { track(e.target, e.pointerType); }, true);
  document.addEventListener("pointerdown", function (e) { if (e.pointerType !== "mouse") track(e.target, e.pointerType); }, true);
  addEventListener("scroll", placeSoon, { passive: true });
  addEventListener("resize", function () { if (act) { paintBar(); placeSoon(); } });
  var st = 0;
  function soon() { clearTimeout(st); st = setTimeout(function () { if (!on()) { hideUI(); return; } if (act) { place(); if (act) paintBar(); } }, 40); }
  document.addEventListener("ak-list-changed", soon);
  new MutationObserver(soon).observe(document.body, { attributes: true, attributeFilter: ["class"] });

  window.AK_CASEBOX = { removed: removed, bringBack: bringBack, sheet: sheet, panel: panel };
  changed();
})();
