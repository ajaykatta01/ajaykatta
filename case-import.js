/* ==========================================================================
   case-import.js — "Import a PDF or images" for the Figma-style case pages
   (Add → New case study page, and Case page → Page → Fill from a PDF or images).
   Admin only, loaded on demand by case-admin.js. Free, on this device, no AI:
   · pdf.js reads each PDF page's text (size + position) and renders the page;
   · Tesseract.js reads text in images / scanned pages (first use downloads the
     reader once, ~10 MB, then the browser caches it);
   · canvas finds phone / web screens on each board (background flood fill →
     solid blocks with a phone or browser shape), cuts them out as WebP and trims
     a dark device bezel. An image that is itself one phone screen is used whole
     and goes through the normal upload sheet (Convert to WebP / Keep original);
   · headings are matched to the 8 frames by keywords; lists, metrics (%, ×, /5),
     personas, Role / Timeline / Tools, a "How might we…?", links and the accent
     colour are picked out of the text.
   Anything it can't place keeps the template's writing prompt (amber in the
   Page checklist).
   AK_CASEIMPORT.ui(host, {phone, kindSwitch, onResult}) → {ready, busy, setKind, pack}
   AK_CASEIMPORT.apply(E, main, pkg, {name}) → {frames, screens}  (call inside E.batch)
   ========================================================================== */
