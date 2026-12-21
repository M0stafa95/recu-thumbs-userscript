// ==UserScript==
// @name         Thumbs + Names (Loader)
// @namespace    mostafa.thumbs-names
// @version      1.3.0
// @description  Loads latest Thumbs+Names from GitHub on every page load.
// @match        *://recu.me/*
// @match        *://*.recu.me/*
// @match        *://recutrans.me/*
// @match        *://*.recutrans.me/*
// @match        *://camgirlfinder.net/*
// @match        *://*.camgirlfinder.net/*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
// @grant        unsafeWindow
// @connect      raw.githubusercontent.com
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
