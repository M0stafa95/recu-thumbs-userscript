// ==UserScript==
// @name         Thumbs + Names (Loader)
// @namespace    mostafa.thumbs-names
// @version      1.5.5
// @description  Loads latest Thumbs+Names from GitHub on every page load.
// @match        *://*/*
// @match        file:///*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        GM_openInTab
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        unsafeWindow
// @connect      recutrans.me
// @connect      recu.me
// @connect      camgirlfinder.net
// @connect      mediafront.net
// @connect      mmcdn.com
// @connect      raw.githubusercontent.com
// @connect      127.0.0.1
// @connect      *
// ==/UserScript==

(function () {
  'use strict';
  // Immediate Liked redirect before fetching the main script, so the
  // profile page never flashes. Respect the one-time back exception
  // set by the main script (Recent / Back to performer links).
  var m = /(^|\.)(recu\.me|recutrans\.me)$/i.test(location.hostname) ? location.pathname.match(/^\/performer\/([^/]+)\/?$/i) : null;
  if (m) {
    var skip = false;
    try {
      if (sessionStorage.getItem('rt-skip-liked') === m[1]) {
        sessionStorage.removeItem('rt-skip-liked');
        skip = true;
      }
    } catch (e) {}
    if (!skip) {
      location.replace(location.origin + '/performer/' + m[1] + '/likes');
      return;
    }
  }
  try { unsafeWindow.__rtGM = { set: GM_setValue, get: GM_getValue, del: GM_deleteValue, xhr: GM_xmlhttpRequest }; } catch (e) {}
  // postMessage bridge: main script is eval'd in page context, so passing
  // page-realm callbacks into GM_xmlhttpRequest can fail silently.
  // Only primitives cross here; GM call + callbacks stay in sandbox.
  try {
    var workerTab = null;
    var onReq = function (ev) {
      var d = ev.data;
      if (d && d.__rtOpenTab === 1 && d.url) {
        var now = Date.now();
        if (workerTab && now - (workerTab._rtOpenedAt || 0) < 10000) return;
        try {
          workerTab = GM_openInTab(String(d.url), { active: false, insert: true, setParent: true });
          if (workerTab) workerTab._rtOpenedAt = now;
        } catch (e) {}
        return;
      }
      if (d && d.__rtCloseTab === 1) {
        try { if (workerTab) workerTab.close(); } catch (e) {}
        workerTab = null;
        return;
      }
      if (!d || d.__rtReq !== 1 || !d.id || !d.url) return;
      var reply = function (ok, status, text, err) {
        var msg = { __rtRes: 1, id: d.id, ok: ok, status: status || 0, text: text || '', err: err || '' };
        try { if (ev.source && ev.source.postMessage) ev.source.postMessage(msg, '*'); } catch (e) {}
        try { unsafeWindow.postMessage(msg, '*'); } catch (e) {}
        try { window.postMessage(msg, '*'); } catch (e) {}
      };
      try {
        GM_xmlhttpRequest({
          method: 'GET', url: String(d.url), timeout: d.timeout || 20000,
          anonymous: false,
          onload: function (r) { reply(r.status >= 200 && r.status < 400, r.status, r.responseText || '', ''); },
          onerror: function (r) { reply(false, (r && r.status) || 0, '', 'network'); },
          ontimeout: function () { reply(false, 0, '', 'timeout'); },
          onabort: function () { reply(false, 0, '', 'abort'); }
        });
      } catch (e) { reply(false, 0, '', String(e && e.message || e)); }
    };
    // Listen on both sandbox and page windows: eval'd main may post to either.
    try { window.addEventListener('message', onReq); } catch (e) {}
    try { unsafeWindow.addEventListener('message', onReq); } catch (e) {}
  } catch (e) {}
  var url = 'https://raw.githubusercontent.com/M0stafa95/recu-thumbs-userscript/main/thumbs-names-general.user.js?t=' + Date.now();
  GM_xmlhttpRequest({
    method: 'GET',
    url: url,
    nocache: true,
    onload: function (r) {
      if (r.status >= 200 && r.status < 300 && r.responseText) {
        (0, eval)(r.responseText);
      }
    }
  });
})();