(function () {
  "use strict";
  if (window.AK_CASEIMPORT) return;
  var PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
    PDFW = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
    TESS = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
  var MAXPAGES = 40, MAXFILES = 30, MAXSC = 16, AREA = 16e6;

  /* ---------------------------------------------------------------- helpers */
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === "html") e.innerHTML = attrs[k];
      else if (k.indexOf("on") === 0 && typeof attrs[k] === "function") e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] != null && attrs[k] !== false) e.setAttribute(k, attrs[k] === true ? "" : attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c != null) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function norm(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
  function pad(x) { return (x < 10 ? "0" : "") + x; }
  function cap1(s) { s = norm(s); return s.charAt(0).toUpperCase() + s.slice(1); }
  function clip(s, max) {
    s = norm(s); if (s.length <= max) return s;
    var c = s.slice(0, max), i = c.lastIndexOf(" ");
    return c.slice(0, i > max * 0.6 ? i : max).replace(/[\s,;:\-–—]+$/, "") + "\u2026";
  }
  function sentences(s) { return (norm(s).match(/[^.!?]+(?:[.!?]+["”’)]*|$)/g) || []).map(norm).filter(Boolean); }
  function cv(w, hh) { var c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(hh)); return c; }
  /* canvas output is WebP without asking (site rule); PNG only where the browser can't encode WebP */
  function webp(c, q) { try { var u = c.toDataURL("image/webp", q || 0.92); if (u.indexOf("data:image/webp") === 0) return u; } catch (e) {} return c.toDataURL("image/png"); }
  function hex(r, g, b) { return "#" + [r, g, b].map(function (v) { return ("0" + Math.round(v).toString(16)).slice(-2); }).join("").toUpperCase(); }
  var _ld = {};
  function load(src) {
    if (_ld[src]) return _ld[src];
    return (_ld[src] = new Promise(function (res, rej) {
      var s = document.createElement("script"); s.src = src; s.async = true;
      s.onload = function () { res(); };
      s.onerror = function () { delete _ld[src]; s.remove(); rej(new Error("offline")); };
      document.head.appendChild(s);
    }));
  }
  function pdfjs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    return load(PDFJS).then(function () { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFW; return window.pdfjsLib; });
  }
  function isPdf(f) { return /pdf$/i.test(f.type || "") || /\.pdf$/i.test(f.name || ""); }
  function isImg(f) { return /^image\//i.test(f.type || "") || /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name || ""); }
  function phoneShape(W, H) { var r = H / W; return r >= 1.6 && r <= 2.45 && W <= 1800; }
  function nameLabel(n) {
    var s = String(n || "").replace(/\.[a-z0-9]+$/i, "").replace(/[_\-.]+/g, " ").replace(/\b\d+\b/g, " ").replace(/@\s*\dx/i, "");
    s = norm(s);
    if (!s || s.length > 28 || /^(img|image|screenshot|screen shot|frame|artboard|untitled|copy|photo|dsc)\b/i.test(s)) return "";
    return cap1(s.toLowerCase());
  }

  /* ------------------------------------------------------------- sheets in */
  function loadImg(f) {
    return new Promise(function (res, rej) {
      var u = URL.createObjectURL(f), im = new Image();
      im.onload = function () {
        var W = im.naturalWidth, H = im.naturalHeight, src = im;
        if (W * H > AREA) { var s = Math.sqrt(AREA / (W * H)); src = cv(W * s, H * s); src.getContext("2d").drawImage(im, 0, 0, src.width, src.height); W = src.width; H = src.height; }
        res({ src: src, W: W, H: H, lines: null, file: f, name: f.name, done: function () { URL.revokeObjectURL(u); } });
      };
      im.onerror = function () { URL.revokeObjectURL(u); rej(new Error(f.name + " isn\u2019t an image this browser can open")); };
      im.src = u;
    });
  }
  function pdfLines(tc, vp, L) {
    var its = [];
    (tc.items || []).forEach(function (it) {
      if (!it.str || !it.str.trim()) return;
      var m = L.Util.transform(vp.transform, it.transform), fs = Math.hypot(m[2], m[3]);
      if (fs < 3 || Math.abs(m[1]) > Math.abs(m[0]) * 0.05 + 0.01) return;      // skip rotated text
      its.push({ s: it.str, x: m[4], b: m[5], w: Math.max(0, (it.width || 0) * vp.scale), z: fs });
    });
    its.sort(function (a, b) { return Math.round(a.b / 2) - Math.round(b.b / 2) || a.x - b.x; });
    var ls = [];
    its.forEach(function (it) {
      var l = null;
      for (var i = ls.length - 1; i >= 0 && i >= ls.length - 6; i--) {
        var c = ls[i], z = Math.max(c.z, it.z);
        if (Math.abs(c.b - it.b) <= z * 0.35 && it.x - c.x1 < z * 1.1 && it.x - c.x1 > -c.z) { l = c; break; }
      }
      if (l) { l.t += (it.x - l.x1 > l.z * 0.12 && !/\s$/.test(l.t) && !/^\s/.test(it.s) ? " " : "") + it.s; l.x1 = Math.max(l.x1, it.x + it.w); l.z = Math.max(l.z, it.z); }
      else ls.push({ t: it.s, x: it.x, x1: it.x + it.w, b: it.b, z: it.z });
    });
    return ls.map(function (l) { return { t: norm(l.t), x: l.x, y: l.b - l.z * 0.8, w: Math.max(1, l.x1 - l.x), h: l.z, size: l.z }; })
      .filter(function (l) { return l.t; });
  }
  function nil() { return null; }
  function pdfPages(f, each, pr) {
    return f.arrayBuffer().then(function (buf) {
      return pdfjs().then(function (L) {
        return L.getDocument({ data: new Uint8Array(buf) }).promise.then(function (doc) {
          var n = Math.min(doc.numPages, MAXPAGES), p = Promise.resolve();
          for (var i = 1; i <= n; i++) (function (i) {
            p = p.then(function () {
              pr("Reading " + f.name + " \u00b7 page " + i + " of " + n, (i - 0.5) / n);
              return doc.getPage(i).then(function (pg) {
                var v1 = pg.getViewport({ scale: 1 }), s = Math.min(3, 2400 / v1.width, Math.sqrt(AREA / (v1.width * v1.height)));
                var vp = pg.getViewport({ scale: s }), c = cv(vp.width, vp.height), x = c.getContext("2d");
                x.fillStyle = "#FFFFFF"; x.fillRect(0, 0, c.width, c.height);
                return pg.render({ canvasContext: x, viewport: vp }).promise
                  .then(function () { return Promise.all([pg.getTextContent()["catch"](nil), pg.getAnnotations()["catch"](nil)]); })
                  .then(function (r) {
                    var lk = (r[1] || []).map(function (a) { return a && a.url; }).filter(Boolean);
                    return each({ src: c, W: c.width, H: c.height, lines: r[0] ? pdfLines(r[0], vp, L) : [], links: lk, name: "page " + i, pdf1: i === 1 });
                  })
                  .then(function () { pg.cleanup(); c.width = c.height = 1; });
              });
            });
          })(i);
          return p.then(function () { var t = doc.numPages; doc.destroy(); return t; });
        });
      });
    });
  }

  /* ------------------------------------------------------ screen detection */
  /* d = RGBA of the analysis image (w×h, a = analysis / full scale). Returns boxes in full px + the board colour. */
  function detect(d, w, h, a) {
    var out = [];
    function o4(X, Y) { return (Y * w + X) << 2; }
    function borderBg(x0, y0, x1, y1) {
      var cnt = {}, best = null, bn = 0, step = Math.max(1, Math.round((x1 - x0 + y1 - y0) / 500));
      function add(X, Y) {
        var o = o4(X, Y), k = (d[o] >> 4) << 8 | (d[o + 1] >> 4) << 4 | (d[o + 2] >> 4), c = cnt[k] || (cnt[k] = [0, 0, 0, 0]);
        c[0]++; c[1] += d[o]; c[2] += d[o + 1]; c[3] += d[o + 2]; if (c[0] > bn) { bn = c[0]; best = c; }
      }
      for (var X = x0; X < x1; X += step) { add(X, y0); add(X, y1 - 1); }
      for (var Y = y0; Y < y1; Y += step) { add(x0, Y); add(x1 - 1, Y); }
      return [best[1] / bn, best[2] / bn, best[3] / bn];
    }
    var BG = borderBg(0, 0, w, h), TOL;
    /* strict pass: screens only a few shades off the board (light UI on a light board) stay solid;
       loose pass: gradients / noisy boards. A loose box overlapping a strict one is dropped. */
    TOL = [2, 2, 2]; region(0, 0, w, h, 0);
    var strict = out; out = [];
    TOL = [60, 14, 90]; region(0, 0, w, h, 0);
    var loose = out.filter(function (b) { return !strict.some(function (s) { var ix = Math.max(0, Math.min(b.x + b.w, s.x + s.w) - Math.max(b.x, s.x)), iy = Math.max(0, Math.min(b.y + b.h, s.y + s.h) - Math.max(b.y, s.y)); return ix * iy >= 0.5 * Math.min(b.w * b.h, s.w * s.h); }); });
    return { boxes: strict.concat(loose), bg: hex(BG[0], BG[1], BG[2]) };

    function region(x0, y0, x1, y1, depth) {
      var rw = x1 - x0, rh = y1 - y0, N = rw * rh;
      if (rw < 30 || rh < 30) return;
      var bg = borderBg(x0, y0, x1, y1), br = bg[0], bgg = bg[1], bb = bg[2];
      var mk = new Uint8Array(N), q = new Int32Array(N), qh = 0, qt = 0, X, Y, i;
      function far(o) { return Math.max(Math.abs(d[o] - br), Math.abs(d[o + 1] - bgg), Math.abs(d[o + 2] - bb)); }
      var T0 = TOL[0], T1 = TOL[1], T2 = TOL[2];
      function seed(j) { if (mk[j]) return; if (far(o4(x0 + j % rw, y0 + ((j / rw) | 0))) <= T0) { mk[j] = 1; q[qt++] = j; } }
      function tryN(j, o, oj) {
        if (mk[j]) return;
        if (Math.max(Math.abs(d[oj] - d[o]), Math.abs(d[oj + 1] - d[o + 1]), Math.abs(d[oj + 2] - d[o + 2])) <= T1 && far(oj) <= T2) { mk[j] = 1; q[qt++] = j; }
      }
      for (X = 0; X < rw; X++) { seed(X); seed((rh - 1) * rw + X); }
      for (Y = 0; Y < rh; Y++) { seed(Y * rw); seed(Y * rw + rw - 1); }
      while (qh < qt) {
        i = q[qh++];
        var ix = i % rw, iy = (i / rw) | 0, o = o4(x0 + ix, y0 + iy);
        if (ix > 0) tryN(i - 1, o, o - 4);
        if (ix < rw - 1) tryN(i + 1, o, o + 4);
        if (iy > 0) tryN(i - rw, o, o - (w << 2));
        if (iy < rh - 1) tryN(i + rw, o, o + (w << 2));
      }
      /* everything the background can't reach = solid blocks (holes inside a phone frame included) */
      var lab = new Int32Array(N), comps = [], id = 0;
      for (var s = 0; s < N; s++) {
        if (mk[s] || lab[s]) continue;
        id++; var c = { id: id, n: 0, x0: rw, y0: rh, x1: 0, y1: 0 };
        qh = qt = 0; q[qt++] = s; lab[s] = id;
        while (qh < qt) {
          i = q[qh++];
          var cx = i % rw, cy = (i / rw) | 0; c.n++;
          if (cx < c.x0) c.x0 = cx; if (cx > c.x1) c.x1 = cx; if (cy < c.y0) c.y0 = cy; if (cy > c.y1) c.y1 = cy;
          if (cx > 0 && !mk[i - 1] && !lab[i - 1]) { lab[i - 1] = id; q[qt++] = i - 1; }
          if (cx < rw - 1 && !mk[i + 1] && !lab[i + 1]) { lab[i + 1] = id; q[qt++] = i + 1; }
          if (cy > 0 && !mk[i - rw] && !lab[i - rw]) { lab[i - rw] = id; q[qt++] = i - rw; }
          if (cy < rh - 1 && !mk[i + rw] && !lab[i + rw]) { lab[i + rw] = id; q[qt++] = i + rw; }
        }
        if (c.n >= Math.max(150, N * 0.0015)) comps.push(c);
      }
      comps.forEach(function (c) {
        var t = tight(c), bw = t.x1 - t.x0 + 1, bh = t.y1 - t.y0 + 1, fill = t.n / (bw * bh), r = bh / bw;
        var edge = t.x0 <= 1 || t.x1 >= rw - 2, box = { x: (x0 + t.x0) / a, y: (y0 + t.y0) / a, w: bw / a, h: bh / a };
        if (fill >= 0.8 && r >= 1.55 && r <= 2.45 && box.w >= 140) { box.kind = "phone"; out.push(box); return; }
        if (fill >= 0.86 && !edge && bw / bh >= 1.2 && bw / bh <= 2.3 && box.w >= 480 && bw >= w * 0.4) { box.kind = "web"; out.push(box); return; }
        if (fill >= 0.8 && box.h >= 280) {
          var parts = splitRow(t);
          if (parts) { parts.forEach(function (p) { out.push({ x: (x0 + p.x0) / a, y: box.y, w: (p.x1 - p.x0 + 1) / a, h: box.h, kind: "phone" }); }); return; }
        }
        if (depth < 2 && bw * bh >= N * 0.03 && bw >= 60 && bh >= 60) region(x0 + c.x0, y0 + c.y0, x0 + c.x1 + 1, y0 + c.y1 + 1, depth + 1);
      });
      function tight(c) {
        var bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1, rows = new Int32Array(bh), cols = new Int32Array(bw), Yy, Xx, base;
        for (Yy = 0; Yy < bh; Yy++) { base = (c.y0 + Yy) * rw + c.x0; for (Xx = 0; Xx < bw; Xx++) if (lab[base + Xx] === c.id) { rows[Yy]++; cols[Xx]++; } }
        var t0 = 0, t1 = bh - 1, l0 = 0, l1 = bw - 1;
        while (t0 < t1 && rows[t0] < bw * 0.35) t0++;
        while (t1 > t0 && rows[t1] < bw * 0.35) t1--;
        while (l0 < l1 && cols[l0] < bh * 0.35) l0++;
        while (l1 > l0 && cols[l1] < bh * 0.35) l1--;
        var n = 0;
        for (Yy = t0; Yy <= t1; Yy++) { base = (c.y0 + Yy) * rw + c.x0; for (Xx = l0; Xx <= l1; Xx++) if (lab[base + Xx] === c.id) n++; }
        return { x0: c.x0 + l0, x1: c.x0 + l1, y0: c.y0 + t0, y1: c.y0 + t1, n: n, cols: cols.slice(l0, l1 + 1), h: t1 - t0 + 1 };
      }
    }
    /* phones standing edge to edge merge into one block — cut it where the rounded corners dip */
    function splitRow(t) {
      var bw = t.x1 - t.x0 + 1, bh = t.h, ratio = bw / bh;
      for (var n = 2; n <= 6; n++) {
        var per = ratio / n; if (per < 0.4 || per > 0.62) continue;
        var cuts = [0], ok = true;
        for (var k = 1; k < n && ok; k++) {
          var cx = Math.round(k * bw / n), win = Math.round(bw * 0.06), bi = -1, bv = 1e9;
          for (var X = Math.max(1, cx - win); X < Math.min(bw - 1, cx + win); X++) if (t.cols[X] < bv) { bv = t.cols[X]; bi = X; }
          if (bi < 0 || bv > bh * 0.97) ok = false; else cuts.push(bi);
        }
        if (!ok) continue;
        cuts.push(bw);
        return cuts.slice(1).map(function (e, i) { return { x0: t.x0 + cuts[i], x1: t.x0 + e - 1 }; });
      }
      return null;
    }
  }
  /* a dark device bezel round the screen → how much to trim from each side (full px), or null */
  function bezel(c) {
    var sw = 160, sh = Math.max(4, Math.round(c.height * sw / c.width)), s = cv(sw, sh), x = s.getContext("2d", { willReadFrequently: true });
    x.drawImage(c, 0, 0, sw, sh);
    var d = x.getImageData(0, 0, sw, sh).data;
    function side(sd, k) {
      var n = 0, sum = 0, sq = 0, X, Y;
      function at(X, Y) { var o = (Y * sw + X) * 4, l = d[o] * 0.3 + d[o + 1] * 0.59 + d[o + 2] * 0.11; n++; sum += l; sq += l * l; }
      if (sd === 0 || sd === 2) for (X = Math.round(sw * 0.25); X < sw * 0.75; X++) at(X, sd === 0 ? k : sh - 1 - k);
      else for (Y = Math.round(sh * 0.25); Y < sh * 0.75; Y++) at(sd === 3 ? k : sw - 1 - k, Y);
      var m = sum / n; return { l: m, sd: Math.sqrt(Math.max(0, sq / n - m * m)) };
    }
    var cut = [], lim = Math.round(sw * 0.09);
    for (var sd = 0; sd < 4; sd++) {
      var r0 = side(sd, 1); if (r0.l > 70 || r0.sd > 18) return null;
      var got = 0;
      for (var k = 2; k <= lim; k++) { var r = side(sd, k); if (Math.abs(r.l - r0.l) > 40 || r.sd > 35) { got = k; break; } }
      if (got < 3) return null;
      cut.push(Math.ceil((got + 0.6) * c.width / sw));
    }
    return cut;   // top, right, bottom, left
  }
  function hashOf(src, x, y, w, hh) {
    var c = cv(8, 16), k = c.getContext("2d", { willReadFrequently: true });
    k.drawImage(src, x, y, w, hh, 0, 0, 8, 16);
    var d = k.getImageData(0, 0, 8, 16).data, o = [];
    for (var i = 0; i < d.length; i += 4) o.push((d[i] * 3 + d[i + 1] * 6 + d[i + 2]) / 10);
    return o;
  }
  function same(a, b) {
    if (!a.hash || !b.hash || Math.abs(a.w / a.h - b.w / b.h) > 0.06 * (a.w / a.h)) return false;
    var s = 0; for (var i = 0; i < a.hash.length; i++) s += Math.abs(a.hash[i] - b.hash[i]);
    return s / a.hash.length < 7;
  }
  function crop(src, b) {
    var x = Math.max(0, Math.round(b.x)), y = Math.max(0, Math.round(b.y)), w = Math.round(b.w), hh = Math.round(b.h);
    if (w < 40 || hh < 40) return null;
    var c = cv(w, hh); c.getContext("2d").drawImage(src, x, y, w, hh, 0, 0, w, hh);
    if (b.kind === "phone") {
      var t = bezel(c);
      if (t && t[1] + t[3] < w * 0.25 && t[0] + t[2] < hh * 0.2) {
        var n = cv(w - t[1] - t[3], hh - t[0] - t[2]); n.getContext("2d").drawImage(c, t[3], t[0], n.width, n.height, 0, 0, n.width, n.height); c = n;
      }
    }
    var capW = b.kind === "phone" ? 1600 : 2400;
    if (c.width > capW) { var z = cv(capW, c.height * capW / c.width); z.getContext("2d").drawImage(c, 0, 0, z.width, z.height); c = z; }
    return { url: webp(c, 0.92), w: c.width, h: c.height, kind: b.kind, hash: hashOf(c, 0, 0, c.width, c.height), on: true };
  }
  function coverOf(src, W, H) {
    var R = 1.6, sw, sh, sx = 0;
    if (W / H >= R) { sh = H; sw = H * R; sx = (W - sw) / 2; } else { sw = W; sh = W / R; }
    var ow = Math.min(1920, sw), c = cv(ow, ow / R);
    c.getContext("2d").drawImage(src, sx, 0, sw, sh, 0, 0, c.width, c.height);
    return webp(c, 0.9);
  }
  /* accent = the most common strong colour across the boards */
  function hist(d, H) {
    for (var o = 0; o < d.length; o += 28) {
      var r = d[o], g = d[o + 1], b = d[o + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      H.n++;
      if (!mx || (mx - mn) / mx < 0.45 || mx < 115) continue;
      var hue = mx === r ? ((g - b) / (mx - mn) + 6) % 6 : mx === g ? (b - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4;
      var k = Math.floor(hue * 4) % 24, bin = H.b[k] || (H.b[k] = { n: 0, c: {} }), qk = (r >> 3) << 10 | (g >> 3) << 5 | (b >> 3);
      bin.n++; var c = bin.c[qk] || (bin.c[qk] = [0, 0, 0, 0]); c[0]++; c[1] += r; c[2] += g; c[3] += b;
    }
  }
  function accentOf(H) {
    var best = null;
    for (var k in H.b) if (!best || H.b[k].n > best.n) best = H.b[k];
    if (!best || best.n < H.n * 0.004) return null;
    var top = null; for (var q in best.c) if (!top || best.c[q][0] > top[0]) top = best.c[q];
    return hex(top[1] / top[0], top[2] / top[0], top[3] / top[0]);
  }

  /* --------------------------------------------------------------- OCR */
  var _tw = null;
  function tess(pr) {
    if (_tw) return _tw;
    pr("Getting the text reader (first time only, ~10 MB)\u2026");
    _tw = load(TESS).then(function () {
      return window.Tesseract.createWorker("eng", 1, { logger: function (m) { if (m && /^loading|^initializing/.test(m.status || "")) pr("Getting the text reader \u2014 " + m.status + "\u2026"); } });
    }).then(function (w) {
      /* boards are sparse text round pictures: "sparse text" mode keeps each text run on its own instead of
         threading lines through an illustration */
      return w.setParameters({ tessedit_pageseg_mode: "11" }).then(function () { return w; }, function () { return w; });
    });
    _tw["catch"](function () { _tw = null; });
    return _tw;
  }
  function stopTess() { if (_tw) { var t = _tw; _tw = null; t.then(function (w) { w.terminate(); })["catch"](function () {}); } }
  function med(a) { var b = a.slice().sort(function (p, q) { return p - q; }); return b[(b.length - 1) >> 1]; }
  /* a word's box height → font size: "Design" (cap + descender) is ~0.95em tall, "Define" ~0.74em, "scan" ~0.52em */
  function emOf(word, hh) {
    var s = String(word || "").replace(/[^A-Za-z0-9]/g, ""); if (!s) return hh;
    var asc = /[A-Z0-9bdfhklt]/.test(s), dsc = /[gjpqy]/.test(s) || /[\/()\[\]{}|@]/.test(word);
    return hh / (asc && dsc ? 0.95 : asc || dsc ? 0.74 : 0.52);
  }
  function ocrLines(d) {
    if (d.lines && d.lines.length) return d.lines;
    var o = [];
    (d.blocks || []).forEach(function (b) { (b.paragraphs || []).forEach(function (p) { (p.lines || []).forEach(function (l) { o.push(l); }); }); });
    return o;
  }
  function ocr(src, W, H, boxes, bg, pr, name) {
    var s = Math.min(1, 2000 / W), w = Math.round(W * s), hh = Math.round(H * s), TH = 2400, OV = 160, PAD = 24, out = [], tops = [];
    for (var y = 0; ; y += TH - OV) { tops.push(y); if (y + TH >= hh) break; }
    return tess(pr).then(function (wk) {
      var p = Promise.resolve();
      tops.forEach(function (t, ti) {
        p = p.then(function () {
          pr("Reading the text in " + name + (tops.length > 1 ? " \u00b7 part " + (ti + 1) + " of " + tops.length : "") + "\u2026");
          /* a margin of board colour round the tile: text touching the edge is read far better */
          var th = Math.min(TH, hh - t), c = cv(w + PAD * 2, th + PAD * 2), x = c.getContext("2d");
          x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height);
          x.drawImage(src, 0, t / s, W, th / s, PAD, PAD, w, th);
          boxes.forEach(function (b) { if (b.kind === "phone" || b.ui) x.fillRect(PAD + b.x * s - 2, PAD + b.y * s - t - 2, b.w * s + 4, b.h * s + 4); });
          return wk.recognize(c, {}, { blocks: true, text: true }).then(function (r) {            ocrLines(r.data || {}).forEach(function (l) {
              var lb = l.bbox, rh = Math.max(8, (lb.y1 - lb.y0) * 0.8);
              /* Tesseract runs a row of separate boxes together — split the line where the words are far apart */
              var segs = [], cur = null;
              (l.words && l.words.length ? l.words : [{ text: l.text, bbox: lb, confidence: l.confidence }]).forEach(function (wd) {
                var wh = emOf(wd.text, wd.bbox.y1 - wd.bbox.y0), xs = [], cs = [], wc = [(wd.bbox.x0 + wd.bbox.x1) / 2, (wd.bbox.y0 + wd.bbox.y1) / 2];
                (wd.symbols || []).forEach(function (sy) { var ch = sy.text, sh = sy.bbox.y1 - sy.bbox.y0; if (/^[acemnorsuvwxz]$/.test(ch)) xs.push(sh); else if (/^[A-Z0-9bdhklt]$/.test(ch)) cs.push(sh); });
                if (cur && wd.bbox.x0 - cur.x1 <= Math.max(rh, cur.mh) * 1.1) { cur.t += " " + wd.text; cur.x1 = wd.bbox.x1; cur.y0 = Math.min(cur.y0, wd.bbox.y0); cur.y1 = Math.max(cur.y1, wd.bbox.y1); cur.c += wd.confidence; cur.n++; cur.wc.push(wc); cur.ems.push(wh); cur.mh = Math.max(cur.mh, wh); [].push.apply(cur.xs, xs); [].push.apply(cur.cs, cs); }
                else { cur = { t: wd.text, x0: wd.bbox.x0, x1: wd.bbox.x1, y0: wd.bbox.y0, y1: wd.bbox.y1, c: wd.confidence, n: 1, mh: wh, ems: [wh], xs: xs, cs: cs, wc: [wc] }; segs.push(cur); }
              });
              segs.forEach(function (g) {
                /* tilted words = a screen shown in perspective (a laptop / phone mock-up): UI copy, not the story */
                if (g.wc.length >= 3 && g.x1 - g.x0 > (g.y1 - g.y0) * 4) {
                  var mx = 0, my = 0, sxx = 0, sxy = 0;
                  g.wc.forEach(function (p) { mx += p[0]; my += p[1]; }); mx /= g.wc.length; my /= g.wc.length;
                  g.wc.forEach(function (p) { sxx += (p[0] - mx) * (p[0] - mx); sxy += (p[0] - mx) * (p[1] - my); });
                  if (sxx && Math.abs(sxy / sxx) > 0.045) return;
                }
                var cy = (g.y0 + g.y1) / 2 - PAD, txt = norm(g.t), cf = g.c / g.n || 0;
                if (ti > 0 && cy < OV / 2) return;
                if (ti < tops.length - 1 && cy > th - OV / 2) return;
                if (cf < 55 || (!/[A-Za-z]{2}/.test(txt) && !(cf >= 70 && NUMRX.test(txt)))) return;
                /* font size from the letters themselves: x-height (a c e m n o r s u…) ≈ 0.53em, cap height ≈ 0.72em;
                   else the words' boxes corrected for their shapes */
                var em = g.xs.length >= 2 ? med(g.xs) / 0.53 : g.cs.length ? med(g.cs) / 0.72 : med(g.ems);
                out.push({ t: txt, x: (g.x0 - PAD) / s, y: (g.y0 - PAD + t) / s, w: (g.x1 - g.x0) / s, h: (g.y1 - g.y0) / s, size: em / s, o: 1 });
              });
            });
          });
        });
      });
      return p.then(function () { return out; });
    });
  }

  /* --------------------------------------------------------- one sheet */
  var URLRX = /\bhttps?:\/\/[^\s)<>"]+|\b(?:www\.)?(?:behance\.net|figma\.com|dribbble\.com|protopie\.io|framer\.(?:website|app|ai))\/[^\s)<>"]*/gi;
  function doSheet(S, R, pr, o) {
    var ix = R.sheets++, W = S.W, H = S.H;
    (S.links || []).forEach(function (u) { R.links.push(u); });
    if (S.file && (o.whole || phoneShape(W, H))) {
      var ph = phoneShape(W, H);
      R.screens.push({ file: S.file, url: URL.createObjectURL(S.file), w: W, h: H, kind: ph ? "phone" : "web", whole: true, sh: ix, x: 0, y: 0,
        hash: hashOf(S.src, 0, 0, W, H), on: true, label: nameLabel(S.file.name) });
      return Promise.resolve();
    }
    var a = Math.min(1, Math.sqrt(1.2e6 / (W * H))), aw = Math.max(1, Math.round(W * a)), ah = Math.max(1, Math.round(H * a));
    var c = cv(aw, ah), x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(S.src, 0, 0, aw, ah);
    var d = x.getImageData(0, 0, aw, ah).data;
    hist(d, R.hist);
    var det = detect(d, aw, ah, a), boxes = det.boxes, mine = [];
    boxes.forEach(function (b) { var sc = crop(S.src, b); if (sc) { sc.sh = ix; sc.x = b.x; sc.y = b.y; sc.box = b; mine.push(sc); R.screens.push(sc); } });
    if (!R.cover) R.cover = coverOf(S.src, W, H);
    var lines = S.lines || [], chars = 0;
    lines.forEach(function (l) { chars += l.t.length; });
    var get = chars >= 40 ? Promise.resolve(lines)
      : ocr(S.src, W, H, boxes, det.bg, pr, S.name).then(function (ls) { R.ocr++; return ls; }, function (e) { R.ocrFail++; if (window.AK_CI_DBG) console.log("OCR ERR " + (e && e.stack || e)); return []; });
    return get.then(function (ls) {
      function inBox(l, b) { var cx = l.x + l.w / 2, cy = l.y + l.h / 2; return cx > b.x - 4 && cx < b.x + b.w + 4 && cy > b.y - 4 && cy < b.y + b.h + 4; }
      function wc(l) { return l.t.split(" ").length; }
      /* a "web screen" full of short lines is a UI screenshot; one with sentences may be a card on the board */
      boxes.forEach(function (b) { if (b.kind !== "web") return; var ins = ls.filter(function (l) { return inBox(l, b); }); if (ins.length >= 8 && med(ins.map(wc)) <= 4) b.ui = true; });
      /* text inside a phone is UI copy — dropped; inside a "web screen" it may be a card on the board, so it is kept
         and only dropped later if the project turns out to be a web app */
      ls = ls.filter(function (l) { return !boxes.some(function (b) { return (b.kind === "phone" || b.ui) && inBox(l, b); }); });
      /* a whole board of short labels and numbers is a dashboard screenshot: keep its titles only; with no screen found on it, it is the screen */
      if (ls.length >= 30) {
        var dig = ls.filter(function (l) { return /\d/.test(l.t); }).length, lng = ls.filter(function (l) { return wc(l) >= 9; }).length;
        if (med(ls.map(wc)) <= 3 && dig >= ls.length * 0.3 && lng <= ls.length * 0.06 && med(ls.map(function (l) { return l.size / W * 1000; })) <= 9) {
          var ms = med(ls.map(function (l) { return l.size; }));
          ls = ls.filter(function (l) { return l.size >= ms * 1.8 && wc(l) <= 8; });
          if (!mine.length && W / H >= 1.2 && W / H <= 2.4) { var sc = crop(S.src, { x: 0, y: 0, w: W, h: H, kind: "web" }); if (sc) { sc.sh = ix; sc.x = 0; sc.y = 0; R.screens.push(sc); } }
        }
      }
      ls.forEach(function (l) { l.web = boxes.some(function (b) { return b.kind === "web" && !b.ui && inBox(l, b); }); });
      label(mine, ls.filter(function (l) { return !l.web; }));
      ls.forEach(function (l) {
        (l.t.match(URLRX) || []).forEach(function (u) { R.links.push(u); });
        if (!l.used) R.lines.push({ t: l.t, x: l.x, y: l.y, w: l.w, h: l.h, size: l.size, s: l.size / W * 1000, sh: ix, web: l.web, p1: !!S.pdf1, o: l.o ? 1 : 0, H: H });
      });
    });
  }
  /* the short line right above / below a screen is its name, a longer one its caption */
  function label(scs, ls) {
    scs.forEach(function (s) {
      var b = s.box, cand = [];
      ls.forEach(function (l) {
        if (l.used) return;
        var cx = l.x + l.w / 2; if (cx < b.x - b.w * 0.1 || cx > b.x + b.w * 1.1 || l.x < b.x - b.w * 0.15 || l.x + l.w > b.x + b.w * 1.15) return;
        var up = b.y - (l.y + l.h), dn = l.y - (b.y + b.h), lim = b.h * 0.18;
        if (up >= -b.h * 0.02 && up <= lim) cand.push({ l: l, g: up, dir: -1 });
        else if (dn >= -b.h * 0.02 && dn <= lim) cand.push({ l: l, g: dn, dir: 1 });
      });
      cand.sort(function (p, q) { return p.g - q.g; });
      var c0 = cand[0]; if (!c0) return;
      if (c0.l.t.length <= 32 && c0.l.t.split(" ").length <= 5) {
        s.label = c0.l.t.replace(/^\d{1,2}[.)\s\-–—]+/, ""); c0.l.used = true;
        var c1 = cand.filter(function (c) { return c !== c0 && c.dir === c0.dir; })[0];
        if (c1 && c1.l.t.length > c0.l.t.length) { s.d = clip(c1.l.t, 150); c1.l.used = true; }
      } else { s.t = clip(c0.l.t, 90); c0.l.used = true; }
    });
  }

  /* -------------------------------------------------- text → structure */
  /* line clean-up: ligatures, OCR slips ("|" or "l" read for "I", words split where big type is spaced wide),
     bullet / icon junk in front of a line, "01 —" section numbers */
  var LIG = { "\ufb00": "ff", "\ufb01": "fi", "\ufb02": "fl", "\ufb03": "ffi", "\ufb04": "ffl" };
  var SHORTW = /^(?:a|i|am|an|as|at|be|by|do|go|he|hi|if|in|is|it|me|my|no|of|oh|ok|on|or|so|to|up|us|we|ux|ui|ai|vs|id|pm|ad|tv|ex|eg|ie|vr|ar|qa|hr|ia|mr|ms|dr|st|mo|yr|uk|eu)$/i;
  var ONSET = /^(?:rn|rd|rt|rs|rk|rl|rm|nd|nt|ng|nk|ns|nc|ld|lt|lk|lf|lm|ct|pt|ft|mp|mb|tt|ss|ll|ff|ck|xt|dg)/;
  function fixT(t, ocr) {
    t = norm(String(t).replace(/[\ufb00-\ufb04]/g, function (c) { return LIG[c]; }));
    if (!ocr) return t;
    t = t.replace(/\bAl(?=\s+[a-z]|-[a-z])/g, "AI").replace(/(^|[\s“"(])[|l](?=\s+[a-z’'])/g, "$1I").replace(/(^|[\s“"(])\|(?=['’][a-z])/g, "$1I").replace(/([a-z])\|(?=\s+[a-z])/g, "$1 I").replace(/\b([A-Z]{2,})\s+\|\s+(?=[A-Z]{2,}\b)/g, "$1 I ");
    var o = [];
    t.split(" ").forEach(function (a) {
      var p = o[o.length - 1], bare = a.replace(/[,.;:!?”’"')]+$/, "");
      if (p && /^[a-z]+$/.test(bare) && /^[A-Za-z]+$/.test(p) && !/^[A-Z]{2}$/.test(p) &&
        ((p.length <= 2 && !SHORTW.test(p)) || (bare.length === 1 && bare !== "a") || ONSET.test(bare))) { o[o.length - 1] = p + a; return; }
      o.push(a);
    });
    return o.join(" ");
  }
  var LEAD = /^\s*(?:[•●○◦▪▫■□‣⁃∙·✓✔✗✘→›»«➜➔®©°¢§¶†‡]+\s*|[*@+=><%#~|{}\[\]–—-]+\s+|\(\s*[A-Za-z]?\s*[\])]\s*|[A-Za-z][=|]\s+|[eocvxX]\s+(?=[A-Z]))(?=\S)/;
  var LNUM = /^\(?\[?\s*(\d{1,2})\s*(?:[\])]|\.(?=\s))\s*(?=[A-Za-z“"'‘(])|^(0\d|\d{1,2}(?=\s*[—–:|·]))\s*[—–:|·]?\s*(?=[A-Za-z])|^(\d{1,2})\s*-\s*(?=[A-Z]{3,}\b)/;
  function prep(l) {
    var t = fixT(l.t, l.o), m;
    if ((m = /^\S{1,4}\s+(?=\d{2}\s*[—–-]\s*[A-Za-z])/.exec(t))) t = t.slice(m[0].length);
    if ((m = LEAD.exec(t))) { t = t.slice(m[0].length); l.bul = 1; }
    if ((m = LNUM.exec(t))) { l.num = +(m[1] || m[2] || m[3]); t = t.slice(m[0].length); if (/^\D*0\d|[—–]/.test(m[0])) l.sec = 1; }
    if ((m = /^([B-HJ-Z])\s+(?=\1[a-z])/.exec(t))) t = t.slice(m[0].length);   // "J Jobly": a monogram logo in front of the name
    if (/[A-Z]{3}/.test(t) && !/[a-z]/.test(t) && (m = /^(\S{1,2})\s+(?=\S)/.exec(t)) && !/^(?:UI|UX|AI|IA|QA|HR|VR|AR|ID|IT|PM|DO|MY|OF|TO|IN|ON|AT|BY|AN|A|I|&|\d+)$/.test(m[1])) t = t.slice(m[0].length);
    l.t = norm(t);
  }
  /* "8" over "Weeks", "3+" next to "Interviews" → one line */
  var NUMRX = /^[+\-−~↑↓]?\s?[$₹€£]?\d[\d.,]*\s?(?:[+%x×★]|[km]\+?|\/\s?\d+)?\+?$/i;
  function stats(lines) {
    lines.forEach(function (n) {
      if (n.used || !NUMRX.test(n.t)) return;
      var c = n.x + n.w / 2, lab = null, bd = 1e9;
      lines.forEach(function (l) {
        if (l === n || l.used || l.stat || l.sh !== n.sh || !/^[A-Za-z][A-Za-z &\-]{1,32}$/.test(l.t) || l.t.split(" ").length > 3) return;
        var below = l.y >= n.y + n.h * 0.5 && l.y - (n.y + n.h) < Math.max(n.h, l.h) * 1.4 && Math.abs(l.x + l.w / 2 - c) < Math.max(l.w, n.w) * 0.6;
        var right = Math.abs(l.y + l.h / 2 - (n.y + n.h / 2)) < n.h * 0.5 && l.x > n.x + n.w && l.x - (n.x + n.w) < n.h * 1.2;
        var d = Math.abs(l.y - n.y) + Math.abs(l.x - n.x) * 0.2;
        if ((below || right) && d < bd) { bd = d; lab = l; }
      });
      if (lab) { lab.t = n.t + " " + lab.t; lab.stat = 1; n.used = true; }
    });
  }
  /* a contents list (00 Cover, 01 Problem, 02 Research…) names the sections but holds none of them */
  var TOCL = /^(?:table of )?contents?$|^index$|^agenda$|^in this (?:case )?study$|^short on time\b|^chapters?$|^skip to\b/i;
  function tocMark(lines) {
    lines.forEach(function (l) {
      if (TOCL.test(l.t) || (String(l.r).match(/(?:^|\s)\d{2}\s+[A-Z]/g) || []).length >= 3) { l.toc = 1; return; }
      var w = l.t.split(" "), ks = {}, s = l.t.toLowerCase(), seps = (l.t.match(/\s[·•|®©»→\-–—,]\s|,\s/g) || []).length;
      if (w.length > 14 || (seps < 2 && w.filter(function (x) { return /^[A-Z]/.test(x); }).length < w.length * 0.6)) return;
      SEC.forEach(function (e) { if (e[1].test(s)) ks[e[0]] = 1; });
      if (Object.keys(ks).length >= 3) l.toc = 1;
    });
    /* a column (left-aligned, evenly spaced) or a row (top-aligned) of 4+ short entries that mostly name
       sections, 3+ different ones */
    var c = lines.filter(function (l) { return !l.toc && l.t.split(" ").length <= 5 && l.t.length <= 42; });
    c.forEach(function (l) { l._k = classify(l.t); });
    function judge(run) {
      if (run.length < 4) return;
      var ks = {}, nk = 0, nn = 0;
      run.forEach(function (m) { if (m._k) { ks[m._k] = 1; nk++; } if (m.num) nn++; });
      if (Object.keys(ks).length >= 3 && (nk >= run.length * 0.5 || (nn >= run.length * 0.7 && nk >= 2))) run.forEach(function (m) { m.toc = 1; });
    }
    c.forEach(function (l) {
      if (l.toc) return;
      function like(m) { return m.sh === l.sh && Math.abs(m.size - l.size) < l.size * 0.18; }
      var col = c.filter(function (m) { return like(m) && Math.abs(m.x - l.x) < l.size * 0.8; }).sort(function (p, q) { return p.y - q.y; }), run = [];
      col.forEach(function (m) { var p = run[run.length - 1]; if (p && m.y - (p.y + p.h) > l.size * 3.5) { judge(run); run = []; } run.push(m); });
      judge(run);
      var row = c.filter(function (m) { return like(m) && Math.abs(m.y - l.y) < l.size * 0.5; }).sort(function (p, q) { return p.x - q.x; });
      run = [];
      row.forEach(function (m) { var p = run[run.length - 1]; if (p && m.x - (p.x + p.w) > l.size * 8) { judge(run); run = []; } run.push(m); });
      judge(run);
    });
    /* the second line of a two-line entry ("Core / Solutions") */
    for (var g = 0, ch = true; ch && g < 3; g++) {
      ch = false;
      c.forEach(function (l) {
        if (l.toc || l.t.split(" ").length > 3) return;
        if (c.some(function (m) { return m.toc && m.sh === l.sh && l.y > m.y && l.y - m.y < m.size * 2.5 && Math.abs(l.x + l.w / 2 - (m.x + m.w / 2)) < Math.max(l.w, m.w) * 0.6; })) { l.toc = 1; ch = true; }
      });
    }
  }
  /* lines → blocks (paragraphs) → columns of blocks, in reading order */
  function blocksOf(lines) {
    lines.sort(function (a, b) { return a.y - b.y || a.x - b.x; });
    var bs = [];
    lines.forEach(function (l) {
      var best = null;
      for (var i = bs.length - 1; i >= 0 && i >= bs.length - 40; i--) {
        var b = bs[i], last = b.ls[b.ls.length - 1], gap = l.y - (last.y + last.h);
        if (gap < -0.3 * l.size || gap > 0.9 * Math.max(l.size, last.size)) continue;
        var dz = Math.abs(l.size - last.size);
        if (dz > 0.22 * last.size && !(dz < 0.4 * last.size && Math.abs(l.x - last.x) < 0.5 * l.size && gap < 0.4 * Math.max(l.size, last.size))) continue;
        if ((l.bul || l.num) && !(last.bul || last.num) && last.t.split(" ").length <= 4) continue;   // a label above a list
        if (l.sec || last.sec || l.stat || last.stat) continue;
        var ov = Math.min(l.x + l.w, b.x1) - Math.max(l.x, b.x0);
        if (ov <= 0 && Math.abs(l.x - b.x0) > 1.5 * l.size) continue;
        best = b; break;
      }
      if (best) { best.ls.push(l); best.x0 = Math.min(best.x0, l.x); best.x1 = Math.max(best.x1, l.x + l.w); }
      else bs.push({ ls: [l], x0: l.x, x1: l.x + l.w });
    });
    /* a line that sits much further from the rest of its block than they sit from each other is its own block
       (a logo name over a headline, a caption under a paragraph) */
    for (var bi = 0; bi < bs.length; bi++) {
      var B = bs[bi], L = B.ls;
      if (L.length < 3) continue;
      var gp = function (i) { return L[i + 1].y - (L[i].y + L[i].h); }, z = L[1].size;
      if (gp(0) > gp(1) + 0.4 * z && gp(0) > 0.35 * z) { bs.splice(bi + 1, 0, { ls: L.slice(1) }); B.ls = L.slice(0, 1); bi--; continue; }
      var n = L.length;
      if (gp(n - 2) > gp(n - 3) + 0.4 * z && gp(n - 2) > 0.35 * z) { bs.splice(bi + 1, 0, { ls: L.slice(n - 1) }); B.ls = L.slice(0, n - 1); bi--; }
    }
    bs.forEach(function (b) {
      b.x0 = Math.min.apply(null, b.ls.map(function (l) { return l.x; })); b.x1 = Math.max.apply(null, b.ls.map(function (l) { return l.x + l.w; }));
      var t = "", s = 0;
      b.ls.forEach(function (l) { s += l.s; if (!t) t = l.t; else if (/[a-z]-$/.test(t) && /^[a-z]/.test(l.t)) t = t.slice(0, -1) + l.t; else t += " " + l.t; });
      b.t = norm(t); b.s = s / b.ls.length;
    });
    /* blocks stacked in the same column (a card, a column of text) stay together, columns left to right */
    var groups = [];
    bs.sort(function (a, b) { return a.ls[0].y - b.ls[0].y; }).forEach(function (b) {
      var top = b.ls[0].y, sz = b.ls[0].size, g = null;
      for (var i = groups.length - 1; i >= 0 && !g; i--) {
        var G = groups[i], last = G.list[G.list.length - 1], lb = last.ls[last.ls.length - 1], gap = top - (lb.y + lb.h);
        var ov = Math.min(b.x1, last.x1) - Math.max(b.x0, last.x0);
        if (ov > 0.3 * Math.min(b.x1 - b.x0, last.x1 - last.x0) && gap < Math.max(3 * Math.min(sz, lb.size), Math.max(sz, lb.size)) && gap > -sz) g = G;
      }
      if (g) g.list.push(b); else groups.push({ y: top, x: b.x0, s: sz, list: [b] });
    });
    var rws = [];
    groups.sort(function (a, b) { return a.y - b.y; }).forEach(function (g) {
      var r = rws[rws.length - 1];
      if (r && g.y - r.y < 2 * Math.max(r.s, g.s)) r.list.push(g); else rws.push({ y: g.y, s: g.s, list: [g] });
    });
    groups = [];
    rws.forEach(function (r) { [].push.apply(groups, r.list.sort(function (a, b) { return a.x - b.x; })); });
    groups.forEach(function (g) {
      g.x1 = Math.max.apply(null, g.list.map(function (b) { return b.x1; }));
      var lb = g.list[g.list.length - 1], ll = lb.ls[lb.ls.length - 1]; g.y1 = ll.y + ll.h;
    });
    return groups;
  }
  function bodySize(bl) {
    var arr = bl.filter(function (b) { return b.t.length >= 30; }); if (!arr.length) arr = bl;
    var tot = 0; arr.forEach(function (b) { tot += b.t.length; });
    arr = arr.slice().sort(function (a, b) { return a.s - b.s; });
    var acc = 0; for (var i = 0; i < arr.length; i++) { acc += arr[i].t.length; if (acc >= tot / 2) return arr[i].s; }
    return arr.length ? arr[0].s : 10;
  }
  function kinds(bl) {
    bl.forEach(function (b) {
      var t = b.t, r = b.s, letters = t.replace(/[^A-Za-z]/g, ""), wds = t.split(" ").length;
      if (r >= 1.3 && t.length <= 160 && !(wds <= 6 && /\.$/.test(t))) b.k = "h";
      else if (letters.length >= 3 && letters === letters.toUpperCase() && wds <= 6 && t.length <= 48) b.k = "eb";
      else if (r <= 0.86 && wds <= 4 && t.length <= 32 && !/[.!?,;:]$/.test(t)) b.k = "lbl";
      else if (r >= 1.08 && t.length <= 90 && b.ls.length <= 2) b.k = "sub";
      else if (b.ls.length === 1 && t.length <= 60 && wds <= 8 && !/[.!?,;]$/.test(t)) b.k = "sub?";
      else b.k = "p";
    });
    bl.forEach(function (b, i) { if (b.k === "sub?") { var n = bl[i + 1]; b.q = 1; b.k = n && n.k === "p" && n.sh === b.sh ? "sub" : "p"; } });
  }
  /* a run of short blocks in one column, same size, evenly spaced = a list (bullets OCR often loses) */
  function runs(g) {
    var L = g.list, out = [], i = 0;
    function cls(b) { return b.used || b.ls[0].stat ? "" : b.k === "p" || b.q ? "p" : b.k === "sub" ? "s" : ""; }
    function ok(b) { return cls(b) && b.ls.length <= 3 && b.t.length <= 170 && !(cls(b) === "s" && b.t.split(" ").length > 9); }
    function near(a, b, f) {
      var la = a.ls[a.ls.length - 1], lb = b.ls[0], z = Math.max(la.size, lb.size), gap = lb.y - (la.y + la.h);
      return Math.abs(a.s - b.s) <= 0.16 * Math.max(a.s, b.s) && Math.abs(b.x0 - f.x0) <= z * 1.8 && gap > -z * 0.3 && gap <= z * 3.4;
    }
    while (i < L.length) {
      var j = i + 1;
      if (ok(L[i])) while (j < L.length && ok(L[j]) && cls(L[j]) === cls(L[i]) && near(L[j - 1], L[j], L[i])) j++;
      var m = L.slice(i, j), nb = m.filter(function (b) { return b.ls[0].bul || b.ls[0].num; }).length;
      var alt = m.some(function (b) { return b.q; }) && m.some(function (b) { return !b.q; }) && m.every(function (b, k) { return !k || !b.q !== !m[k - 1].q; });   // title, text, title, text = cards
      if (!alt && (m.length >= 3 || (m.length === 2 && nb === 2))) {
        var its = [].concat.apply([], m.map(function (b) { return listOf(b) || [b.t]; })), s = 0;
        m.forEach(function (b) { s += b.s; });
        out.push({ ls: [].concat.apply([], m.map(function (b) { return b.ls; })), x0: Math.min.apply(null, m.map(function (b) { return b.x0; })),
          x1: Math.max.apply(null, m.map(function (b) { return b.x1; })), s: s / m.length, k: "list", items: its, t: its.join(" "), sh: m[0].sh, pdf1: m[0].pdf1 });
      } else [].push.apply(out, m);
      i = j;
    }
    g.list = out;
  }
  /* a row of columns that look alike = cards (points, features, questions). Several differently-labelled
     columns in a row (Persona | Pain points | Opportunity) = panels, each read on its own. */
  function unitsOf(groups) {
    var U = [], i = 0, rows = [];
    groups = groups.filter(function (g) { return g.list.some(function (b) { return !b.used; }); });
    while (i < groups.length) {
      var f = groups[i], j = i + 1;
      while (j < groups.length && Math.abs(groups[j].y - f.y) <= f.s * 2.5 && groups[j].x > groups[j - 1].x) j++;
      rows.push(groups.slice(i, j)); i = j;
    }
    /* a row of titles over a row of texts, column for column = cards whose boxes split them apart */
    function lineUp(A, B) {
      if (A.length < 2 || A.length !== B.length || cardRow(A)) return false;
      /* titles look different from their texts (bigger, or a heading kind); a table's rows look alike */
      var ta = A.map(function (g) { return live(g)[0]; }), tb = B.map(function (g) { return live(g)[0]; });
      if (ta.some(function (b, k) { return !b || !tb[k] || !(b.s >= tb[k].s * 1.1 || (b.k !== tb[k].k && b.k !== "p")); })) return false;
      var z = A[0].s, gap = Math.min.apply(null, B.map(function (g) { return g.y; })) - Math.max.apply(null, A.map(function (g) { return g.y1; }));
      return gap > -z && gap < z * 6 && A.every(function (g, k) { return live(g).length <= 2 && live(B[k]).length <= 2 && Math.abs(g.x - B[k].x) < z * 2; });
    }
    for (var r = 0; r < rows.length; r++) {
      var R = rows[r];
      if (rows[r + 1] && lineUp(R, rows[r + 1])) {
        var M = R.map(function (g, k) { var b = rows[r + 1][k]; return { y: g.y, x: Math.min(g.x, b.x), x1: Math.max(g.x1, b.x1), y1: b.y1, s: g.s, list: g.list.concat(b.list) }; });
        if (cardRow(M)) { U.push({ row: M }); r++; continue; }
      }
      if (R.length >= 2 && cardRow(R)) U.push({ row: R }); else R.forEach(function (g) { U.push({ g: g }); });
    }
    return U;
  }
  function live(g) { return g.list.filter(function (b) { return !b.used; }); }
  function cardRow(R) {
    var f = R.map(function (g) { return live(g)[0]; });
    if (f.some(function (b) { return !b || b.ls[0].sec || (b.k === "h" && b.s >= 1.55); })) return false;
    var fs = f.map(function (b) { return b.s; });
    if (Math.max.apply(null, fs) > Math.min.apply(null, fs) * 1.3) return false;
    var ws = R.map(function (g) { return g.x1 - g.x; }), multi = R.filter(function (g) { var n = live(g); return n.length >= 2 || (n[0] && n[0].ls.length >= 2); }).length;
    return Math.max.apply(null, ws) <= Math.min.apply(null, ws) * 2.6 && multi >= Math.ceil(R.length / 2) &&
      R.every(function (g) { var n = 0; live(g).forEach(function (b) { n += b.t.length; }); return n <= 420 && g.list.length <= 6; });
  }
  function lblOf(g) { var b = live(g)[0]; return b && b.t.split(" ").length <= 7 && b.k !== "list" && !(b.k === "p" && b.ls.length > 1) ? b : null; }
  function panels(R) {
    var ks = {};
    R.forEach(function (g) { var b = lblOf(g); if (!b) return; var k = slotOf(b.t) || (b.k !== "p" ? classify(b.t) : null); if (k) ks[k] = 1; });
    return Object.keys(ks).length >= 2;
  }
  function cardItem(g) {
    var L = live(g), n = "";
    while (L.length > 1 && (L[0].k === "eb" || L[0].k === "lbl") && L[0].t.split(" ").length <= 4) { if (!n) n = L[0].t; L = L.slice(1); }
    if (!L.length) return null;
    return { n: norm(n.replace(/^\d{1,2}\s*[-–—.:]?\s*/, "")), t: L[0].t, d: L.slice(1).map(function (b) { return b.t; }).join(" ") };
  }
  var SEC = [
    ["overview", /\b(overview|about (?:the |this )?(?:project|app|product)|introduction|intro|summary|the project|project brief|the brief|brief|context|background|tl;?dr|at a glance)\b/],
    ["hmw", /\b(how might we|hmw)\b/],
    ["process", /\b(design process|design thinking|process|methodology|double diamond|approach)\b/],
    ["problem", /\b(problems?|challenges?|pain ?points?|the issue|opportunit(?:y|ies)|why it matters)\b/],
    ["research", /\b(research|discovery|interviews?|surveys?|competit\w*|market|analysis|insights?|findings?|user needs|empath\w*|audit|understand\w*)\b/],
    ["persona", /\b(personas?|meet [a-z]+|target (?:users?|audience)|user profiles?|who it'?s for|audience)\b/],
    ["solution", /\b(solutions?|the idea|the concept|core concept|how it works|features?|ideation|ideate)\b/],
    ["flow", /\b(information architecture|user flows?|task flows?|flows?|journey|site ?map|wireframes?|sketch\w*|ia)\b/],
    ["decisions", /\b(decisions?|principles?|rationale|why we|what changed)\b/],
    ["ds", /\b(design system|style ?guide|typography|colou?r (?:palette|system|scheme|styles?)|colou?rs|iconography|ui kit|spacing|components)\b/],
    ["screens", /\b(final (?:designs?|ui|screens?|product)|ui design|screens|screen\s*\d+|visual design|high[- ]?fidelity|hi-?fi|mock-?ups?|prototypes?|the app|interface|branding)\b/],
    ["tradeoffs", /\b(trade-?offs?|constraints?|limitations?|compromises?)\b/],
    ["impact", /\b(impact|results?|outcomes?|metrics?|success|kpis?|the numbers|validation|usability test\w*)\b/],
    ["learnings", /\b(learnings?|takeaways?|reflections?|lessons?|what i learn\w*|next steps|conclusion|future|retrospective)\b/]
  ];
  function classify(t) {
    var s = String(t).toLowerCase(), best = null, at = 1e9;
    SEC.forEach(function (e) { var m = e[1].exec(s); if (m && m.index < at) { at = m.index; best = e[0]; } });
    if (best === "ds" && SEC[10][1].test(s)) best = "screens";
    return best;
  }
  /* labels inside a section that say what the next list is */
  var SLOT = [
    ["pains", /^(?:key |main |user |top |common |the )?(?:pain ?points?|pains|frustrations?|struggles?)(?: (?:&|and) (?:frustrations?|challenges?))?$|^(?:key |main |user |top |common )(?:problems?|challenges?|issues)$|questions? .*(?:don['’]?t|do not|can['’]?t|cannot) answer|^what['’]?s (?:wrong|broken)/i],
    ["goals", /^(?:core |key |user['’]?s? )?(?:goals?|needs|motivations?|wants|objectives)$/i],
    ["persona", /^(?:user |primary |secondary |target )?personas?$|^meet the users?$/i],
    ["hmw", /^(?:how might we|hmw)\b/i],
    ["insight", /^(?:key |design |the |main )?(?:insights?|opportunit(?:y|ies)|key finding|aha moment)$|^the gap$|^research note$/i],
    ["features", /^(?:core |key |main )?features?$|^core solutions?$|^what i (?:designed|built|made)$|^key screens$/i],
    ["decisions", /^(?:key |design |main )?decisions?$/i],
    ["tradeoffs", /^(?:the )?trade-?offs?$|^compromises?$|^what (?:i|we) gave up$/i],
    ["fixes", /^(?:my |the )?(?:fix(?:es)?|mitigations?)$|^how i (?:handled|fixed) (?:it|them)$/i],
    ["learnings", /^(?:key )?(?:learnings?|takeaways?|lessons?(?: learned| learnt)?|reflections?|what i learn\w*)$/i],
    ["metrics", /^(?:results?|impact|metrics?|targets?|outcomes?|success metrics|kpis?)$/i],
    ["flow", /^(?:core |main )?(?:user |task )?flows?$/i]
  ];
  function slotOf(t) {
    t = norm(String(t).replace(/[:.…!]+$/, "").replace(/^\d{1,2}\s+/, ""));
    if (t.split(" ").length > 8) return null;
    for (var i = 0; i < SLOT.length; i++) if (SLOT[i][1].test(t)) return SLOT[i][0];
    return null;
  }
  var BUL = /^\s*(?:[•●○◦▪▫■□‣⁃∙·*✓✔✗✘→›»➜➔@®©°]\s*|(?:[–—-]|\(?\d{1,2}[.)]|[eo](?=\s+[A-Z]))\s+)/;
  var TAGROW = /^(?:[^·•|]{2,32}?\s+[·•|\-–—+]\s+){2,}[^·•|]{2,32}$/;
  function listOf(b) {
    var ls = b.ls, nb = ls.filter(function (l) { return l.bul || l.num; }).length;
    if (nb >= 2) {
      var its = [];
      ls.forEach(function (l) { if (l.bul || l.num || !its.length) its.push(l.t); else its[its.length - 1] += " " + l.t; });
      return its.map(norm).filter(Boolean);
    }
    if (ls.length >= 3) {
      var mw = Math.max.apply(null, ls.map(function (l) { return l.w; }));
      var short = ls.slice(0, -1).filter(function (l) { return l.w < mw * 0.7; }).length;
      if (short >= (ls.length - 1) * 0.6) return ls.map(function (l) { return norm(l.t.replace(BUL, "")); }).filter(Boolean);
    }
    return null;
  }
  /* Numbered or big headings (and eyebrows) start sections; small labels that name a list ("Pain points",
     "Key decisions", "My fix") route what follows into that slot of the section. */
  function sectionize(units) {
    var secs = [], cur, open = null, pend = null, slot = null, hdr = [];
    function sec(k, t, minor) { var s = { key: k, title: t, st: "", paras: [], items: [], minor: minor, sl: {} }; secs.push(s); open = pend = null; slot = null; hdr = []; return s; }
    /* labels standing alone over a column (a table header row: Key decisions | Trade-off | My fix) route
       every block below them in that column, until a new section or a big gap */
    function hdrFor(b, bottom) {
      if (!b || !hdr.length) return null;
      var z = b.ls[0].size, top = b.ls[0].y, best = null;
      if (b.sh !== hdr[0].sh || top - hdr.last > z * 12) { hdr = []; return null; }
      hdr.forEach(function (h) { if (h.x <= b.x0 + z * 1.5 && (!best || h.x > best.x)) best = h; });
      if (best) hdr.last = Math.max(hdr.last, bottom || top);
      return best ? best.slot : null;
    }
    function addHdr(b, sl) {
      var y = b.ls[0].y, z = b.ls[0].size, bot = y + b.ls[0].h;
      if (!hdr.length || hdr[0].sh !== b.sh || Math.abs(hdr[0].y - y) > z * 1.5) { hdr = []; hdr.last = bot; }
      hdr.push({ slot: sl, x: b.x0, y: y, sh: b.sh }); hdr.last = Math.max(hdr.last, bot);
    }
    cur = sec("intro", "", false);
    function dst() { return slot ? (cur.sl[slot] || (cur.sl[slot] = { paras: [], items: [] })) : cur; }
    function put(x) { if (pend && !x.n) x.n = pend; pend = null; dst().items.push(x); }
    function block(b, inPanel) {
      if (b.used) return false;
      var t = norm(b.t), wds = t.split(" ").length, l0 = b.ls[0];
      if (!t) return false;
      if (l0.stat) { (cur.sl.stats || (cur.sl.stats = { paras: [], items: [] })).items.push({ t: t, d: "" }); return false; }
      var big = (b.k === "h" || b.k === "sub") && b.s >= 1.55, caps = !/[a-z]/.test(t) && /[A-Z]{3}/.test(t);
      var headline = b.s >= 1.55 && wds >= 4 && b.k !== "list" && (/[.!?]$/.test(t) || wds > 5);
      var labelish = (b.k !== "p" && b.k !== "list") || (b.ls.length === 1 && (caps || /:$/.test(t)));
      var k = !headline && wds <= (b.k === "h" ? 5 : 8) ? classify(t) : null, sl = labelish && !headline ? slotOf(t) : null;
      if (l0.sec && wds <= 9 && (caps || b.k === "eb" || b.k === "h" || (b.k === "sub" && wds <= 5))) { cur = sec(k || "misc", t, false); return false; }
      if (sl && !big) { slot = sl; open = pend = null; return true; }
      if (b.th && !inPanel) { slot = "x"; open = pend = null; return true; }   // a column header that names nothing on the template
      var may = big || b.k === "eb" || inPanel || cur.key === "intro" || cur.key === "misc" || (cur.minor && cur.key !== "process" && cur.key !== "flow");
      /* a screens / design-system section is mostly UI copy: only a numbered or big heading that names a section ends it */
      var sticky = (cur.key === "screens" || cur.key === "ds") && !cur.minor;
      if (sticky && !(big && k)) { if (b.k === "h" && wds > 6 && !cur.st) cur.st = t; else if (b.k === "p" && t.length >= 40 && prose(t) && /[.!?]$/.test(t) && cur.paras.length < 2) cur.paras.push(t); return false; }
      if (k && (big || b.k === "eb" || (may && ((b.k === "h" && wds <= 6) || b.k === "lbl" || (b.k === "sub" && wds <= 4))))) { cur = sec(k, t, !(big || b.k === "eb")); return false; }
      if (big && wds <= 6 && !headline) { cur = sec("misc", t, false); return false; }
      if ((b.k === "h" && wds > 6) || headline) {
        if (!slot && !cur.st && !cur.paras.length && !cur.items.length) cur.st = t; else dst().paras.push(t);
        open = null; return false;
      }
      if (b.k === "eb" || b.k === "lbl") { open = null; pend = wds <= 3 ? cap1(t.replace(/^\d{1,2}\s*[·.\-–—:)]?\s*/, "").toLowerCase()) : null; return false; }
      if (b.k === "sub" || b.k === "h") { open = { t: t, d: "" }; put(open); return false; }
      if (b.k === "list") { b.items.forEach(function (x) { put({ t: x, d: "" }); }); open = null; return false; }
      var its = listOf(b);
      if (its) { its.forEach(function (x) { put({ t: x, d: "" }); }); open = null; return false; }
      if (l0.bul || l0.num) { put({ t: t, d: "" }); open = null; return false; }
      if (open && !open.d) { open.d = t; open = null; return false; }
      if (pend && t.length <= 160) { open = { t: t, d: "" }; put(open); return false; }
      if (TAGROW.test(t)) { open = null; return false; }
      dst().paras.push(t); open = null; return false;
    }
    units.forEach(function (u) {
      if (u.row) {
        var R = u.row, base = cur;
        if (panels(R)) {
          R.forEach(function (g) {
            cur = base; slot = null; open = pend = null;
            var f = lblOf(g), skip = null;
            if (f && f.k !== "p" && !slotOf(f.t) && !classify(f.t)) { slot = "x"; skip = f; }   // a panel with a label nothing maps to
            if (f && f.k !== "p" && slotOf(f.t)) addHdr(f, slotOf(f.t));   // panel labels on one row head their columns below too
            live(g).forEach(function (b) { if (b !== skip) block(b, true); });
          });
          cur = base; slot = null; open = pend = null;
          return;
        }
        var labs = R.map(function (g) { var b = lblOf(g); return b ? slotOf(b.t) : null; });
        var cs = labs[0] && labs.every(function (x) { return x === labs[0]; }) ? labs[0] : null;
        slot = hdrFor(live(R[0])[0], Math.max.apply(null, R.map(function (g) { return g.y1; }))) || cs; open = pend = null;
        R.forEach(function (g) { var it = cardItem(g); if (it) put(it); });
        slot = null; open = pend = null;
        return;
      }
      var L = live(u.g);
      slot = hdrFor(L[0], u.g.y1); open = pend = null;
      L.forEach(function (b) { if (block(b, false)) addHdr(b, slot); });
      slot = null;
    });
    return secs;
  }

  /* ------------------------------------------------- pieces for the frames */
  var MK = [
    ["role", /^(?:my\s+)?roles?$|^name\s*(?:&|and)\s*role$|^position$|^responsibilit(?:y|ies)$/i],
    ["timeline", /^(?:timeline|duration|time ?frame|project duration|year|date|when|period|length)$/i],
    ["tools", /^(?:tools?(?: used)?|software|stack|tech stack|design tools)$/i],
    ["platform", /^(?:platforms?|devices?|channels?)$/i],
    ["team", /^(?:team|collaborators?|team size)$/i],
    ["type", /^(?:type|project type)$/i],
    ["cat", /^(?:category|industry|domain|sector)$/i],
    ["scope", /^(?:scope|deliverables?|focus|services|what i did|disciplines?)$/i],
    ["skip", /^(?:designer|client|company|status|author|made by)$/i]
  ];
  function mkey(t) { t = norm(String(t).replace(/\s*[:：]\s*$/, "")); for (var i = 0; i < MK.length; i++) if (MK[i][1].test(t)) return MK[i][0]; return null; }
  var MINL = /^(my role|role|timeline|duration|year|date|tools used|tools|software|platforms?|team|type|project type|category|industry|scope|deliverables)\s*[:|–—-]\s*(.{2,90})$/i;
  var ROLE = /\b(designer|lead|researcher|manager|developer|engineer|strategist|owner|founder|writer|director|intern|consultant)\b/i;
  function metaOf(lines) {
    var M = {};
    function put(k, v) { if (k && k !== "skip" && !M[k] && v) M[k] = norm(v); }
    function isLbl(n) { return !!mkey(n.t) || MINL.test(n.t); }
    lines.forEach(function (l) {
      if (l.used) return;
      var m = MINL.exec(l.t); if (m) { put(mkey(m[1]), m[2]); l.used = true; return; }
      var k = mkey(l.t); if (!k || M[k]) return;
      /* the value sits to the right on the same row, else under the label (up to 2 lines) */
      var row = lines.filter(function (n) {
        return n !== l && !n.used && n.sh === l.sh && n.x > l.x + l.w * 0.9 && n.x - (l.x + l.w) < l.size * 22 &&
          Math.abs((n.y + n.h / 2) - (l.y + l.h / 2)) < Math.max(n.h, l.h) * 0.6 && !isLbl(n);
      }).sort(function (a, b) { return a.x - b.x; })[0];
      var vals = row ? [row] : [], cur = l;
      for (var g = 0; !row && g < 2; g++) {
        var nx = lines.filter(function (n) {
          return n !== l && vals.indexOf(n) < 0 && !n.used && n.sh === l.sh && n.y > cur.y + cur.h * 0.5 && n.y - (cur.y + cur.h) < l.size * (g ? 1.6 : 3) &&
            (Math.min(n.x + n.w, l.x + Math.max(l.w, cur.w)) - Math.max(n.x, l.x) > 0 || Math.abs(n.x - l.x) < l.size * 1.5) && !isLbl(n);
        }).sort(function (a, b) { return a.y - b.y; })[0];
        if (!nx) break;
        vals.push(nx); cur = nx;
        if (k !== "role" && k !== "scope" && k !== "cat" && k !== "type") break;
      }
      if (!vals.length || vals[0].t.length > 90) return;
      l.used = true; vals.forEach(function (v) { v.used = true; });
      var v = vals.map(function (x) { return x.t; });
      if (k === "role") { var d = v.filter(function (x) { return ROLE.test(x); })[0]; v = [d || v[v.length - 1]]; if (!d && /^[A-Z][a-z]+ [A-Z][a-z]+$/.test(v[0])) return; }
      put(k, v.join(k === "scope" || k === "cat" || k === "type" ? " \u00b7 " : " "));
    });
    return M;
  }
  var TOOLS = ["Figma", "FigJam", "Sketch", "Adobe XD", "Photoshop", "Illustrator", "After Effects", "ProtoPie", "Principle", "Framer", "Miro", "Notion", "Maze", "Jira", "Webflow", "Spline", "Blender", "Zeplin", "Lottie", "Midjourney", "ChatGPT", "Claude", "Whimsical", "Hotjar", "Useberry", "Google Analytics", "Optimal Workshop", "Lookback", "Rive"];
  var IND = [["Fintech", /\b(fintech|finance|financial|banking|bank|payments?|budget\w*|expenses?|wallet|money)\b/gi], ["Crypto", /\b(crypto\w*|bitcoin|blockchain|web3|tokens?)\b/gi],
    ["Health", /\b(health\w*|medical|doctors?|patients?|clinic|fitness|wellness|therapy)\b/gi], ["E-commerce", /\b(e-?commerce|shopping|retail|checkout|cart)\b/gi],
    ["Travel", /\b(travel|trips?|flights?|hotels?)\b/gi], ["Food & delivery", /\b(food|restaurants?|delivery|recipes?|meals?)\b/gi],
    ["Education", /\b(education|edtech|learning|students?|courses?|teachers?)\b/gi], ["Recruitment", /\b(jobs?|hiring|recruit\w*|candidates?|careers?)\b/gi],
    ["Automotive", /\b(cars?|vehicles?|bikes?|motorcycles?|automotive|mechanics?)\b/gi], ["Social", /\b(social|community|friends|messaging)\b/gi],
    ["Productivity", /\b(productivity|to-?dos?|calendar|workflow)\b/gi], ["Real estate", /\b(real estate|propert(?:y|ies)|apartments?)\b/gi], ["Music", /\b(music|songs?|playlists?|podcasts?)\b/gi]];
  function td(i) {
    var t = norm(i.t), d = norm(i.d);
    if (!d && t.length > 80) { var m = /^(.{6,70}?)(?:[:—–]\s+|\.\s+)(.{8,})$/.exec(t); if (m) { t = m[1]; d = m[2]; } }
    return { n: i.n || "", t: clip(t, 80), d: clip(d, 170) };
  }
  function goodItems(its) { return (its || []).filter(function (i) { return norm(i.t) && /[a-z]{2}/i.test(i.t) && !(i.t.split(" ").length <= 4 && slotOf(i.t)) && !/how might we|^hmw\b|(\.\.\.|…)$/i.test(norm(i.t)); }); }
  function toItems(items, rest, max) {
    var its = goodItems(items);
    if (its.length < 2) {
      var r = (rest || []).filter(Boolean);
      if (r.length >= 2) its = r.map(function (p) { return { t: p, d: "" }; });
      else if (r.length === 1) { var ss = sentences(r[0]); if (ss.length >= 2) its = ss.map(function (s) { return { t: s, d: "" }; }); }
    }
    return its.slice(0, max).map(td);
  }
  var STOPW = /\b(the|a|an|to|and|for|of|in|is|are|was|were|with|on|that|it|you|we|i|they|their|our|your|be|so|but|who|which|when|how|why|what|from|by|at|as|this|without|into|than|not|no|can|could|would|should|will|has|have|had|do|does|its|my|he|she|his|her)\b/i;
  function prose(s) { var w = norm(s).split(" "); return w.length >= 5 && STOPW.test(s) && w.filter(function (x) { return /^[A-Z]/.test(x); }).length <= w.length * 0.5; }
  function headLead(s) {
    if (!s) return { h: "", lead: "", rest: [] };
    var hd = s.st, ps = s.paras.slice(), lead = "";
    var fi = -1; for (var li = 0; li < ps.length; li++) if (ps[li].length >= 40 && prose(ps[li])) { fi = li; break; }
    if (fi >= 0) {
      var ss = sentences(ps[fi]);
      if (!hd && ss.length > 1 && ss[0].length <= 110) { hd = ss[0].replace(/\.$/, ""); ss = ss.slice(1); }
      lead = ss.join(" "); ps.splice(fi, 1);
    }
    if (lead.length > 260) { var sl = sentences(lead), o = ""; sl.forEach(function (x) { if ((o + " " + x).length <= 260) o = norm(o + " " + x); }); lead = o || clip(lead, 260); }
    return { h: hd ? clip(hd, 110) : "", lead: lead, rest: ps };
  }
  var METH = [
    ["Interviews", /\binterview\w*/i, /\b(\d+\+?)\s*(?:user |in-depth |1:1 |one-on-one )?(?:interviews?|participants|users|people)\b/i],
    ["Survey", /\bsurvey\w*|questionnaire/i, /\b(\d+\+?)\s*(?:survey )?(?:responses|respondents|replies|participants|people)\b/i],
    ["Competitors", /\bcompetit\w*|benchmark\w*/i, /\b(\d+\+?)\s*(?:competitors?|competing apps|apps|products|platforms)\b/i],
    ["Testing", /\busability|user test\w*|prototype test\w*/i, /\b(\d+\+?)\s*(?:rounds?|sessions|usability tests?|testers|participants)\b/i],
    ["Analytics", /\banalytics|heatmaps?/i, null],
    ["Card sorting", /\bcard sort/i, null],
    ["Diary study", /\bdiary stud/i, null]
  ];
  function methodsOf(txt, extra) {
    var ss = sentences(txt), xs = sentences(extra || ""), out = [];
    METH.forEach(function (m) {
      if (out.length >= 4) return;
      var s = ss.filter(function (x) { return m[1].test(x); })[0], c = null;
      if (m[2]) { if (s) c = m[2].exec(s); if (!c) xs.concat(ss).some(function (x) { c = m[2].exec(x); return !!c; }); }
      if (!s && !c) return;
      out.push({ n: m[0], v: c ? norm(c[0]) : "", d: s ? clip(s, 140) : "" });
    });
    return out;
  }
  var MV = /([+\-−↑↓]?\s?\d+(?:[.,]\d+)?\s?%|\d+(?:[.,]\d+)?\s?[x×](?![a-z])|\d(?:[.,]\d)?\s?\/\s?(?:5|10)\b|\d(?:[.,]\d)?\s?★|[+\-−]\d+(?:[.,]\d+)?\s?(?:pts?|points|s|sec|mins?)\b)/i;
  function metricsOf(texts, strict) {
    var out = [], seen = {};
    texts.forEach(function (tx) {
      sentences(tx).forEach(function (s) {
        if (out.length >= 4) return;
        var m = MV.exec(s); if (!m) return;
        if (strict && !/improv|increas|reduc|decreas|faster|grew|growth|boost|drop|lift|rais|fewer|higher|lower|cut|rating|score|satisf/i.test(s)) return;
        var v = m[1].replace(/\s+/g, "").replace(/^-/, "\u2212").replace(/^↑/, "+").replace(/^↓/, "\u2212");
        if (/^\d/.test(v) && /%/.test(v)) {
          if (/↓|reduc|decreas|drop|fewer|less|lower|\bcut/i.test(s)) v = "\u2212" + v;
          else if (/↑|increas|improv|grew|growth|boost|rais|more|higher|lift/i.test(s)) v = "+" + v;
        }
        var l = norm(s.replace(m[0], " ").replace(/\s+([,.;:])/g, "$1")).replace(/^[\s,.;:–—-]+|[\s,;:–—.-]+$/g, "");
        var key = v + "|" + l.slice(0, 20); if (seen[key] || !l) return; seen[key] = 1;
        var km = /(conversion|retention|completion|task (?:time|success)|time on task|satisfaction|nps|sus|rating|errors?|drop-?offs?|engagement|bookings?|sign-?ups?|downloads|onboarding|checkout|search time|support tickets|accuracy|speed|adoption|usage|revenue|clicks?|abandonment|time)/i.exec(s);
        out.push({ k: km ? cap1(km[1].toLowerCase()) : "Result", v: v, l: clip(cap1(l), 80) });
      });
    });
    return out;
  }
  /* personas: "Arjun K., 23 · Bengaluru", "Name: Umer / Age: 23 / Work: Mechanic", or a name under a "Persona" label;
     then Goals / Needs and Pain points lists and a quote, until the next big heading or another column far off */
  var PGOAL = /^(?:core |key |user['’]?s? )?(goals?|needs|motivations?|wants|objectives|jobs? to be done|jtbd)\b\s*:?\s*(.*)$/i;
  var PPAIN = /^(?:key |main )?(pain ?points?(?: (?:&|and) frustrations?)?|pains|frustrations?|challenges|struggles|fears|problems|blockers)\b\s*:?\s*(.*)$/i;
  var PSKIP = /^(bio|about|background|interests|hobbies|personality|behaviou?rs?|tech(?:nology)? use|devices|brands|influences|education|income|family|the gap|insight|summary|scenario|context)\b\s*:?\s*$/i;
  var PKV = /^(name|age|work|job|occupation|profession|role|location|city|lives in|from|status|education|income)\s*[:：\-–]\s*(.+)$/i;
  var QUOTE = /^['‘’“"„«`]/;
  function personasOf(bl) {
    var out = [], cur = null, mode = null, after = 0;
    var NAME = /^(?:meet\s+)?([A-Z][a-z]+(?:\s[A-Z][a-z]*\.?)?)\s*[,·|–—\-(]\s*(\d{2})\b\)?\s*[,·|–—\-]?\s*(.{0,60})$/;
    function start(name, age, b) {
      if (out.length >= 2) { cur = null; return null; }
      var ll = b.ls[b.ls.length - 1];
      cur = { name: name, age: age || "", meta: "", job: "", city: "", quote: "", goals: [], pains: [], x0: b.x0, x1: b.x1, y1: ll.y + ll.h, sh: b.sh, z: Math.max(b.ls[0].size, ll.size), n: 0 };
      out.push(cur); mode = null; b.used = true; after = 0; return cur;
    }
    function ageMeta(t) {   // "29 · Product Designer · Austin"
      var a = /^(\d{2})\s*(?:y\/?o|yrs?|years? old)?\s*[·,|•–—-]\s*(.{3,60})$/.exec(norm(t)); if (!a || !cur) return false;
      cur.age = a[1]; var p = a[2].split(/\s*[·,|•]\s*/);
      if (p.length > 1 && /^[A-Z][a-z]+(?: [A-Z][a-z]+)?$/.test(p[p.length - 1])) cur.city = p.pop();
      cur.job = clip(p.join(" \u00b7 "), 36); return true;
    }
    function kv(t) {
      var q = PKV.exec(t); if (!q || !cur) return false;
      var k = q[1].toLowerCase(), v = norm(q[2]);
      if (k === "name") { if (!cur.name) cur.name = cap1(v); }
      else if (k === "age") { var a = /\d{2}/.exec(v); if (a) cur.age = a[0]; }
      else if (/work|job|occupation|profession|role/.test(k)) cur.job = cur.job || clip(v, 32);
      else if (/location|city|lives|from/.test(k)) cur.city = cur.city || clip(v, 24);
      return true;
    }
    function add(src, b) {
      var its = b ? (listOf(b) || (b.items) || sentences(b.t)) : [].concat.apply([], src.split(/\s*[;•·]\s*|,\s+(?=[A-Z])/).map(sentences));
      its.forEach(function (x) {
        x = norm(String(x).replace(BUL, ""));
        if (QUOTE.test(x) && x.length >= 12) { if (!cur.quote) cur.quote = clip(x.replace(/^['‘’“"„«`\s]+|['’”"»`\s.!]+$/g, ""), 160); return; }
        if (x && mode && mode !== "skip" && cur[mode].length < 4) cur[mode].push(clip(x, 90));
      });
    }
    var QRX = /^['‘’“"„«`\s]+|['’”"»`\s.!]+$/g, ONLY = /^[A-Z][a-z]+(?:\s[A-Z][a-z]*\.?)?$/;
    function grow(b) { cur.x0 = Math.min(cur.x0, b.x0); cur.x1 = Math.max(cur.x1, b.x1); var ll = b.ls[b.ls.length - 1]; cur.y1 = Math.max(cur.y1, ll.y + ll.h); b.used = true; }
    function nameOnly(l0, b) { return b.ls.length <= 4 && ONLY.test(l0) && !classify(l0) && !slotOf(l0) && !PSKIP.test(l0) && !PGOAL.test(l0) && !PPAIN.test(l0); }
    bl.forEach(function (b) {
      if (b.used) return;
      var t = b.t, l0 = b.ls[0].t;
      if (slotOf(t) === "persona" && b.k !== "p") { after = 1; cur = null; return; }
      if (after && ++after > 8) after = 0;
      var m = NAME.exec(l0);
      if (m && l0.length <= 90) {
        if (!start(m[1], m[2], b)) return;
        var mt = norm(m[3]); if (mt.length > 30) mt = norm(mt.split(/[,.;]/)[0]).split(" ").slice(0, 3).join(" ");
        cur.city = mt;
        var rest = norm(b.ls.slice(1).map(function (l) { return l.t; }).join(" "));
        if (rest.length > 20) cur.job = clip(rest.split(/[,.;]/)[0], 32);
        return;
      }
      if (/^name\s*[:：]/i.test(l0)) { if (!start("", "", b)) return; b.ls.forEach(function (l) { kv(l.t); }); return; }
      if (after && !cur && b.ls.length <= 2 && nameOnly(l0, b)) {
        if (!start(l0, "", b)) return;
        if (b.ls[1] && !ageMeta(b.ls[1].t)) cur.job = clip(b.ls[1].t, 40);
        return;
      }
      if (!cur && after && (PGOAL.test(t) || PPAIN.test(t) || /^(bio|about)\b/i.test(t))) start("", "", b);
      if (!cur) return;
      var z = cur.z;
      /* the persona ends at the next section heading, another page or a big gap under it */
      if (b.sh !== cur.sh || ++cur.n > 24 || b.ls[0].y - cur.y1 > z * 10 ||
        (b.k === "h" && b.s >= 1.4 && !QUOTE.test(t) && !ONLY.test(l0)) || (b.k === "eb" && classify(t) && classify(t) !== "persona")) { cur = null; mode = null; return; }
      if (!cur.name && nameOnly(l0, b)) { cur.name = l0; grow(b); mode = null; if (b.ls[1]) ageMeta(b.ls.slice(1).map(function (l) { return l.t; }).join(" ")); return; }
      if (!cur.age && ageMeta(t)) { grow(b); mode = null; return; }
      /* a column well away from the card is somebody else's content (the problem's pain points next to it) */
      if (b.x0 > cur.x1 + z * 6 || b.x1 < cur.x0 - z * 6) return;
      var kvs = 0; b.ls.forEach(function (l) { if (kv(l.t)) kvs++; });
      if (kvs && kvs >= b.ls.length - 1) { grow(b); return; }
      var g = PGOAL.exec(t), pn = PPAIN.exec(t);
      if (g && (!g[2] || /^[^:]{0,24}:/.test(t))) { mode = "goals"; if (g[2]) add(g[2]); grow(b); return; }
      if (pn && (!pn[2] || /^[^:]{0,40}:/.test(t))) { mode = "pains"; if (pn[2]) add(pn[2]); grow(b); return; }
      if (PSKIP.test(t)) { mode = /^bio|^about/i.test(t) ? "bio" : "skip"; grow(b); return; }
      if (QUOTE.test(t) && t.length >= 12) { if (!cur.quote) cur.quote = clip(t.replace(QRX, ""), 160); grow(b); return; }
      if (mode === "bio") { if (!cur.name) { var nm = /^([A-Z][a-z]+)\s+(?:is|was|has|works|lives)\b/.exec(t); if (nm) cur.name = nm[1]; } grow(b); return; }
      if (mode === "skip") { grow(b); return; }
      if (mode) { add(null, b); grow(b); return; }
      var took = false, gi = /\b(goals?|needs?)\s*:\s*([^.]+\.?)/i.exec(t), pi = /\b(pain ?points?|frustrations?)\s*:\s*([^.]+\.?)/i.exec(t);
      if (gi) { mode = "goals"; add(gi[2]); mode = null; took = true; }
      if (pi) { mode = "pains"; add(pi[2]); mode = null; took = true; }
      sentences(t).forEach(function (x) { if (QUOTE.test(x) && x.length >= 12 && !cur.quote) { cur.quote = clip(x.replace(QRX, ""), 160); took = true; } });
      if (!cur.job && t.length > 20 && !took) { cur.job = clip(t.split(/[,.;]/)[0], 32); took = true; }
      else if (!cur.city && /^[A-Z][a-z]+(?:[ ,]+[A-Z][a-z]+)?$/.test(t) && !took) { cur.city = t; took = true; }
      if (took) grow(b);
    });
    out.forEach(function (p) { p.meta = [p.job, p.city].filter(Boolean).join(" \u00b7 "); ["job", "city", "x0", "x1", "y1", "sh", "z", "n"].forEach(function (k) { delete p[k]; }); });
    return out.filter(function (p) { return p.goals.length || p.pains.length || p.quote; });
  }
  function split2(s) {
    s = norm(s); if (!s) return ["", ""];
    var ss = sentences(s); if (ss.length === 2 && ss[0].length >= 8 && ss[1].length >= 6) return [ss[0], ss[1]];
    var i = s.indexOf(", ");
    if (i >= 8 && i <= s.length - 8) return [s.slice(0, i + 1), s.slice(i + 2)];
    var m = /^(.{8,}?)\s+([—–-])\s+(.{6,})$/.exec(s); if (m) return [m[1] + " " + m[2], m[3]];
    m = /^(.{8,}?):\s+(.{6,})$/.exec(s); if (m) return [m[1] + ":", m[2]];
    if (s.length > 52) {
      var w = s.split(" ");
      for (var j = Math.floor(w.length / 2); j < w.length - 2; j++) if (/^(and|so|to|that|for|with|without|while|because|but|by|from)$/i.test(w[j])) return [w.slice(0, j).join(" "), w.slice(j).join(" ")];
    }
    return [s, ""];
  }
  function hmwQ(x) {
    var rx = /^(?:how might we\.*|hmw\s*\d*|possible solution\s*\d*|idea\s*\d+|question\s*\d*)\s*[:\-–—.]?\s*/i;
    x = norm(x); for (var g = 0; g < 3 && rx.test(x); g++) x = norm(x.replace(rx, ""));
    if (!x) return "";
    if (/^(why|what|how|when|where|who|which|can|do|does|did|is|are|should|could|would|will)\b/i.test(x)) return cap1(x);
    return "How might we " + x.charAt(0).toLowerCase() + x.slice(1);
  }

  /* --------------------------------------------------------------- build */
  function build(R) {
    /* screens: reading order (row by row, left to right), no duplicates */
    var bySh = {};
    R.screens.forEach(function (s) { (bySh[s.sh] = bySh[s.sh] || []).push(s); });
    var scs = [];
    Object.keys(bySh).map(Number).sort(function (a, b) { return a - b; }).forEach(function (k) {
      var arr = bySh[k].sort(function (a, b) { return a.y - b.y; }), rows = [];
      arr.forEach(function (s) { var r = rows[rows.length - 1]; if (r && s.y < r.top + r.h * 0.5) r.list.push(s); else rows.push({ top: s.y, h: s.h, list: [s] }); });
      rows.forEach(function (r) { r.list.sort(function (a, b) { return a.x - b.x; }).forEach(function (s) { if (!scs.some(function (t) { return same(t, s); })) scs.push(s); }); });
    });
    var np = scs.filter(function (s) { return s.kind === "phone"; }).length, nw = scs.length - np;
    var kind = np >= 2 || np >= nw ? (np ? "phone" : nw ? "web" : null) : "web";

    /* text: drop running headers / footers / page numbers, clean every line, drop contents lists */
    var cnt = {};
    R.lines.forEach(function (l) { var k = l.t.toLowerCase(); (cnt[k] = cnt[k] || {})[l.sh] = 1; });
    var lines = R.lines.filter(function (l) {
      return !(kind === "web" && l.web) && !(R.sheets >= 3 && l.t.length < 80 && Object.keys(cnt[l.t.toLowerCase()]).length >= 3 && l.H && (l.y < l.H * 0.1 || l.y > l.H * 0.9)) &&
        !/^page\s*\d{1,3}(\s*(\/|of)\s*\d{1,3})?$/i.test(l.t) && !/^\d{1,3}\s*(\/|of)\s*\d{1,3}$/.test(l.t);
    }).map(function (l) { var c = {}; for (var k in l) c[k] = l[k]; c.r = l.t; return c; });
    lines.forEach(prep);
    stats(lines);
    lines = lines.filter(function (l) { return !l.used && /[a-z]{2}/i.test(l.t); });
    tocMark(lines);
    if (window.AK_CI_DBG) { window.AK_CI_DBG.toc = lines.filter(function (l) { return l.toc; }); window.AK_CI_DBG.all = lines; }
    lines = lines.filter(function (l) { return !l.toc; });
    var M = metaOf(lines), all = lines.map(function (l) { return l.t; }).join(" ");
    var byS = {};
    lines.forEach(function (l) { if (!l.used) (byS[l.sh] = byS[l.sh] || []).push(l); });
    var per = {}, bodies = {}, keys = Object.keys(byS).map(Number).sort(function (a, b) { return a - b; });
    keys.forEach(function (k) {
      per[k] = blocksOf(byS[k]);
      var flat = [].concat.apply([], per[k].map(function (g) { return g.list; }));
      if (flat.filter(function (b) { return b.t.length >= 30; }).length >= 2) bodies[k] = bodySize(flat);
    });
    /* sizes relative to each page's own body text, so a PDF page and a 2000px board compare */
    var bv = keys.filter(function (k) { return bodies[k]; }).map(function (k) { return bodies[k]; });
    var gb = bv.length ? med(bv) : bodySize([].concat.apply([], keys.map(function (k) { return [].concat.apply([], per[k].map(function (g) { return g.list; })); })));
    var bl = [];
    keys.forEach(function (k) { per[k].forEach(function (g) { g.list.forEach(function (b) { b.sh = k; b.pdf1 = b.ls[0].p1; b.s = b.s / (bodies[k] || gb); bl.push(b); }); }); });
    kinds(bl);

    /* name = the biggest short words on the first page with text; the promise = the next biggest line there */
    var name = "", tag = "";
    if (bl.length) {
      var sh0 = bl[0].sh, top = bl.filter(function (b) { return b.sh === sh0; });
      var nm = top.filter(function (b) {
        var w = b.t.split(" ").length;
        return w <= 3 && b.t.length <= 28 && b.s >= 1.4 && !b.ls[0].sec && !classify(b.t) && !slotOf(b.t) && !/case stud|portfolio|^by\b|designer|^ui\/?ux$/i.test(b.t);
      }).map(function (b) {
        var sc = b.s, n = (all.match(new RegExp("\\b" + b.t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "gi")) || []).length;
        if (/[.,!?;:]$/.test(b.t) || /^[a-z]/.test(b.t)) sc *= 0.4;   // a line of a headline, not a name
        if (n >= 2) sc *= 1.6;                                        // the product name comes back in the text
        return { b: b, sc: sc };
      }).sort(function (a, b) { return b.sc - a.sc; }).map(function (x) { return x.b; })[0];
      if (nm && (nm.s >= 2 || nm.pdf1)) {
        nm.used = true; name = nm.t;
        var tg = top.filter(function (b) {
          var w = b.t.split(" ").length;
          return b !== nm && !b.used && w >= 2 && w <= 18 && b.t.length <= 140 && b.s >= 1.12 && !b.ls[0].sec && !classify(b.t) && !/^(?:an?\s+)?(?:ui\/?ux|ux\/?ui|ux|ui|product)\s+(?:design\s+)?case study$/i.test(b.t);
        }).sort(function (a, b) { return b.s - a.s; })[0];
        if (tg) { tg.used = true; tag = cap1(tg.t.replace(/^(?:an?\s+)?(?:ui\/?ux|ux\/?ui|ux|ui|product)?\s*(?:design\s+)?case study (?:for|of|on|about)\s+/i, "")); }
        var sp = /^(.{2,40}?)\s+[—–\-|:]\s+(.{6,})$/.exec(name); if (sp) { name = sp[1]; if (!tag) tag = sp[2]; }
        if (!/[a-z]/.test(name)) {   /* "MOTOCARE" → the way the boards write it elsewhere ("MotoCare"), else Motocare */
          var bare = name.replace(/[^A-Za-z0-9]/g, ""), best = null, seen = {};
          if (bare.length >= 3) (all.match(new RegExp("\\b" + bare.split("").join("\\s?") + "\\b", "gi")) || []).forEach(function (x) { if (/[a-z]/.test(x) && /[A-Z]/.test(x)) seen[x] = (seen[x] || 0) + 1; });
          for (var x in seen) if (!best || seen[x] > seen[best]) best = x;
          name = best ? best.replace(/\s+/g, "") : name.charAt(0) + name.slice(1).toLowerCase();
        }
      }
    }
    /* labels side by side on one row (THEY ASK | ANSWERS | FEATURE) are table headers */
    bl.forEach(function (b) {
      if ((b.k !== "eb" && b.k !== "lbl") || b.t.split(" ").length > 5) return;
      var z = b.ls[0].size;
      b.th = bl.some(function (o) { return o !== b && o.sh === b.sh && (o.k === "eb" || o.k === "lbl") && Math.abs(o.ls[0].y - b.ls[0].y) < z * 0.6 && Math.abs(o.x0 - b.x0) > z * 4; }) ? 1 : 0;
    });
    var personas = personasOf(bl);
    keys.forEach(function (k) { per[k].forEach(runs); });
    var units = [];
    keys.forEach(function (k) { [].push.apply(units, unitsOf(per[k])); });
    var secs = sectionize(units), S = {};
    if (window.AK_CI_DBG) { window.AK_CI_DBG.bl = bl; window.AK_CI_DBG.secs = secs; }
    secs.forEach(function (s) {
      var k = s.key === "persona" ? "research" : s.key === "hmw" ? "problem" : s.key, t = S[k] || (S[k] = { title: s.title, st: "", paras: [], items: [], sl: {} });
      if (!t.st && s.st) t.st = s.st;
      (t.heads = t.heads || []).push(s);
      [].push.apply(t.paras, s.paras); [].push.apply(t.items, s.items);
      for (var q in s.sl) { var d = t.sl[q] || (t.sl[q] = { paras: [], items: [] }); [].push.apply(d.paras, s.sl[q].paras); [].push.apply(d.items, s.sl[q].items); }
    });
    function SL(name, only) {
      var o = { paras: [], items: [] };
      Object.keys(S).forEach(function (k) { var s = S[k].sl[name]; if (s && (!only || only.indexOf(k) >= 0)) { [].push.apply(o.paras, s.paras); [].push.apply(o.items, s.items); } });
      return o;
    }
    function txt(s) { return s ? s.paras.concat(s.items.map(function (i) { return i.t + (i.d ? ". " + i.d : ""); })).join(" ") : ""; }
    function slotTxt(o) { return o.paras.concat(o.items.map(function (i) { return i.t + (i.d ? ". " + i.d : ""); })); }
    var F = {};
    F.title = clip(name, 40); F.tagline = clip(tag, 120);

    /* overview + properties */
    var ov = S.overview || S.intro, ohl = headLead(ov);
    if (!F.tagline && ohl.h && ohl.h.length <= 120) F.tagline = ohl.h;
    F.lead = ohl.lead || headLead(S.intro).lead || headLead(S.overview).lead || "";
    var P = {};
    if (M.role) P.role = clip(M.role, 60);
    else { var rm = /\b((?:lead |senior |solo |sole )?(?:ux\/ui|ui\/ux|product|ux|ui|visual|interaction) designer)\b/i.exec(all); if (rm) P.role = cap1(rm[1]); }
    if (M.timeline) P.timeline = clip(M.timeline, 50);
    else { var dm = /\b(\d+(?:\s?[-–]\s?\d+)?\s*weeks?)\b/i.exec(all) || /\b(?:project|timeline|duration|sprint)\w*\D{0,30}?(\d+(?:\s?[-–]\s?\d+)?\s*months?)\b/i.exec(all); if (dm) P.timeline = dm[1]; }
    var plat = M.platform || "";
    if (!plat) { var ios = /\bios\b|iphone/i.test(all), andr = /\bandroid\b/i.test(all); plat = ios && andr ? "iOS & Android" : ios ? "iOS" : andr ? "Android" : kind === "web" ? "Web" : ""; }
    if (plat) P.platform = clip(plat, 40);
    var tools = M.tools ? M.tools.split(/\s*(?:,|·|\/|&|\+|\band\b|\|)\s*/).map(norm).filter(function (x) { return x && x.length <= 24; }) : [];
    if (!tools.length) TOOLS.forEach(function (t) { if (new RegExp("\\b" + t.replace(/ /g, "\\s") + "\\b", "i").test(all) && tools.length < 5) tools.push(t); });
    P.tools = tools.slice(0, 6);
    F.props = P;
    var bestI = null, bestN = 2;
    IND.forEach(function (e) { var n = (all.match(e[1]) || []).length; if (n > bestN) { bestN = n; bestI = e[0]; } });
    F.industry = M.cat ? clip(M.cat.split(/\s*[·•|,]\s*/)[0], 24) : bestI;
    F.scope = M.type && M.type.length <= 28 ? cap1(M.type.split(/\s*[·•|]\s*/)[0]) : /end[- ]to[- ]end/i.test(all) ? "End-to-end" : /\bredesign/i.test(all) ? "Redesign" : "UX/UI design";

    /* problem: the pain points list (or the problem section's own list), the How Might We question, the insight */
    var phl = headLead(S.problem), pains = SL("pains");
    var pts = goodItems(pains.items).length >= 2 ? goodItems(pains.items) : pains.paras.length >= 2 ? pains.paras.map(function (p) { return { t: p, d: "" }; }) : null;
    var hm = SL("hmw"), asks = [];
    hm.items.forEach(function (i) { asks.push(i.t + (i.d && !/\?$/.test(i.t) ? " " + i.d : "")); });
    hm.paras.forEach(function (p) { sentences(p).forEach(function (x) { if (/\?$/.test(x)) asks.push(x); }); });
    sentences(all).forEach(function (x) { if (/^how might we\b/i.test(x) && /\?$/.test(x)) asks.unshift(x); });
    var hmw = asks.map(hmwQ).filter(function (x) { return x.length >= 16 && x.length <= 170; })[0] || "";
    /* else the problem's own big question ("Should I apply? The real question."), not one of the points */
    var usedP = {}, qsrc = [], qs = [];
    (pts || []).slice(0, 5).forEach(function (p) { usedP[norm(p.t)] = 1; });
    if (S.problem) {
      qsrc.push(S.problem.st); [].push.apply(qsrc, S.problem.paras);
      S.problem.items.forEach(function (i) { qsrc.push(i.t + (i.d ? " " + i.d : "")); });
      Object.keys(S.problem.sl).forEach(function (q) { if (q === "hmw") return; [].push.apply(qsrc, S.problem.sl[q].paras); S.problem.sl[q].items.forEach(function (i) { if (!usedP[norm(i.t)]) qsrc.push(i.t + (i.d ? " " + i.d : "")); }); });
    }
    qsrc.forEach(function (p) { var ss = sentences(p || ""); ss.forEach(function (x, j) { if (/\?$/.test(x) && x.length >= 10 && x.length <= 120) qs.push({ q: x, n: j === 0 && ss.length === 2 && ss[1].length <= 60 ? ss[1] : "" }); }); });
    [S.research, ov].forEach(function (s) { sentences(txt(s)).forEach(function (x) { if (/\?$/.test(x) && x.length >= 20 && x.length <= 170) qs.push({ q: x, n: "" }); }); });
    var q0 = qs.filter(function (x) { return x.n; })[0] || qs[0];
    var ins = slotTxt(SL("insight")).filter(function (x) { return x.length >= 20; });
    var note = ins[0] || sentences(((S.problem && S.problem.paras) || []).concat((S.research && S.research.paras) || []).join(" ")).filter(function (x) { return x.length >= 30 && x.length <= 220 && /\b(realis|realiz|discovered|found that|learned that|turns out|noticed that|key insight|insight was|we found|i found)/i.test(x); })[0];
    F.problem = { h: phl.h, lead: phl.lead, points: pts ? pts.slice(0, 5).map(td) : toItems(S.problem && S.problem.items, phl.rest, 5),
      ask: hmw ? { q: hmw, n: "Design question" } : q0 ? { q: q0.q, n: q0.n } : null, note: note ? clip(note, 220) : "" };

    /* research */
    var rhl = headLead(S.research), stx = slotTxt(SL("stats")).join(". ");
    /* each research sub-section with its title in front ("Competitive analysis: all four help you find jobs.") */
    var rtx = S.research ? S.research.heads.map(function (h) { var x = txt(h); return h.title && !/research/i.test(h.title) ? cap1(h.title.toLowerCase()) + ": " + (x || ".") : x; }).join(" ") : "";
    F.research = { h: rhl.h, lead: rhl.lead, methods: S.research ? methodsOf(rtx, stx) : methodsOf(all + ". " + stx).filter(function (m) { return m.v; }), personas: personas };

    /* solution */
    var shl = headLead(S.solution), flow = [];
    /* a row of short boxes under a "User flow" title */
    lines.filter(function (l) { return /\b(user|task) ?flow|\bjourney\b|\bflow\s*[a-z0-9]?\s*[:—–-]/i.test(l.t) && l.t.length <= 70; }).some(function (tl) {
      var below = lines.filter(function (l) { return l.sh === tl.sh && l.y > tl.y + tl.h * 0.5 && l.y - tl.y < tl.size * 9 && l.t.length <= 26; }).sort(function (a, b) { return a.y - b.y; });
      for (var j = 0; j < below.length; j++) {
        var row = below.filter(function (l) { return Math.abs(l.y + l.h / 2 - (below[j].y + below[j].h / 2)) < below[j].h * 0.6; }).sort(function (a, b) { return a.x - b.x; });
        if (row.length >= 3 && row.length <= 9) { flow = row.map(function (l) { return l.t.replace(/[.!]$/, ""); }).slice(0, 7); return true; }
      }
      return false;
    });
    for (var i = 0; i < lines.length && !flow.length; i++) {
      var ps = lines[i].t.split(/\s*(?:→|->|⟶|➜|➔|›|»)\s*/).map(norm).filter(Boolean);
      if (ps.length >= 3 && ps.length <= 8 && ps.every(function (p) { return p.length <= 24; })) flow = ps;
    }
    if (!flow.length) {
      var seenK = {};
      scs.forEach(function (s) { if (s.kind === kind && s.label && !seenK[s.label.toLowerCase()] && flow.length < 6) { seenK[s.label.toLowerCase()] = 1; flow.push(s.label); } });
      if (flow.length < 3) flow = [];
    }
    /* features: a "Features" list of real lines (not a column of one-word tags), else the solution's labelled cards, else its list */
    var feats = goodItems(SL("features").items), fw = 0;
    feats.forEach(function (i) { fw += i.t.split(" ").length; });
    if (feats.length < 2 || fw < feats.length * 2.5) {
      feats = goodItems(S.solution && S.solution.items);
      var lab = feats.filter(function (i) { return i.n; });
      if (lab.length >= 2) feats = lab;
    }
    F.solution = { h: shl.h, lead: shl.lead, features: feats.length >= 2 ? feats.slice(0, 4).map(td) : toItems([], shl.rest, 4), flow: flow };

    /* decisions (+ the trade-off and the fix that sit next to each one) */
    var dhl = headLead(S.decisions), dec = goodItems(SL("decisions").items);
    var decs = dec.length >= 2 ? dec.slice(0, 4).map(td) : toItems(S.decisions && S.decisions.items, dhl.rest, 4);
    F.decisions = { h: dhl.h, lead: dhl.lead, items: decs.map(function (x) {
      var m = /\b(?:instead of|rather than|not)\s+([^.,;]{3,50})/i.exec(x.t + " " + x.d);
      return { t: x.t, d: x.d, not: m ? cap1(m[1].replace(/[.!]$/, "")) : "" };
    }) };

    /* screens */
    var schl = headLead(S.screens);
    F.screens = { h: S.screens && S.screens.st ? clip(S.screens.st, 110) : "", lead: schl.lead };

    /* trade-offs: a "Trade-off" list (zipped with the decisions and the fixes), else "X over Y" lines */
    var thl = headLead(S.tradeoffs), rows = [], tof = goodItems(SL("tradeoffs").items), fix = goodItems(SL("fixes").items);
    if (tof.length >= 2) tof.slice(0, 4).forEach(function (c, j) {
      var g = decs[j] ? decs[j].t : "", w = fix[j] ? fix[j].t : c.d;
      rows.push({ g: clip(g, 60), c: clip(cap1(c.t), 60), w: clip(w || "", 140) });
    });
    else (S.tradeoffs ? toItems(S.tradeoffs.items, thl.rest, 6) : []).forEach(function (x) {
      var m = /^(.{3,60}?)\s+(?:over|vs\.?|versus|instead of|rather than)\s+(.{3,60})$/i.exec(x.t.replace(/[.…]$/, ""));
      if (m && rows.length < 4) rows.push({ g: cap1(m[1]), c: cap1(m[2]), w: x.d });
    });
    F.tradeoffs = { h: thl.h, lead: thl.lead, rows: rows };

    /* impact + learnings */
    var ihl = headLead(S.impact), mt = slotTxt(SL("metrics"));
    var mets = metricsOf(mt.concat(S.impact ? [ihl.h, ihl.lead].concat(ihl.rest, S.impact.items.map(function (i) { return i.t + (i.d ? ". " + i.d : ""); })) : []), false);
    if (!mets.length) mets = metricsOf(bl.map(function (b) { return b.t; }), true);
    var ls = SL("learnings"), lsrc = goodItems(ls.items).length >= 2 ? ls : S.learnings ? { items: S.learnings.items, paras: S.learnings.paras } : ls;
    var lhl = S.learnings ? headLead(S.learnings) : null;
    var lrn = toItems(lsrc.items, lsrc.paras.filter(function (p) { return !lhl || p !== lhl.lead; }), 6).map(function (x) { return clip(x.t + (x.d ? " " + x.d : ""), 170); });
    var nxi = -1; lrn.forEach(function (x, j) { if (nxi < 0 && /\b(next time|future|with more time|would like to|plan to|i'?d (?:change|do))\b/i.test(x)) nxi = j; });
    var next = nxi >= 0 ? lrn.splice(nxi, 1)[0] : "";
    F.impact = { h: ihl.h, lead: ihl.lead, metrics: mets, learnings: lrn, next: next };

    /* links */
    var L = {};
    R.links.forEach(function (u) {
      u = String(u).replace(/[.,;)]+$/, ""); if (!/^https?:/i.test(u)) u = "https://" + u;
      if (!L.proto && /figma\.com\/proto|protopie|framer\.(?:website|app)|invisionapp|marvelapp|maze\.co/i.test(u)) L.proto = u;
      if (!L.behance && /behance\.net\/gallery/i.test(u)) L.behance = u;
    });
    F.links = L;

    return { fill: F, screens: scs, kind: kind, cover: R.cover, accent: accentOf(R.hist), title: F.title, tagline: F.tagline,
      sheets: R.sheets, ocr: R.ocr, ocrFail: R.ocrFail, chars: all.length };
  }

  function analyze(files, prog, o) {
    var R = { screens: [], lines: [], links: [], cover: null, hist: { n: 0, b: {} }, ocr: 0, ocrFail: 0, sheets: 0 };
    var p = Promise.resolve(), list = files.slice(0, MAXFILES), nf = list.length;
    list.forEach(function (f, fi) {
      p = p.then(function () {
        function pr(msg, frac) { prog(msg, frac == null ? null : (fi + frac) / nf); }
        if (isPdf(f)) return pdfPages(f, function (S) { return doSheet(S, R, pr, o); }, pr);
        pr("Reading " + f.name, 0.4);
        return loadImg(f).then(function (S) { return doSheet(S, R, pr, o).then(function () { S.done(); }, function (e) { S.done(); throw e; }); });
      });
    });
    return p.then(function () { prog("Sorting it into frames\u2026", 1); stopTess(); if (o && o.raw) o.raw(R); return build(R); }, function (e) { stopTess(); throw e; });
  }

  /* -------------------------------------------------------------- the UI */
  var FR = [["overview", "Overview"], ["problem", "Problem"], ["research", "Research"], ["solution", "Solution"], ["decisions", "Key decisions"], ["screens", "Screens"], ["tradeoffs", "Trade-offs"], ["impact", "Impact"]];
  function found(r, kind) {
    var F = r.fill, P = F.props || {};
    return {
      overview: !!(F.lead || F.tagline || P.role || P.timeline),
      problem: !!(F.problem.h || F.problem.points.length || F.problem.lead),
      research: !!(F.research.h || F.research.methods.length || F.research.personas.length),
      solution: !!(F.solution.h || F.solution.features.length || F.solution.flow.length),
      decisions: !!F.decisions.items.length,
      screens: r.screens.some(function (s) { return s.kind === kind; }),
      tradeoffs: !!F.tradeoffs.rows.length,
      impact: !!(F.impact.metrics.length || F.impact.learnings.length || F.impact.h)
    };
  }
  var IC_FILE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M12 17v-6M9.5 13.5 12 11l2.5 2.5"/></svg>';
  function css() {
    if (document.getElementById("aks-ci-css")) return;
    var s = document.createElement("style"); s.id = "aks-ci-css";
    s.textContent = [
      ".aks-ci{display:grid;gap:12px;margin-top:10px}",
      ".aks-ci-drop{display:flex;align-items:center;gap:14px;padding:16px;border:1.5px dashed var(--line,#373634);border-radius:14px;cursor:pointer;color:var(--text,#fff);transition:border-color .15s,background-color .15s}",
      ".aks-ci-drop:hover,.aks-ci-drop:focus-visible,.aks-ci-drop[data-over]{border-color:var(--accent,#E5783A);background:color-mix(in srgb,var(--accent,#E5783A) 7%,transparent);outline:none}",
      ".aks-ci-ico{flex:none;width:44px;height:44px;border-radius:12px;display:grid;place-items:center;background:color-mix(in srgb,var(--text,#fff) 6%,transparent)}.aks-ci-ico svg{width:22px;height:22px}",
      ".aks-ci-dt{display:grid;gap:3px;min-width:0}.aks-ci-dt b{font-size:.88rem}.aks-ci small{font-size:.72rem;line-height:1.45;color:var(--muted,#C9C8C6)}",
      ".aks-ci-opt{display:flex;align-items:center;gap:10px;font-size:.78rem;color:var(--muted,#C9C8C6);cursor:pointer}.aks-ci-opt input{flex:none;width:18px;height:18px;accent-color:var(--accent,#E5783A)}",
      ".aks-ci-prog{display:grid;gap:8px;padding:14px 16px;border:1px solid var(--line,#373634);border-radius:14px}.aks-ci-prog>span{font-size:.78rem;color:var(--text,#fff);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}",
      ".aks-ci-bar{height:4px;border-radius:9px;background:color-mix(in srgb,var(--text,#fff) 10%,transparent);overflow:hidden}.aks-ci-bar>i{display:block;height:100%;width:4%;border-radius:inherit;background:var(--accent,#E5783A);transition:width .3s}",
      ".aks-ci-res{display:grid;gap:10px}.aks-ci-res:empty{display:none}",
      ".aks-ci-hd{display:flex;align-items:center;justify-content:space-between;gap:12px}.aks-ci-hd>div{display:grid;gap:2px;min-width:0}.aks-ci-hd b{font-size:.86rem;color:var(--text,#fff)}",
      ".aks-ci-fr{display:flex;flex-wrap:wrap;gap:6px}.aks-ci-fr>span{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-radius:99px;border:1px dashed var(--line,#373634);font-size:.72rem;font-weight:600;color:var(--muted,#C9C8C6)}",
      ".aks-ci-fr>span[data-ok]{border-style:solid;border-color:color-mix(in srgb,#22c55e 45%,transparent);background:color-mix(in srgb,#22c55e 12%,transparent);color:var(--text,#fff)}",
      ".aks-ci-row{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:6px}.aks-ci-row .aks-sec{margin:0}",
      ".aks-ci-sc{display:grid;grid-template-columns:repeat(auto-fill,minmax(72px,1fr));gap:8px;max-height:300px;overflow:auto;padding:2px}",
      ".aks-ci-sc.web{grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}",
      ".aks-ci-sc>button{position:relative;display:block;padding:0;border:2px solid transparent;border-radius:10px;overflow:hidden;background:var(--bg,#1C1A14);cursor:pointer;aspect-ratio:9/19}",
      ".aks-ci-sc.web>button{aspect-ratio:16/10}",
      ".aks-ci-sc>button[aria-pressed=true]{border-color:var(--accent,#E5783A)}.aks-ci-sc>button[aria-pressed=false] img{opacity:.3}",
      ".aks-ci-sc img{display:block;width:100%;height:100%;object-fit:cover}",
      ".aks-ci-k{position:absolute;left:4px;right:4px;bottom:4px;padding:2px 5px;border-radius:6px;background:rgba(0,0,0,.66);color:#fff;font-size:.6rem;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}",
      ".aks-ci-cv{display:flex;align-items:center;gap:12px;padding:8px;border:1px solid var(--line,#373634);border-radius:12px;cursor:pointer}",
      ".aks-ci-cv img{flex:none;width:96px;aspect-ratio:16/10;object-fit:cover;border-radius:8px}.aks-ci-cv>span{flex:1;display:grid;gap:2px;min-width:0}.aks-ci-cv b{font-size:.82rem;color:var(--text,#fff)}",
      ".aks-ci-cv input{flex:none;width:18px;height:18px;accent-color:var(--accent,#E5783A)}"
    ].join("\n");
    document.head.appendChild(s);
  }
  function ui(host, o) {
    o = o || {}; css();
    var st = { r: null, busy: false, phone: o.phone !== false, cover: true, whole: false };
    var root = h("div", { class: "aks-ci" });
    var drop = h("div", { class: "aks-ci-drop", tabindex: "0", role: "button", "aria-label": "Choose a PDF or images" }, [
      h("span", { class: "aks-ci-ico", html: IC_FILE }),
      h("div", { class: "aks-ci-dt" }, [h("b", {}, ["Drop a PDF or images"]), h("small", {}, ["Or click to choose \u00b7 Behance / Figma exports, boards or slides \u00b7 read on this device, nothing is uploaded"])])
    ]);
    var wh = h("input", { type: "checkbox" });
    wh.addEventListener("change", function () { st.whole = wh.checked; });
    var opt = h("label", { class: "aks-ci-opt" }, [wh, "My images are single screens, not boards"]);
    var msg = h("span", {}, [""]), bar = h("i"), prog = h("div", { class: "aks-ci-prog", hidden: true }, [msg, h("div", { class: "aks-ci-bar" }, [bar])]);
    var res = h("div", { class: "aks-ci-res" });
    root.appendChild(drop); root.appendChild(opt); root.appendChild(prog); root.appendChild(res);
    host.appendChild(root);
    drop.addEventListener("click", pick);
    drop.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); } });
    ["dragenter", "dragover"].forEach(function (ev) { root.addEventListener(ev, function (e) { e.preventDefault(); if (!st.busy) drop.setAttribute("data-over", ""); }); });
    root.addEventListener("dragleave", function (e) { if (!root.contains(e.relatedTarget)) drop.removeAttribute("data-over"); });
    root.addEventListener("drop", function (e) { e.preventDefault(); drop.removeAttribute("data-over"); if (!st.busy && e.dataTransfer) go([].slice.call(e.dataTransfer.files || [])); });
    function pick() {
      if (st.busy) return;
      var inp = h("input", { type: "file", accept: ".pdf,application/pdf,image/*", multiple: true, style: "position:fixed;left:-9999px" });
      inp.addEventListener("change", function () { var f = [].slice.call(inp.files || []); inp.remove(); if (f.length) go(f); });
      document.body.appendChild(inp); inp.click();
    }
    function busy(b) { st.busy = b; prog.hidden = !b; drop.hidden = b || !!st.r; opt.hidden = b || !!st.r; if (o.onBusy) o.onBusy(b); }
    function go(files) {
      files = files.filter(function (f) { return isPdf(f) || isImg(f); });
      res.innerHTML = "";
      if (!files.length) { res.appendChild(h("div", { class: "aks-warn" }, ["Only PDF files or images (PNG, JPG, WebP)."])); return; }
      st.r = null; bar.style.width = "4%"; msg.textContent = "Starting\u2026"; busy(true);
      analyze(files, function (m, f) { msg.textContent = m; if (f != null) bar.style.width = Math.max(4, Math.round(f * 100)) + "%"; }, { whole: st.whole }).then(function (r) {
        r.files = files.map(function (f) { return f.name; });
        st.r = r; busy(false); paint();
        if (o.onResult) o.onResult(r);
      }, function (e) {
        busy(false);
        res.appendChild(h("div", { class: "aks-warn" }, [e && e.message === "offline" ? "Couldn\u2019t load the PDF reader \u2014 check your connection." : "Couldn\u2019t read that file \u2014 " + ((e && e.message) || "try another one") + "."]));
      });
    }
    function paint() {
      res.innerHTML = ""; var r = st.r; if (!r) return;
      var kind = st.phone ? "phone" : "web", fo = found(r, kind), n = FR.filter(function (x) { return fo[x[0]]; }).length;
      var sub = r.sheets + (r.sheets === 1 ? " page" : " pages") + " \u00b7 " + (r.files.length === 1 ? r.files[0] : r.files.length + " files");
      if (r.ocr) sub += " \u00b7 text read from images, check the spelling";
      res.appendChild(h("div", { class: "aks-ci-hd" }, [
        h("div", {}, [h("b", {}, [n + " of 8 frames filled"]), h("small", {}, [sub])]),
        h("button", { type: "button", class: "aks-lnk", onclick: function () { st.r = null; res.innerHTML = ""; busy(false); pick(); } }, ["Other files"])
      ]));
      var fl = h("div", { class: "aks-ci-fr" });
      FR.forEach(function (x) { fl.appendChild(h("span", fo[x[0]] ? { "data-ok": "" } : null, [fo[x[0]] ? "\u2713" : null, x[1]])); });
      res.appendChild(fl);
      if (r.ocrFail) res.appendChild(h("div", { class: "aks-warn" }, ["Couldn\u2019t load the text reader, so text in images was skipped \u2014 screens still work."]));
      else if (!r.chars) res.appendChild(h("div", { class: "aks-warn" }, ["No readable text found \u2014 only screens and the cover came through."]));
      if (n < 8) res.appendChild(h("small", {}, ["Frames it couldn\u2019t fill keep their writing prompts \u2014 the checklist marks them in amber."]));
      var mine = r.screens.filter(function (s) { return s.kind === kind; }), other = r.screens.length - mine.length;
      var on = mine.filter(function (s) { return s.on; }).length;
      var seg = null;
      if (o.kindSwitch) {
        seg = h("div", { class: "aks-cpseg" });
        [["Phone", true], ["Web", false]].forEach(function (x) { seg.appendChild(h("button", { type: "button", class: st.phone === x[1] ? "on" : "", onclick: function () { st.phone = x[1]; paint(); } }, [x[0]])); });
      }
      res.appendChild(h("div", { class: "aks-ci-row" }, [h("div", { class: "aks-sec" }, ["Screens \u00b7 " + on + (mine.length ? " of " + mine.length : "")]),
        h("div", { style: "display:flex;align-items:center;gap:10px" }, [
          mine.length > 1 ? h("button", { type: "button", class: "aks-lnk", onclick: function () { var all = on < mine.length; mine.forEach(function (s) { s.on = all; }); paint(); } }, [on < mine.length ? "Select all" : "Clear"]) : null, seg])]));
      if (mine.length) {
        var g = h("div", { class: "aks-ci-sc" + (kind === "web" ? " web" : "") });
        mine.forEach(function (s, i) {
          var lb = s.label || pad(i + 1);
          var b = h("button", { type: "button", "aria-pressed": s.on ? "true" : "false", title: lb + (s.on ? " \u2014 click to leave out" : " \u2014 click to include") }, [h("img", { src: s.url, alt: "" }), h("span", { class: "aks-ci-k" }, [lb])]);
          b.addEventListener("click", function () { s.on = !s.on; paint(); });
          g.appendChild(b);
        });
        res.appendChild(g);
        if (on > MAXSC) res.appendChild(h("small", {}, ["The first " + MAXSC + " selected go on the page."]));
      } else {
        res.appendChild(h("div", { class: "aks-note" }, [other ? "It found " + other + " " + (kind === "phone" ? "web" : "phone") + " screen" + (other === 1 ? "" : "s") + " \u2014 switch Screens to " + (kind === "phone" ? "Web" : "Phone") + " to use " + (other === 1 ? "it" : "them") + "."
          : "No screens found on the boards. Add them later in Case page \u2192 Screens."]));
      }
      if (r.cover && o.cover !== false) {
        var ck = h("input", { type: "checkbox" }); ck.checked = st.cover;
        ck.addEventListener("change", function () { st.cover = ck.checked; });
        res.appendChild(h("label", { class: "aks-ci-cv" }, [h("img", { src: r.cover, alt: "" }),
          h("span", {}, [h("b", {}, ["Use as the cover"]), h("small", {}, ["Top of the first page, 16:10 \u2014 also the case-study tile"])]), ck]));
      }
    }
    return {
      ready: function () { return !!st.r && !st.busy; },
      busy: function () { return st.busy; },
      setKind: function (phone) { st.phone = phone !== false; if (st.r) paint(); },
      pack: function () {
        var r = st.r, kind = st.phone ? "phone" : "web", E = window.AK_EDIT, out = [], p = Promise.resolve();
        r.screens.filter(function (s) { return s.kind === kind && s.on; }).slice(0, MAXSC).forEach(function (s) {
          p = p.then(function () {
            if (!s.whole) { out.push({ url: s.url, label: s.label || "", t: s.t || "", d: s.d || "" }); return; }
            var ask = E && E.askImage ? E.askImage(s.file) : E.readDataURL(s.file).then(function (u) { return { url: u }; });
            return Promise.resolve(ask).then(function (x) { if (x && x.url) out.push({ url: x.url, label: s.label || "", t: "", d: "" }); }, function () {});
          });
        });
        return p.then(function () { return { v: 1, at: Date.now(), phone: st.phone, fill: r.fill, screens: out, cover: st.cover && o.cover !== false ? r.cover : null }; });
      }
    };
  }

  /* ------------------------------------------------------- onto the page */
  var NUMW = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
  function initials(n) { return norm(n).split(" ").slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join(""); }
  function apply(E, main, pkg, opt) {
    opt = opt || {};
    var F = pkg.fill || {}, hit = {}, nScreens = 0;
    function q(r, s) { return r ? r.querySelector(s) : null; }
    function qa(r, s) { return r ? [].slice.call(r.querySelectorAll(s)) : []; }
    var frs = E.listItems(main).filter(function (f) { return f.hasAttribute("data-frame"); });
    function fr(rx) { return frs.filter(function (f) { var l = f.querySelector(":scope > .fl > span:nth-child(2)"); return l && rx.test(l.textContent); })[0] || null; }
    function T(el, v, k) { if (!el || v == null) return; v = norm(v); if (!v && !norm(el.textContent)) return; E.setText(el, v); if (v && k) hit[k] = 1; }
    function S(el, v, k) { if (v) T(el, v, k); }
    function fit(box, n) {
      if (!box) return [];
      var it = E.listItems(box), g = 0;
      if (!n || !it.length) return it;
      while (it.length < n && g++ < 40) { E.listOp(box, it[it.length - 1], "add"); it = E.listItems(box); }
      while (it.length > n && it.length > 1 && g++ < 80) { E.listOp(box, it[it.length - 1], "remove"); it = E.listItems(box); }
      return it;
    }
    function H2(f, s, k) {
      if (!f || !s) return;
      var hh = q(f, ".h2"); if (!hh) return;
      var p = split2(s), a = q(hh, ":scope > span:not(.dim)"), b = q(hh, ":scope > .dim");
      if (a) T(a, p[0], k); if (b) T(b, p[1]);
    }
    function lead(f, s, k) { S(q(f, ".lead"), s, k); }
    /* a 3- or 5-point list sits on a 3- or 5-column grid, like the hand-made pages */
    function grid(box, n) {
      if (!box || !/\bg-\d\b/.test(box.className)) return;
      var c = box.className.replace(/\bg-\d\b/, "g-" + (n === 5 ? 5 : n === 3 || n === 6 ? 3 : n === 2 ? 2 : 4));
      if (c !== box.className) E.setAttr(box, { class: c });
    }

    /* 01 overview */
    var f1 = fr(/overview/i) || frs[0], P = F.props || {};
    if (f1) {
      if (F.tagline) { var tg = split2(F.tagline); T(q(f1, ".ov-t .tag > span:not(.dim)"), tg[0], "overview"); T(q(f1, ".ov-t .tag > .dim"), tg[1]); }
      lead(f1, F.lead, "overview");
      if (F.industry || F.scope) {
        var chips = [F.industry, pkg.phone === false ? "Web app" : "Mobile app", F.scope].filter(Boolean);
        fit(q(f1, '[data-ak-list="tag"]'), chips.length).forEach(function (c, i) { T(c, chips[i]); });
      }
      var toolsPr = null;
      qa(f1, ".props-b > .pr").forEach(function (pr) {
        var k = norm((q(pr, ".pk") || {}).textContent || "").toLowerCase();
        if (k === "role") S(q(pr, ".pv"), P.role, "overview");
        else if (k === "timeline") S(q(pr, ".pv"), P.timeline, "overview");
        else if (k === "platform") S(q(pr, ".pv"), P.platform || (pkg.phone === false ? "Web" : ""), "overview");
        else if (k === "tools") toolsPr = pr;
      });
      if (toolsPr && P.tools && P.tools.length) {
        var tb = q(toolsPr, ".tools");
        fit(tb, P.tools.length).forEach(function (t, i) { T(t, P.tools[i], "overview"); });
      }
    }
    var cvi = q(main, "img.cover");
    if (cvi && pkg.cover) { E.setImg(cvi, pkg.cover); hit.overview = 1; }

    /* 02 problem */
    var Pb = F.problem || {}, f2 = fr(/problem/i);
    if (f2) {
      H2(f2, Pb.h, "problem"); lead(f2, Pb.lead, "problem");
      if (Pb.points && Pb.points.length) { grid(q(f2, '[data-ak-list="point"]'), Pb.points.length); fit(q(f2, '[data-ak-list="point"]'), Pb.points.length).forEach(function (it, i) {
        var x = Pb.points[i]; T(q(it, ".pt-n"), pad(i + 1)); T(q(it, ".pt-t"), x.t, "problem"); T(q(it, ".pt-d"), x.d);
      }); }
      if (Pb.ask) { T(q(f2, ".ask-q"), Pb.ask.q, "problem"); if (Pb.ask.n) T(q(f2, ".ask-n"), Pb.ask.n); }
      S(q(f2, ".note-p"), Pb.note, "problem");
    }

    /* 03 research */
    var Rs = F.research || {}, f3 = fr(/research/i);
    if (f3) {
      H2(f3, Rs.h, "research"); lead(f3, Rs.lead, "research");
      if (Rs.methods && Rs.methods.length) fit(q(f3, '[data-ak-list="method"]'), Rs.methods.length).forEach(function (it, i) {
        var m = Rs.methods[i]; T(q(it, ".pt-n"), m.n); T(q(it, ".pt-v"), m.v); T(q(it, ".pt-d"), m.d, "research");
      });
      var pb = q(f3, '[data-ak-list="persona"]');
      if (pb && Rs.personas && Rs.personas.length) {
        fit(pb, Rs.personas.length).forEach(function (pc, i) {
          var p = Rs.personas[i], uls = qa(pc, ".pc-ul");
          if (p.goals.length) fit(uls[0], p.goals.length);
          if (p.pains.length) fit(uls[1], p.pains.length);
        });
        E.listItems(pb).forEach(function (pc, i) {
          var p = Rs.personas[i]; if (!p) return;
          if (p.name) { T(q(pc, ".pc-av"), initials(p.name)); T(q(pc, ".pc-n"), p.name + (p.age ? ", " + p.age : ""), "research"); }
          if (p.meta) T(q(pc, ".pc-m"), p.meta);
          if (p.quote) T(q(pc, ".pc-q"), "\u201c" + p.quote + "\u201d");
          var uls = qa(pc, ".pc-ul"), lbs = qa(pc, ".pc-l");
          if (p.goals.length) E.listItems(uls[0]).forEach(function (li, j) { T(li, p.goals[j]); });
          if (p.pains.length) E.listItems(uls[1]).forEach(function (li, j) { T(li, p.pains[j]); });
          [[0, p.goals], [1, p.pains]].forEach(function (g) { var off = !g[1].length && (p.goals.length || p.pains.length); [lbs[g[0]], uls[g[0]]].forEach(function (el) { if (el) E.hide(el, off); }); });
          T(q(pc, ".core-l > span:last-child"), "Persona \u00b7 " + (i === 0 ? "Primary" : "Secondary"));
        });
      }
    }

    /* 04 solution */
    var So = F.solution || {}, f4 = fr(/solution/i);
    if (f4) {
      H2(f4, So.h, "solution"); lead(f4, So.lead, "solution");
      if (So.features && So.features.length) { grid(q(f4, '[data-ak-list="feature"]'), So.features.length); fit(q(f4, '[data-ak-list="feature"]'), So.features.length).forEach(function (it, i) {
        var x = So.features[i]; T(q(it, ".ft-n > span:last-child"), x.n ? clip(cap1(x.n.toLowerCase()), 18) : pad(i + 1)); T(q(it, ".ft-t"), x.t, "solution"); T(q(it, ".ft-p"), x.d);
      }); }
      if (So.flow && So.flow.length >= 3) fit(q(f4, '[data-ak-list="step"]'), So.flow.length).forEach(function (it, i) { T(q(it, "span"), So.flow[i], "solution"); });
    }

    /* 05 key decisions */
    var Dc = F.decisions || {}, f5 = fr(/decision/i);
    if (f5) {
      H2(f5, Dc.h, "decisions"); lead(f5, Dc.lead, "decisions");
      if (Dc.items && Dc.items.length) fit(q(f5, '[data-ak-list="decision"]'), Dc.items.length).forEach(function (it, i) {
        var x = Dc.items[i], nx = q(it, ".nt-x");
        T(q(it, ".nt-n"), "Decision " + (i + 1)); T(q(it, ".nt-t"), x.t, "decisions"); T(q(it, ".nt-p"), x.d);
        if (nx) { if (x.not) { E.hide(nx, false); T(q(nx, "s"), x.not); } else E.hide(nx, true); }
      });
    }

    /* 06 screens */
    var scs = (pkg.screens || []).filter(function (s) { return s && s.url; }), f6 = fr(/screen/i);
    var stg = f6 ? q(f6, ".stage") : qa(main, ".stage").filter(function (s) { return !s.closest('[data-fx-lib="1"]'); })[0] || null;
    if (stg && !f6) f6 = stg.closest("[data-frame]");
    if (stg && scs.length) {
      var cb = stg.parentElement.querySelector(".caps"), nm = opt.name || "";
      if (typeof pkg.phone === "boolean") E.setAttr(stg, { class: pkg.phone ? "stage strip" : "stage" });
      fit(stg, scs.length); if (cb) fit(cb, scs.length);
      E.listItems(stg).forEach(function (sl, i) {
        var x = scs[i]; if (!x) return;
        var k = x.label || "Screen " + (i + 1), im = q(sl, "img");
        E.setAttr(sl, { "data-k": k, "aria-label": "Open " + k + " full size" });
        if (im) { E.setImg(im, x.url); E.setAttr(im, { alt: (nm ? nm + " \u00b7 " : "") + k }); }
      });
      if (cb) E.listItems(cb).forEach(function (c, i) {
        var x = scs[i]; if (!x) return;
        S(q(c, ".cap-t"), x.t || x.label); S(q(c, ".cap-d"), x.d);
      });
      var Sc = F.screens || {};
      if (Sc.h) H2(f6, Sc.h);
      else { var ha = q(f6, ".h2 > span:not(.dim)"); if (ha && /screens?,?$/i.test(norm(ha.textContent))) T(ha, (NUMW[scs.length] || scs.length) + (scs.length === 1 ? " screen," : " screens,")); }
      lead(f6, Sc.lead);
      nScreens = scs.length; hit.screens = 1;
    }

    /* 07 trade-offs */
    var Tr = F.tradeoffs || {}, f7 = fr(/trade/i);
    if (f7) {
      H2(f7, Tr.h, "tradeoffs"); lead(f7, Tr.lead, "tradeoffs");
      if (Tr.rows && Tr.rows.length) fit(q(f7, '[data-ak-list="trade-off"]'), Tr.rows.length).forEach(function (it, i) {
        var x = Tr.rows[i]; T(q(it, ".tg-g > span:last-child"), x.g, "tradeoffs"); T(q(it, ".tg-c > span:last-child"), x.c); T(q(it, ".tg-w"), x.w);
      });
    }

    /* 08 impact */
    var Im = F.impact || {}, f8 = fr(/impact|result|outcome/i);
    if (f8) {
      H2(f8, Im.h, "impact"); lead(f8, Im.lead, "impact");
      if (Im.metrics && Im.metrics.length) fit(q(f8, '[data-ak-list="metric"]'), Im.metrics.length).forEach(function (it, i) {
        var x = Im.metrics[i]; T(q(it, ".mt-k"), x.k); T(q(it, ".mt-v"), x.v, "impact"); T(q(it, ".mt-l"), x.l);
      });
      var lr = (Im.learnings || []).slice(0, Im.next ? 2 : 3), lb = q(f8, '[data-ak-list="learning"]');
      if (lb && (lr.length || Im.next)) {
        var n = Im.next ? 3 : lr.length, items = fit(lb, n);
        items.forEach(function (it, i) {
          var v = Im.next && i === 2 ? Im.next : lr[i];
          if (v) T(q(it, ".ln-p"), v, "impact");
          var nx = q(it, ".ln-nx"); if (nx && !Im.next && i === 2) E.hide(nx, true);
        });
      }
    }

    /* end of page: prototype + Behance links */
    var Lk = F.links || {};
    var bo = q(main, ".ex a.bo"); if (bo && Lk.proto) E.setHref(bo, Lk.proto);
    var bh = q(main, ".ex a.bh"); if (bh && Lk.behance) E.setHref(bh, Lk.behance);

    return { frames: Object.keys(hit).length, screens: nScreens };
  }

  window.AK_CASEIMPORT = { ui: ui, apply: apply, analyze: analyze, _build: build };
})();
