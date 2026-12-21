// ==UserScript==
// @name         Recutrans inline
// @namespace    mostafa.recutrans-inline
// @version      1.1.0
// @description  Select a username on any site to preview Recutrans search results inline.
// @match        *://*/*
// @match        file:///*
// @run-at       document-end
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const HOST = 'recutrans.me';
  const ORIGIN = 'https://' + HOST;
  // Usernames only: letters, digits, underscore, dot, hyphen. No spaces/markup.
  const USERNAME_RE = /^[A-Za-z0-9_.-]{2,45}$/;

  const cleanUsername = (raw) => {
    const name = String(raw || '').trim().replace(/^@/, '');
    return USERNAME_RE.test(name) ? name : '';
  };

  const isHost = location.hostname === HOST || location.hostname.endsWith('.' + HOST);

  if (isHost) {
    // Inside the preview iframe: only act when a username was passed in the hash.
    const hashParams = new URLSearchParams(location.hash.slice(1));
    const name = cleanUsername(hashParams.get('rt') || '');
    if (!name) return;

    const css = document.createElement('style');
    css.textContent = `html,body{background:#0d0d0d!important;margin:0!important;overflow:hidden!important}
      body{padding:8px!important;box-sizing:border-box!important}
      .search-box{display:flex!important;width:100%!important}
      .search-box-result{position:static!important;width:100%!important;margin-top:6px!important;max-height:320px!important;overflow-y:auto!important}
      .search-box-result.show{display:block!important}`;
    (document.head || document.documentElement).appendChild(css);

    // Send actual content height to the parent page, addressed to its exact
    // origin (passed in the hash, referrer as fallback) instead of '*'.
    let parentOrigin = '';
    const claimed = hashParams.get('o') || '';
    try {
      const u = new URL(claimed);
      if ((u.protocol === 'https:' || u.protocol === 'http:') && u.origin === claimed) {
        parentOrigin = u.origin;
      }
    } catch (e) { /* invalid origin param */ }
    if (!parentOrigin) {
      try { parentOrigin = new URL(document.referrer).origin; } catch (e) { /* no referrer */ }
    }
    let heightQueued = false;
    const syncHeight = () => {
      if (!parentOrigin || window.parent === window || heightQueued) return;
      heightQueued = true;
      requestAnimationFrame(() => {
        heightQueued = false;
        if (!document.body) return;
        window.parent.postMessage(
          { type: 'rtHeight', height: document.body.scrollHeight },
          parentOrigin
        );
      });
    };
    if (document.body && 'ResizeObserver' in window) {
      new ResizeObserver(syncHeight).observe(document.body);
    }

    const isolate = (inp) => {
      const chain = new Set();
      let n = inp;
      while (n) { chain.add(n); n = n.parentElement; }
      document.querySelectorAll('body *').forEach((el) => {
        if (!chain.has(el) && !el.closest('.search-box-result')) {
          el.style.setProperty('display', 'none', 'important');
        }
      });
      chain.forEach((el) => {
        if (!el.style) return;
        el.style.setProperty('position', 'static', 'important');
        el.style.setProperty('overflow', 'visible', 'important');
        el.style.setProperty('height', 'auto', 'important');
        el.style.setProperty('max-height', 'none', 'important');
        el.style.setProperty('background', 'transparent', 'important');
        el.style.setProperty('padding', '0', 'important');
        el.style.setProperty('margin', '0', 'important');
        el.style.setProperty('opacity', '1', 'important');
        el.style.setProperty('transform', 'none', 'important');
        el.style.setProperty('display', 'block', 'important');
        el.style.setProperty('visibility', 'visible', 'important');
      });
      const sb = inp.closest('.search-box');
      if (sb) sb.style.setProperty('display', 'flex', 'important');
      inp.style.cssText += 'display:block!important;visibility:visible!important;opacity:1!important;width:100%!important;height:38px!important;font-size:14px!important;background:#1b1b1b!important;color:#eee!important;border:1px solid #444!important;border-radius:6px!important;padding:0 10px!important;box-sizing:border-box!important';
      syncHeight();
    };

    const type = (inp, text) => {
      isolate(inp);
      inp.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      inp.click();
      inp.focus();
      let i = 0;
      const step = () => {
        const v = text.slice(0, i);
        inp.value = v;
        inp.dispatchEvent(new InputEvent('input', {
          bubbles: true, inputType: 'insertText', data: v.slice(-1)
        }));
        inp.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: v.slice(-1) }));
        if (i++ < text.length) return setTimeout(step, 35);
        const res = document.querySelector('.search-box-result');
        if (res) { res.classList.add('show'); res.style.display = 'block'; }
        syncHeight();
      };
      step();
    };

    let tries = 0;
    const tick = () => {
      const all = [...document.querySelectorAll(
        'input.js-performer-search-suggest, input[placeholder*="Find as you type"], input[name="q"]'
      )];
      const inp = all.find((i) => i.getClientRects().length) || all[0];
      if (inp) return type(inp, name);
      if (++tries < 80) setTimeout(tick, 200);
    };
    tick();
    return;
  }

  // ---- Any other site: selection popup ----
  let box = null;
  let ifr = null;

  const closeBox = () => {
    if (box) { box.remove(); box = null; ifr = null; }
  };

  // Height messages are accepted only from our own Recutrans iframe.
  window.addEventListener('message', (e) => {
    if (!ifr || !box) return;
    if (e.origin !== ORIGIN) return;
    if (e.source !== ifr.contentWindow) return;
    if (!e.data || e.data.type !== 'rtHeight') return;
    const h = Number(e.data.height);
    if (!Number.isFinite(h)) return;
    ifr.style.height = Math.min(400, Math.max(60, h)) + 'px';
  });

  const open = (raw, rect) => {
    const name = cleanUsername(raw);
    if (!name) return;
    let url = ORIGIN + '/#rt=' + encodeURIComponent(name);
    if (location.origin && location.origin !== 'null') {
      url += '&o=' + encodeURIComponent(location.origin);
    }
    closeBox();

    box = document.createElement('div');
    const top = Math.min(window.innerHeight - 200, Math.max(10, rect.bottom + 8));
    const left = Math.min(window.innerWidth - 280, Math.max(10, rect.left));
    box.style.cssText = 'position:fixed;top:' + top + 'px;left:' + left + 'px;width:260px;' +
      'z-index:2147483647;background:#0d0d0d;border:1px solid #ffb300;border-radius:8px;' +
      'display:flex;flex-direction:column;overflow:hidden;box-shadow:0 8px 25px rgba(0,0,0,.8)';

    // Header built with DOM APIs; the username goes in via textContent only.
    const header = document.createElement('div');
    header.style.cssText = 'display:flex;gap:8px;align-items:center;padding:4px 8px;' +
      'background:#1b1b1b;font:12px system-ui;color:#eee;cursor:move;user-select:none';

    const title = document.createElement('b');
    title.textContent = name;
    title.style.cssText = 'color:#ffb300;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';

    const tabLink = document.createElement('a');
    tabLink.textContent = 'تاب ↗';
    tabLink.href = url;
    tabLink.target = '_blank';
    tabLink.rel = 'noopener noreferrer';
    tabLink.style.cssText = 'color:#8ab4f8;margin-inline-start:auto;text-decoration:none';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '✕';
    closeBtn.title = 'Close';
    closeBtn.style.cssText = 'background:none;border:0;color:#eee;cursor:pointer;' +
      'font:12px system-ui;padding:2px 4px';
    closeBtn.addEventListener('click', closeBox);

    header.append(title, tabLink, closeBtn);

    ifr = document.createElement('iframe');
    ifr.src = url;
    ifr.title = 'Recutrans search: ' + name;
    ifr.style.cssText = 'border:0;width:100%;height:65px;transition:height .15s ease';

    box.append(header, ifr);
    document.body.appendChild(box);

    // Drag by the header (pointer events, clamped to the viewport).
    header.addEventListener('pointerdown', (e) => {
      if (e.target === tabLink || e.target === closeBtn) return;
      const r = box.getBoundingClientRect();
      const dx = e.clientX - r.left;
      const dy = e.clientY - r.top;
      header.setPointerCapture(e.pointerId);
      const mv = (ev) => {
        const x = Math.min(window.innerWidth - 60, Math.max(0, ev.clientX - dx));
        const y = Math.min(window.innerHeight - 40, Math.max(0, ev.clientY - dy));
        box.style.left = x + 'px';
        box.style.top = y + 'px';
      };
      const up = () => {
        header.removeEventListener('pointermove', mv);
        header.removeEventListener('pointerup', up);
        header.removeEventListener('pointercancel', up);
      };
      header.addEventListener('pointermove', mv);
      header.addEventListener('pointerup', up);
      header.addEventListener('pointercancel', up);
      e.preventDefault();
    });
  };

  document.addEventListener('mousedown', (e) => {
    if (box && !box.contains(e.target)) closeBox();
  }, true);

  document.addEventListener('mouseup', (e) => {
    if (box && box.contains(e.target)) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const t = String(sel).trim();
    if (t) open(t, sel.getRangeAt(0).getBoundingClientRect());
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeBox();
  });
})();
