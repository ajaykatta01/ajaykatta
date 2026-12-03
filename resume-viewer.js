/* resume-viewer.js — the Resume button on Home + About (every a.resume-btn / a.mm-resume).
   Computers with a built-in PDF viewer: full-screen viewer — glass bar (Open in new tab · Download · close) over the PDF.
   Phones + tablets (touch), or no built-in viewer: a sheet — résumé card (PDF · pages · size) + Open in new tab / Download.
   Also picks up an admin's locally replaced PDF (IndexedDB ak-portfolio/kv "ak-resume-pdf", shipped by Publish) and
   drops it once the published file is newer; admin gets Replace / Use published in both layouts. */
(function () {
  if (window.AK_RESUME) return;
  var links = [].slice.call(document.querySelectorAll("a.resume-btn,a.mm-resume"));
  if (!links.length) return;
  var PUB = links[0].getAttribute("href"), RKEY = "ak-resume-pdf", NAME = "Ajay Katta - Resume.pdf";
  var local = null, pubUrl = PUB, blobUrl = null, ov = null, sh = null, opener = null, meta = null;

  function svg(d, w) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 2) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + "</svg>"; }
  var IC = {
    doc: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>', 1.8),
    ext: svg('<path d="M7 17L17 7M9 7h8v8"/>', 2.2),
    dl: svg('<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', 2.2),
    x: svg('<path d="M6 6l12 12M18 6L6 18"/>', 2.2),
    rep: svg('<path d="M3 11a9 9 0 0 1 15-6.7L21 7"/><path d="M21 3v4h-4"/><path d="M21 13a9 9 0 0 1-15 6.7L3 17"/><path d="M3 21v-4h4"/>'),
    pub: svg('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>')
  };
  var url = function () { return local || pubUrl; };
  var inline = function () { return navigator.pdfViewerEnabled !== false && matchMedia("(hover:hover) and (pointer:fine)").matches && innerWidth >= 700; };
  var isAdmin = function () { try { return sessionStorage.getItem("ak-admin-unlocked") === "1"; } catch (e) { return false; } };
  var say = function (m) { if (window.AK_EDIT && AK_EDIT.toast) AK_EDIT.toast(m); else alert(m.replace(/^\u26A0\s*/, "")); };

  /* ---------------------------------------------------------------- styles */
  var st = document.createElement("style"); st.setAttribute("data-ak-transient", "");
  st.textContent = [
    /* computer: floating glass bar + framed PDF sheet */
    ".resume-viewer{position:fixed;inset:0;z-index:300;display:flex;flex-direction:column;gap:12px;padding:14px 14px 0;background:color-mix(in srgb,var(--bg) 70%,rgba(0,0,0,.6));-webkit-backdrop-filter:blur(14px) saturate(1.1);backdrop-filter:blur(14px) saturate(1.1);opacity:0;visibility:hidden;transition:opacity .35s cubic-bezier(.22,1,.36,1),visibility 0s .35s}",
    ".resume-viewer.open{opacity:1;visibility:visible;transition:opacity .35s cubic-bezier(.22,1,.36,1),visibility 0s}",
    ".rv-bar,.rv-body{width:100%;max-width:1180px;margin:0 auto;opacity:0;transform:translateY(14px) scale(.985);transition:transform .6s cubic-bezier(.16,1,.3,1),opacity .4s ease}",
    ".rv-body{transition-delay:.07s}",
    ".resume-viewer.open .rv-bar,.resume-viewer.open .rv-body{opacity:1;transform:none}",
    ".rv-bar{flex:none;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:10px 10px 10px 12px;border:1px solid var(--line);border-radius:18px;background:color-mix(in srgb,var(--surface) 90%,transparent);box-shadow:0 18px 50px -24px rgba(0,0,0,.55),inset 0 1px 0 color-mix(in srgb,#fff 6%,transparent)}",
    ".rv-id{display:flex;align-items:center;gap:12px;min-width:0}",
    ".rv-doc{flex:none;display:grid;place-items:center;width:40px;height:40px;border-radius:11px;color:var(--accent-ink,var(--accent));background:color-mix(in srgb,var(--accent) 13%,transparent);border:1px solid color-mix(in srgb,var(--accent) 26%,transparent)}",
    ".rv-doc svg{width:19px;height:19px}",
    ".rv-tx{display:grid;gap:4px;min-width:0}",
    ".rv-title{font-family:'Space Grotesk',sans-serif;font-weight:600;font-size:1rem;line-height:1.15;letter-spacing:-.01em;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin:0}",
    ".rv-sub{font-family:'Inter',sans-serif;font-size:.62rem;font-weight:600;line-height:1.2;letter-spacing:.16em;text-transform:uppercase;color:var(--muted)}",
    ".rv-actions{display:flex;align-items:center;gap:6px;flex:none}",
    ".rv-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:40px;padding:0 15px;border:1px solid transparent;border-radius:12px;background:transparent;color:var(--text);font:600 .84rem/1 'Inter',sans-serif;text-decoration:none;white-space:nowrap;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:background-color .25s,border-color .25s,color .25s,transform .2s,box-shadow .3s}",
    ".rv-btn svg{width:16px;height:16px;flex:none;transition:transform .45s cubic-bezier(.22,1,.36,1)}",
    ".rv-btn:hover{background:color-mix(in srgb,var(--text) 7%,transparent);color:var(--text);text-decoration:none}",
    ".rv-btn:active{transform:scale(.97)}",
    ".rv-btn:focus-visible{outline:2px solid var(--accent);outline-offset:2px}",
    ".rv-btn.pri{background:var(--text);color:var(--bg);box-shadow:0 10px 24px -14px color-mix(in srgb,var(--text) 70%,transparent)}",
    ".rv-btn.pri:hover{background:color-mix(in srgb,var(--text) 86%,var(--accent));color:var(--bg)}",
    ".rv-btn.pri:hover svg{transform:translateY(2px)}",
    ".rv-btn.ext:hover svg{transform:translate(2px,-2px)}",
    ".rv-div{flex:none;width:1px;height:22px;margin:0 6px;background:var(--line)}",
    ".rv-close{width:40px;padding:0;border-color:var(--line);border-radius:50%}",
    ".rv-close:hover svg{transform:rotate(90deg)}",
    ".rv-adm{display:flex;align-items:center;gap:2px;padding:3px;margin-right:4px;border:1px dashed color-mix(in srgb,var(--accent) 50%,var(--line));border-radius:14px}",
    ".rv-adm .rv-btn{height:34px;padding:0 11px;border-radius:10px;font-size:.78rem;color:var(--muted)}",
    ".rv-adm .rv-btn:hover{color:var(--text)}",
    ".rv-replace svg{color:var(--accent-ink,var(--accent))}",
    ".rv-replace:hover svg{transform:rotate(-180deg)}",
    ".rv-usepub:hover svg{transform:rotate(-70deg)}",
    ".rv-body{flex:1;min-height:0;border:1px solid var(--line);border-bottom:0;border-radius:18px 18px 0 0;overflow:hidden;background:#525659;box-shadow:0 -12px 60px -32px rgba(0,0,0,.6)}",
    ".rv-body iframe{display:block;width:100%;height:100%;border:0;background:#525659}",
    "@media(max-width:860px){.rv-btn.ext .rv-lb,.rv-bar .rv-adm .rv-lb{display:none}.rv-btn.ext{width:40px;padding:0}}",
    /* phones + tablets: a sheet with the résumé card */
    ".rvs{position:fixed;inset:0;z-index:300;display:flex;align-items:flex-end;justify-content:center;padding:10px 10px max(10px,env(safe-area-inset-bottom));background:color-mix(in srgb,var(--bg) 50%,rgba(0,0,0,.6));opacity:0;visibility:hidden;transition:opacity .3s ease,visibility 0s .3s;-webkit-tap-highlight-color:transparent}",
    ".rvs.open{opacity:1;visibility:visible;transition:opacity .3s ease,visibility 0s}",
    ".rvs-card{position:relative;width:100%;max-width:460px;padding:10px 18px 18px;border:1px solid var(--line);border-radius:26px;background:var(--surface);box-shadow:0 30px 80px -30px rgba(0,0,0,.75),inset 0 1px 0 color-mix(in srgb,#fff 6%,transparent);text-align:center;transform:translateY(48px);transition:transform .55s cubic-bezier(.16,1,.3,1);touch-action:pan-y}",
    ".rvs.open .rvs-card{transform:translateY(var(--dy,0px))}",
    ".rvs-card.drag{transition:none}",
    ".rvs-grab{display:block;width:40px;height:5px;margin:0 auto 14px;border-radius:5px;background:color-mix(in srgb,var(--text) 18%,transparent)}",
    ".rvs-x{position:absolute;top:8px;right:8px;display:grid;place-items:center;width:44px;height:44px;border:0;border-radius:50%;background:transparent;color:var(--muted);cursor:pointer}",
    ".rvs-x svg{width:18px;height:18px}",
    ".rvs-x:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}",
    ".rvs-doc{display:grid;place-items:center;width:64px;height:64px;margin:8px auto 16px;border-radius:19px;color:var(--accent-ink,var(--accent));background:color-mix(in srgb,var(--accent) 13%,transparent);border:1px solid color-mix(in srgb,var(--accent) 26%,transparent)}",
    ".rvs-doc svg{width:28px;height:28px}",
    ".rvs-t{margin:0;font-family:'Space Grotesk',sans-serif;font-weight:600;font-size:1.3rem;line-height:1.2;letter-spacing:-.015em;color:var(--text)}",
    ".rvs-meta{margin:8px 0 22px;min-height:1.3em;font:600 .66rem/1.3 'Inter',sans-serif;letter-spacing:.16em;text-transform:uppercase;color:var(--muted)}",
    ".rvs-acts{display:grid;gap:10px}",
    ".rvs-b{display:flex;align-items:center;justify-content:center;gap:10px;height:54px;padding:0 18px;border:1px solid var(--line);border-radius:15px;background:transparent;color:var(--text);font:600 .98rem/1 'Inter',sans-serif;text-decoration:none;cursor:pointer;transition:transform .2s,background-color .25s}",
    ".rvs-b svg{width:18px;height:18px;flex:none}",
    ".rvs-b:hover{color:var(--text);text-decoration:none}",
    ".rvs-b.pri,.rvs-b.pri:hover{background:var(--text);border-color:transparent;color:var(--bg)}",
    ".rvs-b:active{transform:scale(.98)}",
    ".rvs-b:focus-visible{outline:2px solid var(--accent);outline-offset:3px}",
    ".rvs .rv-adm{width:max-content;max-width:100%;margin:14px auto 0}",
    ".rvs .rv-adm .rv-btn{height:44px}",
    "@media(min-width:600px){.rvs{align-items:center}.rvs-grab{visibility:hidden;margin-bottom:6px}.rvs-card{padding:14px 24px 24px}.rvs-acts{grid-template-columns:1fr 1fr}}",
    "@media(prefers-reduced-motion:reduce){.resume-viewer,.rv-bar,.rv-body,.rv-btn,.rv-btn svg,.rvs,.rvs-card{transition:none}}"
  ].join("\n");
  document.head.appendChild(st);

  /* ---------------------------------------------------------------- build */
  function el(html) { var t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstChild; }
  function buildInline() {
    ov = el('<div class="resume-viewer" role="dialog" aria-modal="true" aria-label="Résumé" aria-hidden="true" data-ak-transient data-ak-noedit>' +
      '<div class="rv-bar"><div class="rv-id"><span class="rv-doc" aria-hidden="true">' + IC.doc + '</span><span class="rv-tx"><span class="rv-title">Ajay Katta — Résumé</span><span class="rv-sub" data-rv-meta>PDF</span></span></div>' +
      '<div class="rv-actions"><a class="rv-btn ext" data-rv-open target="_blank" rel="noopener" aria-label="Open in new tab">' + IC.ext + '<span class="rv-lb">Open in new tab</span></a>' +
      '<a class="rv-btn pri" data-rv-dl download="' + NAME + '" aria-label="Download résumé">' + IC.dl + '<span class="rv-lb">Download</span></a>' +
      '<span class="rv-div" aria-hidden="true"></span><button type="button" class="rv-btn rv-close" data-rv-x aria-label="Close résumé">' + IC.x + '</button></div></div>' +
      '<div class="rv-body"><iframe title="Résumé PDF"></iframe></div></div>');
    ov.addEventListener("click", function (e) { if (e.target === ov) close(); });
    document.body.appendChild(ov); wire(ov);
  }
  function buildSheet() {
    sh = el('<div class="rvs" role="dialog" aria-modal="true" aria-labelledby="rvsT" aria-hidden="true" data-ak-transient data-ak-noedit><div class="rvs-card">' +
      '<span class="rvs-grab" aria-hidden="true"></span><button type="button" class="rvs-x" data-rv-x aria-label="Close">' + IC.x + '</button>' +
      '<span class="rvs-doc" aria-hidden="true">' + IC.doc + '</span><h2 class="rvs-t" id="rvsT">Ajay Katta — Résumé</h2><p class="rvs-meta" data-rv-meta>PDF</p>' +
      '<div class="rvs-acts"><a class="rvs-b pri" data-rv-open target="_blank" rel="noopener">' + IC.ext + '<span>Open in new tab</span></a>' +
      '<a class="rvs-b" data-rv-dl download="' + NAME + '">' + IC.dl + '<span>Download</span></a></div></div></div>');
    sh.addEventListener("click", function (e) { if (e.target === sh) close(); });
    /* swipe the card down to close */
    var card = sh.firstChild, y0 = null, dy = 0;
    card.addEventListener("touchstart", function (e) { if (e.target.closest("a,button")) return; y0 = e.touches[0].clientY; dy = 0; card.classList.add("drag"); }, { passive: true });
    card.addEventListener("touchmove", function (e) { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); card.style.setProperty("--dy", dy + "px"); }, { passive: true });
    card.addEventListener("touchend", function () { if (y0 == null) return; y0 = null; card.classList.remove("drag"); card.style.removeProperty("--dy"); if (dy > 90) close(); });
    document.body.appendChild(sh); wire(sh);
  }
  function wire(root) {
    root.querySelector("[data-rv-x]").addEventListener("click", close);
    /* an open/download link that is still blank (file loading) waits instead of navigating to "#" */
    [].forEach.call(root.querySelectorAll("[data-rv-open],[data-rv-dl]"), function (a) { a.addEventListener("click", function (e) { if (!a.getAttribute("href")) e.preventDefault(); }); });
  }
  function setLinks(root, u) { [].forEach.call(root.querySelectorAll("[data-rv-open],[data-rv-dl]"), function (a) { a.href = u; }); }

  /* ---------------------------------------------------------------- admin */
  function syncAdmin(root, inBar) {
    var have = root.querySelector(".rv-adm");
    if (!isAdmin()) { if (have) have.remove(); return; }
    if (have) return;
    var adm = el('<div class="rv-adm" role="group" aria-label="Admin"><button type="button" class="rv-btn rv-replace" title="Replace the résumé PDF (admin)" aria-label="Replace the résumé PDF">' + IC.rep + '<span class="rv-lb">Replace</span></button>' +
      '<button type="button" class="rv-btn rv-usepub" title="Discard the locally replaced PDF and use the file in the repo" aria-label="Use the published résumé">' + IC.pub + '<span class="rv-lb">Use published</span></button></div>');
    var fi = document.createElement("input"); fi.type = "file"; fi.accept = "application/pdf"; fi.hidden = true; adm.appendChild(fi);
    adm.querySelector(".rv-replace").addEventListener("click", function () { fi.click(); });
    fi.addEventListener("change", function () {
      var f = fi.files && fi.files[0]; fi.value = ""; if (!f) return;
      if (f.type !== "application/pdf") { say("\u26A0 Please choose a PDF file."); return; }
      var fr = new FileReader();
      fr.onload = function () { Promise.all([rset(RKEY, fr.result), rset(RKEY + "-at", Date.now())]).then(function () { useLocal(fr.result).then(function () { refresh(); say("Résumé updated — Publish to ship it to the live site"); }); }); };
      fr.readAsDataURL(f);
    });
    adm.querySelector(".rv-usepub").addEventListener("click", function () { Promise.all([rdel(RKEY), rdel(RKEY + "-at")]).then(function () { location.reload(); }); });
    if (inBar) { var acts = root.querySelector(".rv-actions"); acts.insertBefore(adm, acts.firstChild); }
    else root.firstChild.appendChild(adm);
  }

  /* ---------------------------------------------------------------- open / close */
  function fileInfo() {
    if (meta) return Promise.resolve(meta);
    return fetch(url()).then(function (r) { if (!r.ok) throw 0; return r.blob(); }).then(function (b) {
      return b.arrayBuffer().then(function (buf) {
        var txt = ""; try { txt = new TextDecoder("latin1").decode(buf); } catch (e) {}
        var n = (txt.match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length;
        if (!n) { var c = txt.match(/\/Count\s+(\d+)/g); if (c) n = Math.max.apply(null, c.map(function (x) { return +x.replace(/\D+/g, ""); })); }
        var kb = b.size / 1024, size = kb >= 1024 ? (kb / 1024).toFixed(1) + " MB" : Math.max(1, Math.round(kb)) + " KB";
        if (!local && !blobUrl) blobUrl = URL.createObjectURL(b);
        meta = { text: ["PDF", n ? n + " page" + (n === 1 ? "" : "s") : "", size].filter(Boolean).join(" \u00b7 ") };
        return meta;
      });
    });
  }
  function cur() { return (ov && ov.classList.contains("open")) ? ov : (sh && sh.classList.contains("open")) ? sh : null; }
  function refresh() {
    var r = cur(); if (!r) return;
    var m = r.querySelector("[data-rv-meta]");
    if (r === sh) setLinks(sh, url());
    /* computer: the PDF is shown from an in-memory copy (fetched once, also gives pages + size) */
    var show = function () { if (r !== ov) return; var u = local || blobUrl || url(); setLinks(ov, u); var f = ov.querySelector("iframe"); if (f.getAttribute("src") !== u) f.src = u; };
    fileInfo().then(function (mm) { if (m) m.textContent = mm.text; show(); }, show);
  }
  function onKey(e) {
    var r = cur(); if (!r) return;
    if (e.key === "Escape") { e.preventDefault(); close(); return; }
    if (e.key === "Tab") {
      var f = [].filter.call(r.querySelectorAll("a[href],button:not([disabled]),iframe"), function (x) { return x.offsetParent !== null; });
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  }
  function open(from) {
    opener = from || document.activeElement;
    var r;
    if (inline()) { if (!ov) buildInline(); r = ov; syncAdmin(ov, true); }
    else { if (!sh) buildSheet(); r = sh; syncAdmin(sh, false); }
    r.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
    void r.offsetWidth; r.classList.add("open");
    refresh();
    document.addEventListener("keydown", onKey, true);
    setTimeout(function () { var x = r.querySelector("[data-rv-x]"); if (x) try { x.focus({ preventScroll: true }); } catch (e) {} }, 60);
  }
  function close() {
    var r = cur(); if (!r) return;
    r.classList.remove("open"); r.setAttribute("aria-hidden", "true");
    document.body.style.overflow = "";
    document.removeEventListener("keydown", onKey, true);
    if (opener && opener.focus && document.body.contains(opener)) try { opener.focus({ preventScroll: true }); } catch (e) {}
  }
  links.forEach(function (a) {
    a.addEventListener("click", function (e) {
      if (e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault(); open(a);
    });
  });

  /* ---------------------------------------------------------------- local replacement + cache bust */
  function rdb() { return new Promise(function (res, rej) { var q = indexedDB.open("ak-portfolio", 1); q.onupgradeneeded = function () { if (!q.result.objectStoreNames.contains("kv")) q.result.createObjectStore("kv"); }; q.onsuccess = function () { res(q.result); }; q.onerror = function () { rej(q.error); }; }); }
  function rget(k) { return rdb().then(function (d) { return new Promise(function (r) { var x = d.transaction("kv").objectStore("kv").get(k); x.onsuccess = function () { r(x.result); }; x.onerror = function () { r(null); }; }); }); }
  function rset(k, v) { return rdb().then(function (d) { return new Promise(function (r, j) { var t = d.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = function () { r(); }; t.onerror = function () { j(t.error); }; }); }); }
  function rdel(k) { return rdb().then(function (d) { return new Promise(function (r) { var t = d.transaction("kv", "readwrite"); t.objectStore("kv").delete(k); t.oncomplete = function () { r(); }; t.onerror = function () { r(); }; }); }); }
  function useLocal(dataURL) {
    return fetch(dataURL).then(function (r) { return r.blob(); }).then(function (b) {
      if (local) URL.revokeObjectURL(local);
      local = URL.createObjectURL(b); meta = null; window.__akResumeURL = local;
      links.forEach(function (a) { a.href = local; });
    })["catch"](function () {});
  }
  /* same filename, new bytes after a publish: stamp the links with the file's last-modified */
  function bust() {
    if (PUB.indexOf("?") >= 0) return;
    fetch(PUB, { method: "HEAD", cache: "no-store" }).then(function (r) {
      var lm = r.headers.get("last-modified") || r.headers.get("etag"); if (!lm) return;
      pubUrl = PUB + "?v=" + encodeURIComponent(String(lm).replace(/\W+/g, "").slice(-12));
      links.forEach(function (a) { if (a.getAttribute("href") === PUB) a.href = pubUrl; });
    })["catch"](function () {});
  }
  function publishedTime() {
    return fetch(PUB.split("?")[0], { method: "HEAD", cache: "no-store" }).then(function (r) { var lm = r.headers.get("last-modified"); return lm ? Date.parse(lm) || 0 : 0; })["catch"](function () { return 0; });
  }
  rget(RKEY).then(function (d) {
    if (!(d && String(d).indexOf("data:") === 0)) { bust(); return; }
    return Promise.all([rget(RKEY + "-at"), publishedTime()]).then(function (v) {
      var at = Number(v[0]) || 0, pub = v[1];
      if (pub && pub > at) return Promise.all([rdel(RKEY), rdel(RKEY + "-at")]).then(bust);
      return useLocal(d);
    });
  })["catch"](bust);

  document.addEventListener("ak-admin-mode", function () { if (ov) syncAdmin(ov, true); if (sh) syncAdmin(sh, false); });
  window.AK_RESUME = { open: open, close: close };
})();
