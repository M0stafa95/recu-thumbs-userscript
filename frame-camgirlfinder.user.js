// ==UserScript==
// @name         Frame -> CamGirlFinder
// @namespace    mostafa.frame-camgirlfinder
// @version      4.0.0
// @description  Capture a video region on recutrans and auto-upload it to CamGirlFinder search via GM storage (no URL hash).
// @match        https://recutrans.me/*
// @match        https://*.recutrans.me/*
// @match        https://recu.me/*
// @match        https://*.recu.me/*
// @match        https://camgirlfinder.net/*
// @match        https://*.camgirlfinder.net/*
// @run-at       document-idle
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        GM_openInTab
// ==/UserScript==

(function () {
  'use strict';

  var SITE = 'https://camgirlfinder.net/search';
  var KEY = 'fcf_pending_image_v1';
  var POS_KEY = 'fcf_btn_pos';
  var MAX_AGE = 5 * 60 * 1000;

  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function status(msg, ms) {
    var t = document.getElementById('__fcf_st');
    if (!t) {
      t = document.createElement('div');
      t.id = '__fcf_st';
      t.style.cssText = 'position:fixed;left:50%;bottom:70px;transform:translateX(-50%);z-index:2147483647;background:#111;color:#22c55e;padding:8px 16px;border-radius:6px;font:13px system-ui;border:1px solid #22c55e;max-width:85vw;text-align:center;box-shadow:0 4px 16px #0008';
      (document.body || document.documentElement).appendChild(t);
    }
    t.textContent = msg;
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.remove(); }, ms || 6000);
  }

  /* ================= CamGirlFinder side ================= */
  if (/(^|\.)camgirlfinder\.net$/i.test(location.hostname)) {
    function waitFor(fn, ms) {
      var t0 = Date.now();
      return new Promise(function (res) {
        (function tick() {
          var v = null;
          try { v = fn(); } catch (e) {}
          if (v || Date.now() - t0 > (ms || 15000)) return res(v || null);
          setTimeout(tick, 150);
        })();
      });
    }

    function siteFileInput() {
      var inputs = document.querySelectorAll('input[type=file]');
      for (var i = 0; i < inputs.length; i++) {
        if (inputs[i].id !== '__fcf_pick') return inputs[i];
      }
      return null;
    }

    function searchButton() {
      var btns = document.querySelectorAll('button, input[type=submit]');
      for (var i = 0; i < btns.length; i++) {
        var label = (btns[i].textContent || btns[i].value || '').trim();
        if (/^search$/i.test(label)) return btns[i];
      }
      return null;
    }

    function progressMade(startPath) {
      if (location.pathname !== startPath) return true;
      var txt = (document.body && document.body.innerText) || '';
      if (/Result for Job|similar faces|results/i.test(txt) && !/No image selected/i.test(txt)) return true;
      // Preview image appeared / "No image selected" disappeared after upload.
      if (!/No image selected/i.test(txt) && document.querySelector('img[src^="blob:"], img[src^="data:image"]')) return true;
      return false;
    }

    async function submit(blob) {
      if (!blob || blob.size < 500) { status('الصورة فاضية'); return false; }
      var file = new File([blob], 'frame.jpg', { type: blob.type || 'image/jpeg', lastModified: Date.now() });
      var mk = function () { var dt = new DataTransfer(); dt.items.add(file); return dt; };
      var startPath = location.pathname;
      status('بيرفع ' + Math.round(blob.size / 1024) + ' KB...');

      var inp = await waitFor(siteFileInput, 15000);
      await sleep(400);

      // 1) File input first — most reliable with React/Vue uploaders.
      if (inp) {
        try {
          inp.files = mk().files;
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          inp.dispatchEvent(new Event('change', { bubbles: true }));
        } catch (e) {}
        await sleep(1800);
        if (progressMade(startPath)) { status('تم الرفع، بيبحث...'); return true; }
        var btn = searchButton();
        if (btn && !btn.disabled) {
          btn.click();
          await sleep(2500);
          if (progressMade(startPath)) { status('تم، بيبحث...'); return true; }
        }
      }

      // 2) Paste event (site advertises copy & paste support).
      try {
        var ev = new ClipboardEvent('paste', { clipboardData: mk(), bubbles: true, cancelable: true });
        document.dispatchEvent(ev);
        if (!ev.defaultPrevented && document.body) {
          document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: mk(), bubbles: true, cancelable: true }));
        }
      } catch (e) {}
      await sleep(2500);
      if (progressMade(startPath)) { status('تم، بيبحث...'); return true; }
      var btn2 = searchButton();
      if (btn2 && !btn2.disabled) { btn2.click(); await sleep(2500); }
      if (progressMade(startPath)) { status('تم، بيبحث...'); return true; }

      // 3) Drag & drop onto the drop zone.
      try {
        var target = (inp && inp.closest('div,label,form')) || document.body;
        ['dragenter', 'dragover', 'drop'].forEach(function (t) {
          target.dispatchEvent(new DragEvent(t, { dataTransfer: mk(), bubbles: true, cancelable: true }));
        });
      } catch (e) {}
      await sleep(2500);
      if (progressMade(startPath)) { status('تم، بيبحث...'); return true; }
      var btn3 = searchButton();
      if (btn3 && !btn3.disabled) btn3.click();

      status('اترفعت الصورة؟ لو مفيش نتائج اضغط Search أو استخدم لصق صورة', 9000);
      return false;
    }

    function dataUrlToBlob(dataUrl) {
      var parts = String(dataUrl).split(',');
      var mime = (parts[0].match(/:(.*?);/) || [])[1] || 'image/jpeg';
      var bin = atob(parts[1] || '');
      var arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      return new Blob([arr], { type: mime });
    }

    async function consumePending() {
      var pending = null;
      try { pending = GM_getValue(KEY, null); } catch (e) {}
      if (!pending || !pending.dataUrl) return;
      if (Date.now() - (pending.ts || 0) > MAX_AGE) {
        try { GM_deleteValue(KEY); } catch (e) {}
        return;
      }
      // Delete first so a reload / second tab never re-uploads the same frame.
      try { GM_deleteValue(KEY); } catch (e) {}
      try {
        await submit(dataUrlToBlob(pending.dataUrl));
      } catch (e) {
        status('فشل تحميل الصورة المحفوظة');
      }
    }

    // Manual fallback buttons.
    var pick = document.createElement('input');
    pick.type = 'file';
    pick.id = '__fcf_pick';
    pick.accept = 'image/*';
    pick.style.display = 'none';
    pick.addEventListener('change', function () {
      var file = pick.files && pick.files[0];
      if (file) submit(file);
      pick.value = '';
    });

    function mkBtn(text, bottom, onclick) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      b.style.cssText = 'position:fixed;left:12px;bottom:' + bottom + 'px;z-index:2147483647;padding:9px 14px;font:700 13px system-ui;background:#22c55e;color:#06210f;border:0;border-radius:999px;cursor:pointer;box-shadow:0 3px 10px #0007';
      b.addEventListener('click', onclick);
      return b;
    }

    var upBtn = mkBtn('اختار صورة', 12, function () { pick.click(); });
    var pasteBtn = mkBtn('لصق صورة', 58, async function () {
      try {
        var items = await navigator.clipboard.read();
        for (var i = 0; i < items.length; i++) {
          var type = items[i].types.find(function (t) { return t.indexOf('image/') === 0; });
          if (type) { submit(await items[i].getType(type)); return; }
        }
        status('مفيش صورة في الحافظة');
      } catch (e) { status('اقبل إذن الحافظة'); }
    });

    function mount() {
      var p = document.body || document.documentElement;
      [pick, upBtn, pasteBtn].forEach(function (el) { if (!el.isConnected) p.appendChild(el); });
    }
    mount();
    setInterval(mount, 800);

    if (document.readyState === 'complete') consumePending();
    else addEventListener('load', consumePending, { once: true });
    // Also poll briefly in case the tab was already open when the frame was sent.
    var polls = 0;
    var poller = setInterval(function () {
      if (++polls > 40) { clearInterval(poller); return; }
      var pending = null;
      try { pending = GM_getValue(KEY, null); } catch (e) {}
      if (pending && pending.dataUrl) { clearInterval(poller); consumePending(); }
    }, 1000);
    return;
  }

  /* ================= Recutrans side ================= */

  function send(dataUrl) {
    try {
      GM_setValue(KEY, { dataUrl: dataUrl, ts: Date.now() });
    } catch (e) {
      status('فشل حفظ الصورة للنقل');
      return;
    }
    var kb = Math.round(dataUrl.length * 0.75 / 1024);
    var opened = false;
    try {
      if (typeof GM_openInTab === 'function') { GM_openInTab(SITE, { active: true, insert: true }); opened = true; }
    } catch (e) {}
    if (!opened) {
      var w = window.open(SITE, '_blank');
      if (!w) { status('المتصفح منع فتح التاب — اسمح بالـ popups، الصورة محفوظة وهتترفع لما تفتح الموقع'); return; }
    }
    status('تم الإرسال ' + kb + ' KB');
  }

  function toJpeg(canvas) {
    var scales = [1, 0.8, 0.65, 0.5];
    for (var s = 0; s < scales.length; s++) {
      var c = canvas;
      if (scales[s] < 1) {
        c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(canvas.width * scales[s]));
        c.height = Math.max(1, Math.round(canvas.height * scales[s]));
        c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height);
      }
      var qualities = [0.92, 0.82, 0.7, 0.55];
      for (var q = 0; q < qualities.length; q++) {
        var u = c.toDataURL('image/jpeg', qualities[q]);
        if (u.length <= 1400000) return u;
      }
    }
    return null;
  }

  function loadUrl(url) {
    return new Promise(function (res) {
      var img = new Image();
      var done = false;
      var end = function () { if (!done) { done = true; res(img.naturalWidth ? img : null); } };
      img.crossOrigin = 'anonymous';
      img.onload = end;
      img.onerror = end;
      setTimeout(end, 5000);
      img.src = url;
    });
  }

  function visible(v) {
    if (!v) return false;
    var r = v.getBoundingClientRect();
    return r.width > 120 && r.height > 90;
  }

  function deepVideos() {
    var out = [];
    function walk(root) {
      root.querySelectorAll('video').forEach(function (v) { if (visible(v)) out.push(v); });
      root.querySelectorAll('*').forEach(function (el) { if (el.shadowRoot) walk(el.shadowRoot); });
    }
    try { walk(document); } catch (e) {}
    document.querySelectorAll('iframe').forEach(function (fr) {
      try { if (fr.contentDocument) walk(fr.contentDocument); } catch (e) {}
    });
    return out;
  }

  function blank(canvas) {
    try {
      var d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      var mn = 255, mx = 0;
      for (var i = 0; i < d.length; i += 400) {
        var l = (d[i] + d[i + 1] + d[i + 2]) / 3;
        if (l < mn) mn = l;
        if (l > mx) mx = l;
      }
      return mx - mn < 12;
    } catch (e) { return false; }
  }

  function selectRegion() {
    return new Promise(function (resolve) {
      var ov = document.createElement('div');
      ov.style.cssText = 'position:fixed;inset:0;z-index:2147483646;cursor:crosshair;background:rgba(0,0,0,.2)';
      var sel = document.createElement('div');
      sel.style.cssText = 'position:fixed;border:2px solid #22c55e;display:none;pointer-events:none;box-shadow:0 0 0 9999px rgba(0,0,0,.45)';
      var tip = document.createElement('div');
      tip.textContent = 'ارسم مربع حوالين الوش — Esc للإلغاء';
      tip.style.cssText = 'position:fixed;left:50%;top:14px;transform:translateX(-50%);background:#111;color:#22c55e;border:1px solid #22c55e;padding:6px 14px;border-radius:6px;font:13px system-ui;pointer-events:none';
      ov.appendChild(sel);
      ov.appendChild(tip);
      (document.body || document.documentElement).appendChild(ov);
      var sx = 0, sy = 0, drag = false;
      function kill(r) { ov.remove(); document.removeEventListener('keydown', esc, true); resolve(r); }
      function esc(e) { if (e.key === 'Escape') { e.stopPropagation(); kill(null); } }
      document.addEventListener('keydown', esc, true);
      ov.addEventListener('mousedown', function (e) {
        drag = true; sx = e.clientX; sy = e.clientY;
        tip.remove(); sel.style.display = 'block'; e.preventDefault();
      });
      ov.addEventListener('mousemove', function (e) {
        if (!drag) return;
        sel.style.left = Math.min(sx, e.clientX) + 'px';
        sel.style.top = Math.min(sy, e.clientY) + 'px';
        sel.style.width = Math.abs(e.clientX - sx) + 'px';
        sel.style.height = Math.abs(e.clientY - sy) + 'px';
      });
      ov.addEventListener('mouseup', function (e) {
        drag = false;
        var R = { L: Math.min(sx, e.clientX), T: Math.min(sy, e.clientY), R: Math.max(sx, e.clientX), B: Math.max(sy, e.clientY) };
        if (R.R - R.L < 20 || R.B - R.T < 20) return kill(null);
        kill(R);
      });
    });
  }

  function allSources() {
    var out = [];
    var vids = new Set(document.querySelectorAll('video'));
    deepVideos().forEach(function (v) { vids.add(v); });
    vids.forEach(function (el) {
      if (el.videoWidth && el.readyState >= 2) out.push({ kind: 'video', el: el });
      else if (el.poster) out.push({ kind: 'poster', el: el });
    });
    document.querySelectorAll('canvas').forEach(function (el) {
      if (el.width >= 100 && el.height >= 80 && visible(el)) out.push({ kind: 'canvas', el: el });
    });
    document.querySelectorAll('img').forEach(function (el) {
      if (el.naturalWidth >= 100 && el.naturalHeight >= 100 && visible(el)) out.push({ kind: 'img', el: el });
    });
    return out;
  }

  function fitBox(r, bw, bh, fit) {
    var cw, ch;
    if (fit === 'cover') { var s1 = Math.max(r.width / bw, r.height / bh); cw = bw * s1; ch = bh * s1; }
    else if (fit === 'contain' || fit === 'scale-down') { var s2 = Math.min(r.width / bw, r.height / bh); cw = bw * s2; ch = bh * s2; }
    else if (fit === 'none') { cw = bw; ch = bh; }
    else { cw = r.width; ch = r.height; }
    return { cx: r.left + (r.width - cw) / 2, cy: r.top + (r.height - ch) / 2, cw: cw, ch: ch };
  }

  /* Screen-capture fallback (tainted canvas / DRM / no source). */
  var stream = null, streamVid = null;
  async function ensureStream() {
    if (stream && stream.getVideoTracks().some(function (t) { return t.readyState === 'live'; })) return true;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false, preferCurrentTab: true });
      streamVid = document.createElement('video');
      streamVid.muted = true;
      streamVid.srcObject = stream;
      await streamVid.play();
      stream.getVideoTracks()[0].addEventListener('ended', function () { stream = null; });
      await sleep(500);
      return true;
    } catch (e) { stream = null; return false; }
  }

  async function screenFallback(R) {
    status('اسمح بمشاركة الشاشة (مرة واحدة للصفحة دي)');
    if (!(await ensureStream())) { status('لازم تسمح بمشاركة الشاشة'); return; }
    btn.style.visibility = 'hidden';
    var st = document.getElementById('__fcf_st');
    if (st) st.remove();
    await sleep(300);
    var fw = streamVid.videoWidth, fh = streamVid.videoHeight;
    var track = stream.getVideoTracks()[0];
    var surf = (track.getSettings && track.getSettings().displaySurface) || 'unknown';
    var dpr = window.devicePixelRatio || 1;
    var x0 = 0, y0 = 0, vw = fw, vh = fh;
    if (surf !== 'browser') {
      vw = Math.min(fw, Math.round(innerWidth * dpr));
      vh = Math.min(fh, Math.round(innerHeight * dpr));
      x0 = Math.max(0, Math.round((fw - vw) / 2));
      y0 = Math.max(0, fh - vh - x0);
    }
    var shot = document.createElement('canvas');
    shot.width = vw; shot.height = vh;
    shot.getContext('2d').drawImage(streamVid, x0, y0, vw, vh, 0, 0, vw, vh);
    btn.style.visibility = '';
    var kx = shot.width / innerWidth, ky = shot.height / innerHeight;
    var w = R.R - R.L, h = R.B - R.T;
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * kx));
    c.height = Math.max(1, Math.round(h * ky));
    c.getContext('2d').drawImage(shot, R.L * kx, R.T * ky, w * kx, h * ky, 0, 0, c.width, c.height);
    var url;
    try { url = toJpeg(c); } catch (e) { status('فشل تجهيز الصورة'); return; }
    if (!url) { status('الصورة كبيرة'); return; }
    send(url);
  }

  async function captureRegion(R) {
    var best = null, bestScore = 0;
    allSources().forEach(function (s) {
      var r = s.el.getBoundingClientRect();
      var ix = Math.min(R.R, r.right) - Math.max(R.L, r.left);
      var iy = Math.min(R.B, r.bottom) - Math.max(R.T, r.top);
      if (ix <= 0 || iy <= 0) return;
      var score = ix * iy * (s.kind === 'video' ? 1.5 : 1);
      if (score > bestScore) { best = s; bestScore = score; }
    });
    if (!best) return screenFallback(R);

    try {
      var r = best.el.getBoundingClientRect();
      var base, bw, bh, fit;
      if (best.kind === 'video') {
        bw = best.el.videoWidth; bh = best.el.videoHeight;
        base = document.createElement('canvas'); base.width = bw; base.height = bh;
        base.getContext('2d').drawImage(best.el, 0, 0);
        fit = getComputedStyle(best.el).objectFit;
      } else if (best.kind === 'canvas') {
        bw = best.el.width; bh = best.el.height;
        base = document.createElement('canvas'); base.width = bw; base.height = bh;
        base.getContext('2d').drawImage(best.el, 0, 0);
        fit = 'fill';
      } else {
        var src = best.kind === 'poster' ? best.el.poster : (best.el.currentSrc || best.el.src);
        var im = await loadUrl(src);
        if (!im) return screenFallback(R);
        bw = im.naturalWidth; bh = im.naturalHeight;
        base = document.createElement('canvas'); base.width = bw; base.height = bh;
        base.getContext('2d').drawImage(im, 0, 0);
        fit = getComputedStyle(best.el).objectFit;
      }
      if (!bw || !bh || blank(base)) return screenFallback(R);

      var box = fitBox(r, bw, bh, fit);
      var x1 = Math.max(R.L, box.cx, r.left), y1 = Math.max(R.T, box.cy, r.top);
      var x2 = Math.min(R.R, box.cx + box.cw, r.right), y2 = Math.min(R.B, box.cy + box.ch, r.bottom);
      var w = x2 - x1, h = y2 - y1;
      var c = base;
      if (w > 20 && h > 20) {
        var kx = bw / box.cw, ky = bh / box.ch;
        var z = Math.max(1, Math.min(3, 900 / Math.max(w, h)));
        c = document.createElement('canvas');
        c.width = Math.round(w * kx * z);
        c.height = Math.round(h * ky * z);
        var ctx = c.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(base, (x1 - box.cx) * kx, (y1 - box.cy) * ky, w * kx, h * ky, 0, 0, c.width, c.height);
        if (blank(c)) c = base;
      }
      var url;
      try { url = toJpeg(c); } catch (err) { return screenFallback(R); }
      if (!url) { status('الصورة كبيرة'); return; }
      send(url);
    } catch (e) {
      return screenFallback(R);
    }
  }

  async function capture() {
    var R = await selectRegion();
    if (R) captureRegion(R);
  }

  function captureFullVideo() {
    var vids = allSources().filter(function (s) { return s.kind === 'video'; });
    if (!vids.length) { status('مفيش فيديو شغال'); return; }
    vids.sort(function (a, b) {
      var ra = a.el.getBoundingClientRect(), rb = b.el.getBoundingClientRect();
      return rb.width * rb.height - ra.width * ra.height;
    });
    var r = vids[0].el.getBoundingClientRect();
    captureRegion({ L: r.left, T: r.top, R: r.right, B: r.bottom });
  }

  /* Draggable camera button (remembers position). Click = region, double-click = full frame. */
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.title = 'التقط صورة (Alt+S) — دبل كليك: الفريم كله — اسحبه لأي مكان';
  btn.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>';
  btn.style.cssText = 'position:fixed;z-index:2147483645;display:flex;align-items:center;justify-content:center;width:40px;height:40px;padding:0;background:#22c55e;color:#06210f;border:0;border-radius:999px;cursor:grab;box-shadow:0 4px 14px #0006;opacity:.85';

  function setPos(x, y) {
    x = Math.max(0, Math.min(innerWidth - 40, x));
    y = Math.max(0, Math.min(innerHeight - 40, y));
    btn.style.left = x + 'px';
    btn.style.top = y + 'px';
    btn.style.right = 'auto';
    btn.style.bottom = 'auto';
  }
  var saved = null;
  try { saved = JSON.parse(localStorage.getItem(POS_KEY) || 'null'); } catch (e) {}
  if (saved) setPos(saved[0], saved[1]);
  else setPos(innerWidth - 60, Math.round(innerHeight * 0.45));
  addEventListener('resize', function () {
    var r = btn.getBoundingClientRect();
    setPos(r.left, r.top);
  });

  var dragging = false, moved = false, ox = 0, oy = 0, px = 0, py = 0, clickTimer = null;
  btn.addEventListener('mousedown', function (e) {
    if (e.button !== 0) return;
    dragging = true; moved = false;
    var r = btn.getBoundingClientRect();
    ox = e.clientX - r.left; oy = e.clientY - r.top; px = e.clientX; py = e.clientY;
    e.preventDefault();
  });
  document.addEventListener('mousemove', function (e) {
    if (!dragging) return;
    if (Math.abs(e.clientX - px) + Math.abs(e.clientY - py) > 5) moved = true;
    if (moved) setPos(e.clientX - ox, e.clientY - oy);
  });
  document.addEventListener('mouseup', function () {
    if (!dragging) return;
    dragging = false;
    if (moved) {
      var r = btn.getBoundingClientRect();
      try { localStorage.setItem(POS_KEY, JSON.stringify([r.left, r.top])); } catch (e) {}
    }
  });
  btn.addEventListener('click', function () {
    if (moved) return;
    if (clickTimer) { clearTimeout(clickTimer); clickTimer = null; captureFullVideo(); return; }
    clickTimer = setTimeout(function () { clickTimer = null; capture(); }, 260);
  });

  function mount() { if (!btn.isConnected) (document.body || document.documentElement).appendChild(btn); }
  mount();
  setInterval(mount, 800);

  document.addEventListener('keydown', function (e) {
    var tag = (e.target && e.target.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag) || (e.target && e.target.isContentEditable)) return;
    if (e.altKey && e.key.toLowerCase() === 's') { e.preventDefault(); capture(); }
  });
})();
