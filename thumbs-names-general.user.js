// ==UserScript==
// @name         Thumbs + Names (General)
// @namespace    mostafa.thumbs-names
// @version      4.9.53
// @description  Buttons only: RecuDown panel (docks and pushes page), Similar, Last Recent, Camera. No hiding/grid/filter modifications.
// @match        *://*/*
// @match        file:///*
// @run-at       document-start
// @grant        GM_xmlhttpRequest
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_deleteValue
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
  const RT_VERSION='4.9.53';
  const IS_CAMGIRL = /(^|\.)camgirlfinder\.net$/i.test(location.hostname);
  const IS_RECU = /(^|\.)(recu\.me|recutrans\.me)$/i.test(location.hostname);
  if (window.__thumbsNamesGeneral) return;
  window.__thumbsNamesGeneral = true;


  // CamGirlFinder: receive frame captured by Camera button, upload + search.
  if (IS_CAMGIRL) {
    const status = m => {
      const show = () => {
        let t = document.getElementById('fcf-auto-status');
        if (!t) { t = document.createElement('div'); t.id = 'fcf-auto-status';
          t.style.cssText = 'position:fixed;left:50%;bottom:70px;transform:translateX(-50%);z-index:2147483647;background:#111;color:#22c55e;padding:8px 16px;border-radius:6px;font:13px system-ui;border:1px solid #22c55e';
          (document.body || document.documentElement).appendChild(t); }
        t.textContent = m; clearTimeout(t._h); t._h = setTimeout(() => t.remove(), 6000);
      };
      if (document.body) show(); else document.addEventListener('DOMContentLoaded', show, { once: true });
    };
    const waitFor = async (fn, ms) => { const t0 = Date.now();
      while (Date.now() - t0 < (ms || 15000)) { const v = fn(); if (v) return v; await sleep(200); } return null; };
    (async () => {
      let stored = null;
      try { stored = (window.__rtGM && window.__rtGM.get) ? window.__rtGM.get('fcf_frame', null) : (typeof GM_getValue === 'function' ? GM_getValue('fcf_frame', null) : null); } catch (e) {}
      if (!stored) return;
      const b64 = typeof stored === 'string' ? stored : stored.data;
      const type = (typeof stored === 'object' && stored.type) || 'image/jpeg';
      if (!b64) return;
      let file;
      try {
        const bin = atob(b64), arr = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        if (arr.length < 500) return status('الصورة فاضية');
        file = new File([arr], 'frame.jpg', { type, lastModified: Date.now() });
      } catch (e) { return status('بيانات الصورة بايظة'); }
      status('بيرفع الصورة وبيبحث...');
      const mk = () => { const dt = new DataTransfer(); dt.items.add(file); return dt; };
      const startPath = location.pathname;
      const done = () => location.pathname !== startPath || /Result for Job/i.test((document.body || {}).innerText || '');
      const clickSearch = async () => {
        const btn = await waitFor(() => [...document.querySelectorAll('button,input[type=submit]')]
          .find(b => /^search$/i.test((b.textContent || b.value || '').trim()) && !b.disabled), 6000);
        if (btn && !done()) { btn.click(); return true; }
        return false;
      };
      // 1) File input (primary)
      const inp = await waitFor(() => document.querySelector('input[type=file]'));
      if (inp) {
        try { inp.files = mk().files; } catch (e) {}
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.dispatchEvent(new Event('change', { bubbles: true }));
        await sleep(1200);
        if (done() || await clickSearch()) {
          try { if (window.__rtGM && window.__rtGM.del) window.__rtGM.del('fcf_frame'); else GM_deleteValue('fcf_frame'); } catch (e) {}
          return status('تم — بيبحث بالصورة');
        }
      }
      // 2) Paste event (site supports copy & paste)
      try {
        const ev = new ClipboardEvent('paste', { clipboardData: mk(), bubbles: true, cancelable: true });
        document.dispatchEvent(ev);
        if (!ev.defaultPrevented && document.body)
          document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: mk(), bubbles: true, cancelable: true }));
      } catch (e) {}
      await sleep(2000);
      if (done() || await clickSearch()) {
        try { if (window.__rtGM && window.__rtGM.del) window.__rtGM.del('fcf_frame'); else GM_deleteValue('fcf_frame'); } catch (e) {}
        return status('تم — بيبحث بالصورة');
      }
      // 3) Drag & drop on the upload box
      try {
        const target = (inp && inp.closest('div,label,form')) || document.body;
        for (const t of ['dragenter', 'dragover', 'drop'])
          target.dispatchEvent(new DragEvent(t, { dataTransfer: mk(), bubbles: true, cancelable: true }));
      } catch (e) {}
      await sleep(2000);
      if (done() || await clickSearch()) {
        try { if (window.__rtGM && window.__rtGM.del) window.__rtGM.del('fcf_frame'); else GM_deleteValue('fcf_frame'); } catch (e) {}
        return status('تم — بيبحث بالصورة');
      }
      status('مقدرتش أرفع تلقائي — الصق الصورة يدويًا (Ctrl+V)');
    })();
    return;
  }

  // Video actions: RecuDown + Last Recent + Camera, top-right over video AND bottom-right.
  (function(){
    if(window.top!==window.self||window.__recuActionsMerged)return;window.__recuActionsMerged=true;
    const isVideo=()=>/\/video\/[^/]+/.test(location.pathname)||new URLSearchParams(location.search).has('video');
    const performer=()=>{const a=location.pathname.replace(/^\/+|\/+$/g,'').split('/');if(a[0]==='performer'&&a[1])return decodeURIComponent(a[1]);if(a[1]==='video'&&a[0])return decodeURIComponent(a[0]);return'';};
    const fmt=sec=>{if(!Number.isFinite(sec)||sec<=0)return'';sec=Math.floor(sec);return[Math.floor(sec/3600),Math.floor(sec%3600/60),sec%60].map(v=>String(v).padStart(2,'0')).join(':');};
    const duration=()=>{const v=document.querySelector('video,iframe')||document.querySelector('h1');if(v&&Number.isFinite(v.duration)&&v.duration>0)return fmt(v.duration);for(const el of document.querySelectorAll('span,div,li,p,time')){if(el.children.length>2)continue;const t=(el.textContent||'').trim();const m=t.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/);if(m){const n=String(m[1]||0).padStart(2,'0')+':'+m[2].padStart(2,'0')+':'+m[3];if(n!=='00:00:00')return n;}}return'';};
    const toast=msg=>{let t=document.getElementById('recu-actions-toast');if(!t){t=document.createElement('div');t.id='recu-actions-toast';t.style.cssText='position:fixed;right:24px;bottom:150px;z-index:2147483647;padding:8px 14px;border-radius:8px;background:#111;color:#22c55e;border:1px solid #22c55e;font:600 13px system-ui;opacity:0;transition:opacity .16s;pointer-events:none';document.body.appendChild(t);}t.textContent=msg;t.style.opacity='1';clearTimeout(t._h);t._h=setTimeout(()=>t.style.opacity='0',2500);};
    const exactTitle=()=>{const m=document.querySelector('meta[property="og:title"]');const t=(m&&m.content||'').trim();if(t)return t;const h=document.querySelector('h1');return ((h&&h.textContent)||document.title||'').trim().replace(/\s+/g,' ');};
    const parseTime=s=>{s=String(s||'').trim();if(!s)return null;const m=s.match(/^(\d{1,2}):(\d{2}):(\d{2})$/);if(!m)return null;if(+m[2]>59||+m[3]>59)return null;return (+m[1])*3600+(+m[2])*60+(+m[3]);};const maskTime=v=>{let d=String(v||'').replace(/\D/g,'').replace(/^0+(?=\d)/,'');if(!d)return '';d=d.slice(-6).padStart(6,'0');return d.slice(0,2)+':'+d.slice(2,4)+':'+d.slice(4,6);};const normalizeTime=v=>{const m=String(v||'').match(/^(\d{2}):(\d{2}):(\d{2})$/);if(!m)return v;let t=Math.min(359999,(+m[1])*3600+(+m[2])*60+(+m[3]));return[Math.floor(t/3600),Math.floor(t%3600/60),t%60].map(x=>String(x).padStart(2,'0')).join(':');};
    const sizeBytes=async durSec=>{
      const gm=(typeof GM_xmlhttpRequest==='function')?GM_xmlhttpRequest:(window.__rtGM&&window.__rtGM.xhr);
      const gmGet=u=>new Promise(res=>{if(!gm)return res('');try{gm({method:'GET',url:u,timeout:8000,onload:r=>res(r&&r.status<400?String(r.responseText||''):''),onerror:()=>res(''),ontimeout:()=>res('')});}catch(e){res('');}});
      // GM first: plain fetch to the CDN playlist is CORS/protection
      // blocked and a resolved-but-not-ok fetch used to return ''
      // with no GM retry, so no size ever appeared (2026-12-24).
      const get=async u=>{const viaGm=await gmGet(u);if(viaGm)return viaGm;try{const r=await fetch(u,{credentials:'include'});return r.ok?await r.text():'';}catch(e){return '';}};
      const head=u=>new Promise(res=>{const done=n=>res(n||0);if(gm){try{gm({method:'HEAD',url:u,timeout:8000,onload:r=>{const m=String(r&&r.responseHeaders||'').match(/content-length:\s*(\d+)/i);done(m?+m[1]:0);},onerror:()=>done(0),ontimeout:()=>done(0)});return;}catch(e){}}fetch(u,{method:'HEAD',credentials:'include'}).then(r=>done(+r.headers.get('content-length')||0)).catch(()=>done(0));});
      const unesc=t=>String(t||'').replace(/\\u002[fF]/g,'/').replace(/\\\//g,'/').replace(/&amp;/g,'&').replace(/\\u0026/g,'&');
      // The site's own download menu prints exact sizes per quality
      // ("Download 720p (8.6 GB)"); that beats any playlist maths.
      const menuSize=()=>{let best=0;const scan=t=>{for(const m of String(t||'').matchAll(/(?:1080p|720p|480p|360p|full\s*hd|hd|sd)[^0-9]{0,24}([\d]+(?:[.,]\d+)?)\s*(GB|MB)/gi)){const n=parseFloat(m[1].replace(',','.'))*(/gb/i.test(m[2])?1073741824:1048576);if(n>best)best=n;}};try{scan(document.body?document.body.innerText:'');scan(unesc(document.documentElement.innerHTML));}catch(e){}return Math.round(best);};
      const discover=()=>{const found=new Set();const add=u=>{if(u&&String(u).includes('.m3u8'))found.add(String(u));};
        try{performance.getEntriesByType('resource').forEach(e=>add(e.name));}catch(e){}
        document.querySelectorAll('video,source').forEach(v=>{add(v.currentSrc||v.src);});
        document.querySelectorAll('iframe').forEach(f=>{try{const w=f.contentWindow;if(w){w.performance.getEntriesByType('resource').forEach(e=>add(e.name));w.document.querySelectorAll('video,source').forEach(v=>add(v.currentSrc||v.src));add(unesc(w.document.documentElement.innerHTML).match(/https?:[^\s"'<>]+\.m3u8[^\s"'<>]*/i)?.[0]);}}catch(e){}});
        const html=unesc(document.documentElement.innerHTML);
        for(const m of html.matchAll(/https?:[^\s"'<>]+\.m3u8[^\s"'<>]*/gi))add(m[0]);
        for(const m of html.matchAll(/["']([^"'\s<>]+\.m3u8[^"'\s<>]*)["']/gi)){try{add(new URL(m[1],location.href).href);}catch(e){}}
        return [...found];};
      const sampleSegs=async(lines,base,total)=>{const segs=[];let d=0;for(let i=0;i<lines.length;i++){const m=lines[i].match(/#EXTINF:([0-9.]+)/);if(m){d=+m[1];const uri=(lines.slice(i+1).find(x=>x.trim()&&!x.trim().startsWith('#'))||'').trim();if(uri)segs.push({uri:new URL(uri,base).href,dur:d});}}
        if(!segs.length||total<=0)return 0;
        // Spread samples (start/middle/end): first segments alone
        // overstate a low-bitrate file (intro runs hotter).
        const picks=[...new Set([0,Math.floor(segs.length/4),Math.floor(segs.length/2),Math.floor(3*segs.length/4),segs.length-1])].map(i=>segs[i]);
        let bytes=0,secs=0;for(const seg of picks){const n=await head(seg.uri);if(n){bytes+=n;secs+=seg.dur;}}
        return bytes&&secs?Math.round(bytes/secs*total):0;};
      const fromPlaylist=async u=>{const txt=await get(u);if(!txt.includes('#EXTM3U'))return 0;const lines=txt.split(/\r?\n/);
        let best=null;for(let i=0;i<lines.length;i++){if(!lines[i].includes('#EXT-X-STREAM-INF'))continue;const avg=lines[i].match(/AVERAGE-BANDWIDTH=(\d+)/i),peak=lines[i].match(/(?<![\w-])BANDWIDTH=(\d+)/i);const bw=avg?+avg[1]:(peak?+peak[1]:0);const uri=(lines.slice(i+1).find(x=>x.trim()&&!x.trim().startsWith('#'))||'').trim();if(bw&&uri&&(!best||bw>best.bw))best={bw,avg:!!avg,uri:new URL(uri,u).href};}
        if(best){const media=await get(best.uri);const ext=[...media.matchAll(/#EXTINF:([0-9.]+)/g)].reduce((a,m)=>a+ +m[1],0);const dur=ext>0?ext:durSec;
          if(best.avg&&dur)return Math.round(best.bw*dur/8);
          // Peak BANDWIDTH alone overstates ~3x; sample real segments.
          const sampled=await sampleSegs(media.split(/\r?\n/),best.uri,dur);if(sampled)return sampled;
          return dur?Math.round(best.bw*dur/8):0;}
        const total=[...txt.matchAll(/#EXTINF:([0-9.]+)/g)].reduce((a,m)=>a+ +m[1],0);
        return sampleSegs(lines,u,total>0?total:durSec);};
      try{
        const fromMenu=menuSize();if(fromMenu)return fromMenu;
        // The playlist is fetched only once the player wakes (thumb
        // capture nudges it), so a single look at panel-open found
        // nothing. Rediscover while the panel is open.
        const tried=new Set();
        for(let attempt=0;attempt<14;attempt++){
          for(const u of discover().slice(-8).reverse()){
            if(tried.has(u))continue;tried.add(u);
            const b=await fromPlaylist(u);if(b)return b;
          }
          const m2=menuSize();if(m2)return m2;
          await new Promise(r=>setTimeout(r,700));
        }
      }catch(e){}
      return 0;};
    const fmtSize=b=>b>=1073741824?(b/1073741824).toFixed(2)+' GB':(b/1048576).toFixed(1)+' MB';
    function openPanel(){
      document.getElementById('recu-panel')?.remove();
      const v=videoEl();const durSec=v&&Number.isFinite(v.duration)&&v.duration>0?v.duration:(parseTime(duration())||0);
      // Push layout: panel docks right and page content (incl. player)
      // shrinks into the remaining width, so the video stays fully visible
      // and clickable while picking Start/End. No dim overlay over video.
      const prevMargin=document.body.style.marginRight,prevTransition=document.body.style.transition;
      document.getElementById('recu-panel-push')?.remove();
      const pushStyle=document.createElement('style');pushStyle.id='recu-panel-push';
      pushStyle.textContent='body{margin-right:min(440px,42vw)!important;transition:margin-right .18s ease}video,iframe{max-width:100%!important}';
      document.head.appendChild(pushStyle);
      const wrap=document.createElement('div');wrap.id='recu-panel';
      wrap.style.cssText='position:fixed;top:0;right:0;bottom:0;z-index:2147483000;background:none;display:flex;justify-content:flex-end;font-family:"Segoe UI",system-ui,sans-serif;pointer-events:none';
      const card=document.createElement('div');
      card.style.cssText='width:min(440px,42vw);height:100%;overflow:auto;background:#0B0E14;color:#E6EDF7;padding:22px;box-sizing:border-box;box-shadow:-18px 0 50px rgba(0,0,0,.5);pointer-events:auto';
      card.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center"><div style="font-size:19px;font-weight:700">Add download</div><button id="rp-x" style="background:none;border:0;color:#8FA3BF;font-size:20px;cursor:pointer">✕</button></div>'
      +'<div style="color:#8FA3BF;font-size:13px;margin:6px 0 16px">Title, duration, size and thumbnail are detected automatically.</div>'
      +'<div style="display:flex;gap:14px;background:#121826;border:1px solid #1E2534;border-radius:12px;padding:14px;align-items:center"><div id="rp-thumb" style="width:128px;height:72px;border-radius:8px;background:linear-gradient(135deg,#334155,#1E293B);flex:none;display:flex;align-items:center;justify-content:center;color:#fff;font-size:20px;overflow:hidden">▶</div><div style="min-width:0"><div id="rp-title" style="font-weight:600;line-height:1.35"></div><div id="rp-meta" style="color:#8FA3BF;font-size:13px;margin-top:6px"></div><div style="color:#4ADE80;font-size:12px;margin-top:4px">✓ Detected · v'+RT_VERSION+'</div></div></div>'
      +'<div id="rp-modes" style="display:flex;background:#121826;border:1px solid #1E2534;border-radius:10px;padding:4px;margin-top:16px"></div>'
      +'<div id="rp-body" style="margin-top:14px"></div>'
      +'<div id="rp-err" style="color:#F87171;font-size:13px;min-height:18px;margin-top:10px"></div>'
      +'<button id="rp-send" style="width:100%;background:#2563EB;color:#fff;border:0;border-radius:10px;padding:14px;font-weight:700;font-size:15px;cursor:pointer;margin-top:6px">Add to Queue</button>';
      wrap.appendChild(card);document.body.appendChild(wrap);
      card.querySelector('#rp-title').textContent=exactTitle();
      const meta=card.querySelector('#rp-meta');meta.textContent=fmt(durSec);
      window.__rpSizeBytes=0;window.__rpSizePromise=sizeBytes(durSec).then(b=>{window.__rpSizeBytes=b||0;if(b)meta.textContent=fmt(durSec)+'  ·  ≈ '+fmtSize(b);return b;});
      // One real frame of this video, never the storyboard grid. The player
      // often has no decoded frame at click time (poster only), so keep
      // retrying on media events + polling, and nudge loading (muted,
      // restored afterwards) until a frame is captured.
      (function captureThumb(){
        const th=card.querySelector('#rp-thumb');let done=false,tempShown=false,tries=0;window.__rpThumbUrl='';
        const show=(src,final)=>{if(done||!src||!document.body.contains(th))return false;if(/^https?:/i.test(src))window.__rpThumbUrl=src;if(final)done=true;else tempShown=true;const img=document.createElement('img');img.src=src;img.alt='';img.style.cssText='width:100%;height:100%;object-fit:cover;display:block';th.textContent='';th.appendChild(img);return true;};
        // Storyboard seam detection: a contact sheet's total ratio is a normal
        // 16:9, so ratio alone never crops it. Cell boundaries are sharp
        // discontinuities; score candidate column/row counts by seam strength
        // vs the image baseline and crop the centre cell to one frame.
        const detectGrid=img=>{try{
          const W=Math.min(img.naturalWidth,640),H=Math.max(1,Math.round(img.naturalHeight*W/img.naturalWidth));
          if(W<160||H<90)return null;
          const c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');x.drawImage(img,0,0,W,H);
          const d=x.getImageData(0,0,W,H).data;
          const col=new Float64Array(W),row=new Float64Array(H);
          for(let j=0;j<H;j++)for(let i=1;i<W;i++){const o=(j*W+i)*4,q=o-4;col[i]+=Math.abs(d[o]-d[q])+Math.abs(d[o+1]-d[q+1])+Math.abs(d[o+2]-d[q+2]);}
          for(let j=1;j<H;j++)for(let i=0;i<W;i++){const o=(j*W+i)*4,q=o-W*4;row[j]+=Math.abs(d[o]-d[q])+Math.abs(d[o+1]-d[q+1])+Math.abs(d[o+2]-d[q+2]);}
          const base=a=>{let t=0;for(let i=2;i<a.length-2;i++)t+=a[i];return t/Math.max(1,a.length-4)||1;};
          const cb=base(col),rb=base(row);
          const score=(a,n,len,b)=>{let t=0;for(let k=1;k<n;k++){const p=Math.round(k*len/n);t+=Math.max(a[p-1]||0,a[p]||0,a[p+1]||0);}return t/(n-1)/b;};
          // Largest count whose seams are nearly as strong as the best:
          // a 2-split seam is also a seam of the true 4-split, so plain
          // argmax undercounts columns.
          const pick=(a,len,b)=>{const sc=[];let best=0;for(let n=2;n<=6;n++){sc[n]=score(a,n,len,b);if(sc[n]>best)best=sc[n];}
            if(best<2.6)return 1;let n=1;for(let k=2;k<=6;k++)if(sc[k]>=best*0.72)n=k;return n;};
          const cols=pick(col,W,cb),rows=pick(row,H,rb);
          if(cols===1&&rows===1)return null;
          // A real grid has both directions; one weak direction still crops.
          return{cols,rows};
        }catch(e){return 'tainted';}};
        const cropCentre=(img,g)=>{const cw=img.naturalWidth/g.cols,ch=img.naturalHeight/g.rows,c=document.createElement('canvas');c.width=640;c.height=360;const cx2=c.getContext('2d');cx2.imageSmoothingEnabled=true;cx2.imageSmoothingQuality='high';cx2.drawImage(img,cw*Math.floor(g.cols/2),ch*Math.floor(g.rows/2),cw,ch,0,0,640,360);return c.toDataURL('image/jpeg',.92);};
        // Verify a candidate actually loads (broken poster/og used to leave
        // a blank box and block every later fallback). Storyboard grids are
        // centre-cropped to one cell so the panel shows a single frame.
        const showCandidate=url=>new Promise(res=>{let settled=false;const fin=v=>{if(!settled){settled=true;res(v);}};setTimeout(()=>fin(false),4000);
          if(done||tempShown||!url)return fin(false);
          let abs;try{abs=new URL(url,location.href).href;}catch(e){return fin(false);}
          if(/logo|recu-og|warning/i.test(abs))return fin(false);
          const viaBytes=()=>{ // referrer/CORS-blocked or tainted: fetch bytes via GM
            try{const req=(typeof GM_xmlhttpRequest==='function')?GM_xmlhttpRequest:(window.__rtGM&&window.__rtGM.xhr);
              if(!req)return fin(false);
              req({method:'GET',url:abs,responseType:'blob',timeout:6000,onload:r=>{const b=r&&r.response;
                if(!b||b.size<500)return fin(false);
                const fr=new FileReader();fr.onload=()=>{const im2=new Image();im2.onload=()=>{if(im2.naturalWidth<80||im2.naturalHeight<45)return fin(false);window.__rpThumbUrl=abs;const g=detectGrid(im2);fin(show(g&&g!=='tainted'?cropCentre(im2,g):fr.result,false));};im2.onerror=()=>fin(false);im2.src=fr.result;};fr.onerror=()=>fin(false);fr.readAsDataURL(b);},
                onerror:()=>fin(false),ontimeout:()=>fin(false)});}catch(e){fin(false);}};
          const img=new Image();
          img.onload=()=>{if(done||tempShown||img.naturalWidth<80||img.naturalHeight<45)return fin(false);window.__rpThumbUrl=abs;
            const g=detectGrid(img);
            if(g==='tainted')return viaBytes();
            try{return fin(show(g?cropCentre(img,g):abs,false));}catch(e){return viaBytes();}};
          img.onerror=viaBytes;
          img.src=abs;
        });
        const candidates=()=>{const out=[],seen=new Set();
          const push=u=>{if(!u||typeof u!=='string')return;u=u.replace(/\\\//g,'/').replace(/\\u002[fF]/g,'/').trim();if(!u||/logo|recu-og|warning|avatar|icon|sprite/i.test(u))return;try{u=new URL(u,location.href).href;}catch(e){return;}if(!seen.has(u)){seen.add(u);out.push(u);}
            // Larger variant after the original, never instead of it.
            const big=u.replace(/(\d{2,4})x(\d{2,4})/,(m,w,h)=>+w<640?'640x360':m).replace(/_(?:160|240|320|480)(?=\.(?:jpe?g|png|webp))/i,'_640');
            if(big!==u&&!seen.has(big)){seen.add(big);out.push(big);}};
          const pushSrcset=v=>{if(v)String(v).split(',').forEach(part=>push(part.trim().split(/\s+/)[0]));};
          document.querySelectorAll('video').forEach(vv=>push(vv.poster));
          document.querySelectorAll('iframe').forEach(f=>{try{f.contentDocument&&f.contentDocument.querySelectorAll('video').forEach(vv=>push(vv.poster));}catch(e){}});
          document.querySelectorAll('meta[property="og:image"],meta[name="twitter:image"],meta[property="og:image:secure_url"]').forEach(m=>push(m.content));
          document.querySelectorAll('script[type="application/ld+json"]').forEach(sc=>{try{const j=JSON.parse(sc.textContent);(Array.isArray(j)?j:[j]).forEach(o=>{if(o&&o.thumbnailUrl)(Array.isArray(o.thumbnailUrl)?o.thumbnailUrl:[o.thumbnailUrl]).forEach(push);});}catch(e){}});
          // Every image the page itself references, incl. lazy/srcset/background.
          [...document.querySelectorAll('img,source')].forEach(i=>{push(i.currentSrc||i.src);pushSrcset(i.srcset);['data-src','data-original','data-lazy-src','data-thumb','data-poster'].forEach(a=>push(i.getAttribute&&i.getAttribute(a)));});
          [...document.querySelectorAll('[style*="background"]')].forEach(el=>{const m=(el.getAttribute('style')||'').match(/url\(["']?([^"')]+)["']?\)/i);if(m)push(m[1]);});
          const vid=(location.pathname.match(/\/video\/([^/]+)/)||[])[1];
          try{performance.getEntriesByType('resource').map(e=>e.name).filter(u=>/\.(jpe?g|png|webp)(\?|$)/i.test(u)).slice(-30).reverse().forEach(push);}catch(e){}
          // Escaped image URLs embedded in page JSON/scripts (poster/storyboard
          // often only exist there before the player wakes).
          try{const html=document.documentElement.innerHTML.replace(/\\\//g,'/').replace(/\\u002[fF]/g,'/');
            const urls=html.match(/https?:\/\/[^"'\s<>]+\.(?:jpe?g|png|webp)(?:\?[^"'\s<>]*)?/gi)||[];
            urls.filter(u=>(vid&&u.includes(vid))||/thumb|preview|storyboard|poster|snapshot/i.test(u)).slice(0,24).forEach(push);}catch(e){}
          // This video's own images first, then the rest.
          return out.sort((a,b)=>((vid&&b.includes(vid))?1:0)-((vid&&a.includes(vid))?1:0)).slice(0,40);};
        const registerCandidate=u=>new Promise(res=>{let abs;try{abs=new URL(u,location.href).href;}catch(e){return res(false);}if(/logo|recu-og|warning/i.test(abs))return res(false);const i=new Image();i.onload=()=>{if(i.naturalWidth){window.__rpThumbUrl=abs;res(true);}else res(false);};i.onerror=()=>{try{const req=(typeof GM_xmlhttpRequest==='function')?GM_xmlhttpRequest:(window.__rtGM&&window.__rtGM.xhr);if(!req)return res(false);req({method:'GET',url:abs,responseType:'blob',timeout:6000,onload:r=>{const b=r&&r.response;if(b&&b.size>500){window.__rpThumbUrl=abs;res(true);}else res(false);},onerror:()=>res(false),ontimeout:()=>res(false)});}catch(e){res(false);}};i.src=abs;});
        let fbBusy=false,fbTries=0;const fallback=async()=>{if(fbBusy||done||tempShown)return;fbBusy=true;try{for(const u of candidates()){if(!window.__rpThumbUrl)await registerCandidate(u);if(done||tempShown){if(window.__rpThumbUrl)return;continue;}if(await showCandidate(u))return;}}finally{fbBusy=false;}
          // Poster/resources often appear only after the player wakes: keep
          // retrying while the panel is open instead of one shot at click.
          if(!done&&!tempShown&&document.body.contains(th)&&++fbTries<=20)setTimeout(fallback,1000);};
        window.__rpThumbRegister=()=>window.__rpThumbUrl?Promise.resolve(window.__rpThumbUrl):fallback().then(()=>window.__rpThumbUrl||'');
        const grab=()=>{const vv=videoEl()||v;if(!vv||done)return false;
          try{if(vv.videoWidth&&vv.readyState>=2){const c=document.createElement('canvas');c.width=320;c.height=180;const x=c.getContext('2d');const sc=Math.max(320/vv.videoWidth,180/vv.videoHeight);x.drawImage(vv,(320-vv.videoWidth*sc)/2,(180-vv.videoHeight*sc)/2,vv.videoWidth*sc,vv.videoHeight*sc);
            const d=x.getImageData(0,0,320,180).data;let sum=0;for(let i=0;i<d.length;i+=1600)sum+=d[i]+d[i+1]+d[i+2];
            if(sum>200)return show(c.toDataURL('image/jpeg',.85),true);}}catch(e){}
          return false;};
        if(grab()){fallback();return;} // frame shown; still register a sendable thumb URL
        fallback(); // immediate, in parallel with frame capture below
        const vv=videoEl()||v;if(!vv)return;
        const wasPaused=vv.paused,wasMuted=vv.muted;
        const restore=()=>{try{if(wasPaused&&!vv.paused)vv.pause();vv.muted=wasMuted;}catch(e){}};
        const attempt=()=>{if(done){restore();return;}if(grab()){restore();return;}
          if(++tries>40||!document.body.contains(th)){restore();fallback();return;}setTimeout(attempt,300);};
        ['loadeddata','canplay','seeked','playing','timeupdate'].forEach(ev=>vv.addEventListener(ev,()=>{if(grab())restore();}));
        try{vv.muted=true;const pr=vv.play();if(pr&&pr.catch)pr.catch(()=>{});}catch(e){}
        setTimeout(attempt,300);
      })();
      let mode='full';const rows=[{s:'',e:''}];
      const modesEl=card.querySelector('#rp-modes'),body=card.querySelector('#rp-body'),err=card.querySelector('#rp-err'),sendBtn=card.querySelector('#rp-send');
      const inputCss='background:#0B0E14;border:1px solid #2E3B55;border-radius:8px;padding:9px 12px;color:#E6EDF7;width:100%;min-width:0;font:14px "Segoe UI",system-ui;text-align:center;box-sizing:border-box';
      function renderModes(){modesEl.innerHTML='';[['full','Full Video'],['clip','Clip'],['multi','Multi-Clip']].forEach(([m,label])=>{const b=document.createElement('button');b.textContent=label;b.style.cssText='flex:1;padding:9px;border:0;border-radius:8px;cursor:pointer;font:600 13px "Segoe UI",system-ui;'+(mode===m?'background:#2563EB;color:#fff':'background:none;color:#B8C4D8');b.onclick=()=>{mode=m;render();};modesEl.appendChild(b);});}
      function clipRow(i){
        const box=document.createElement('div');box.style.cssText='background:#121826;border:1px solid #1E2534;border-radius:12px;padding:14px;margin-top:10px';
        const len=()=>{const s=parseTime(rows[i].s),e=parseTime(rows[i].e);return s!=null&&e!=null&&e>s&&(!durSec||e<=durSec+1)?'Length '+fmt(e-s):'';};const validateRow=()=>{const s=parseTime(rows[i].s),e=parseTime(rows[i].e);if(s!=null&&e!=null&&e<=s)err.textContent='Clip '+(i+1)+': End must be after Start.';else if(/^Clip \d+: End must/.test(err.textContent))err.textContent='';};
        box.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center"><b>Clip '+(i+1)+'</b><span class="rp-len" style="color:#8FA3BF;font-size:13px"></span></div>';
        const line=document.createElement('div');line.style.cssText='display:grid;grid-template-columns:44px 1fr auto;gap:8px;margin-top:10px;align-items:center';
        const mk=(label,key)=>{const lab=document.createElement('span');lab.textContent=label;lab.style.cssText='color:#8FA3BF;font-size:13px';const inp=document.createElement('input');inp.value=rows[i][key];inp.style.cssText=inputCss;inp.autocomplete='off';inp.addEventListener('input',()=>{const masked=maskTime(inp.value);inp.value=masked;rows[i][key]=masked;box.querySelector('.rp-len').textContent=len();totals();validateRow();});inp.addEventListener('blur',()=>{const n=normalizeTime(inp.value);inp.value=n;rows[i][key]=n;box.querySelector('.rp-len').textContent=len();totals();validateRow();});inp.addEventListener('keydown',e=>e.stopPropagation());const now=document.createElement('button');now.textContent='Now';now.title='Use current player time';now.style.cssText='background:#1E2534;color:#B8C4D8;border:0;border-radius:8px;padding:9px 10px;cursor:pointer;font-size:12px';now.onclick=()=>{let best=null;const consider=v=>{if(v&&Number.isFinite(v.currentTime)&&(!best||v.currentTime>best.currentTime))best=v;};document.querySelectorAll('video').forEach(consider);document.querySelectorAll('iframe').forEach(f=>{try{f.contentDocument&&f.contentDocument.querySelectorAll('video').forEach(consider);}catch(e){}});const t=best?best.currentTime:0;rows[i][key]=t>0?fmt(Math.min(t,359999)):'00:00:00';inp.value=rows[i][key];box.querySelector('.rp-len').textContent=len();totals();validateRow();if(!(t>0))toast('المشغل واقف — اتملت 00:00:00');};line.append(lab,inp,now);};
        mk('Start','s');mk('End','e');
        if(mode==='multi'&&rows.length>1){const del=document.createElement('button');del.textContent='✕';del.style.cssText='background:none;border:0;color:#F87171;cursor:pointer;font-size:15px';del.onclick=()=>{rows.splice(i,1);render();};line.appendChild(del);}
        box.appendChild(line);box.querySelector('.rp-len').textContent=len();return box;
      }
      const totalsEl=document.createElement('div');totalsEl.style.cssText='display:flex;justify-content:space-between;color:#B8C4D8;font-size:13px;margin-top:12px';
      function totals(){if(mode!=='multi'){totalsEl.textContent='';return;}let n=0,sec=0;rows.forEach(r=>{const s=parseTime(r.s),e=parseTime(r.e);if(s!=null&&e!=null&&e>s&&(!durSec||e<=durSec+1)){n++;sec+=e-s;}});totalsEl.innerHTML='<span>'+n+' clips</span><span>Total clips duration '+fmt(sec)+'</span>';}
      function render(){renderModes();body.innerHTML='';err.textContent='';
        if(mode!=='full'){const list=mode==='clip'?[0]:rows.map((_,i)=>i);list.forEach(i=>body.appendChild(clipRow(i)));
          if(mode==='multi'){const add=document.createElement('button');add.textContent='+ Add clip';add.style.cssText='background:none;border:0;color:#60A5FA;font-size:14px;cursor:pointer;margin-top:14px;padding:0';add.onclick=()=>{rows.push({s:'',e:''});render();};body.appendChild(add);body.appendChild(totalsEl);totals();}}
        sendBtn.textContent=mode==='multi'?'Add clips to Queue':'Add to Queue';}
      const close=()=>{wrap.remove();pushStyle.remove();document.body.style.marginRight=prevMargin;document.body.style.transition=prevTransition;document.removeEventListener('keydown',esc,true);};
      const sitePopup=()=>[...document.querySelectorAll('dialog[open],[role="dialog"],[aria-modal="true"],.modal,.popup,.popover,[class*="modal"],[class*="popup"]')].some(el=>!wrap.contains(el)&&el.offsetParent!==null&&el.getBoundingClientRect().width>80&&el.getBoundingClientRect().height>40);
      const esc=e=>{if(e.key!=='Escape')return;if(sitePopup())return;e.stopPropagation();close();};
      document.addEventListener('keydown',esc,true);
      card.querySelector('#rp-x').onclick=close;
      // No outside-click close: clicking/seeking the player must keep panel open.
      sendBtn.onclick=async()=>{
        let spec='full';
        if(mode!=='full'){const list=mode==='clip'?[rows[0]]:rows.filter(r=>r.s.trim()||r.e.trim());
          if(!list.length){err.textContent='Fill at least one clip.';return;}
          const parts=[];
          for(let i=0;i<list.length;i++){const s=parseTime(list[i].s),e=parseTime(list[i].e);
            if(s==null||e==null){err.textContent='Clip '+(i+1)+': enter a valid Start and End.';return;}if(e<=s){err.textContent='Clip '+(i+1)+': End must be after Start.';return;}
            if(durSec&&e>durSec+1){err.textContent='Clip '+(i+1)+' ends after the video.';return;}
            parts.push(fmt(s)+'-'+fmt(e));}
          spec=mode+':'+parts.join(',');}
        sendBtn.disabled=true;err.textContent='';
        try{if(!window.__rpSizeBytes&&window.__rpSizePromise)await Promise.race([window.__rpSizePromise,new Promise(r=>setTimeout(r,8000))]);}catch(e){}try{if(!window.__rpThumbUrl&&window.__rpThumbRegister)await Promise.race([window.__rpThumbRegister(),new Promise(r=>setTimeout(r,3000))]);}catch(e){}
        const dup=await new Promise(res=>{try{const req=(typeof GM_xmlhttpRequest==='function')?GM_xmlhttpRequest:(window.__rtGM&&window.__rtGM.xhr);if(!req)return res(null);req({method:'GET',url:'http://127.0.0.1:50708/status?url='+encodeURIComponent(location.href)+'&spec='+encodeURIComponent(spec),headers:{'X-RecuDown-Panel':'1'},timeout:1500,onload:r=>{try{res(JSON.parse(r.responseText||'null'));}catch(e){res(null);}},onerror:()=>res(null),ontimeout:()=>res(null)});}catch(e){res(null);}});
        if(dup&&dup.duplicate){err.textContent='Already in queue — not sent again.'+(dup.reason?' ('+dup.reason+')':'');sendBtn.disabled=false;return;}
        const d=fmt(durSec);
        const a=document.createElement('a');
        const thumbUrl=(()=>{const shown=card.querySelector('#rp-thumb img');if(shown&&/^https?:/i.test(shown.src))return shown.src;if(window.__rpThumbUrl)return window.__rpThumbUrl;const vv=videoEl();if(vv&&vv.poster)return vv.poster;const m=document.querySelector('meta[property="og:image"],meta[name="twitter:image"]');if(m&&m.content)return m.content;const vid=(location.pathname.match(/\/video\/([^/]+)/)||[])[1];try{const r=performance.getEntriesByType('resource').map(e=>e.name).filter(u=>/\.(jpe?g|png|webp)(\?|$)/i.test(u)&&(!vid||u.includes(vid))&&!/logo/i.test(u));if(r.length)return r[r.length-1];}catch(e){}const im=[...document.querySelectorAll('img')].filter(i=>{const b=i.getBoundingClientRect();return b.width>80&&b.height>45&&!/logo|avatar|icon/i.test(i.src||'');}).sort((a,b)=>b.getBoundingClientRect().width-a.getBoundingClientRect().width)[0];return im?(im.currentSrc||im.src||''):'';})();
        a.href='recudown://add?url='+encodeURIComponent(location.href)+(d?'&total='+encodeURIComponent(d):'')+'&title='+encodeURIComponent(exactTitle())+(thumbUrl?'&thumb='+encodeURIComponent(thumbUrl):'')+(window.__rpSizeBytes?'&size='+window.__rpSizeBytes:'')+'&spec='+encodeURIComponent(spec);
        a.style.display='none';document.body.appendChild(a);a.click();a.remove();
        close();toast('Sent to RecuDownloader!');
      };
      render();
    }
    const pageUrl=(name,n)=>location.origin+'/performer/'+encodeURIComponent(name)+'/latest'+(n>1?'/page/'+n:'');
    const pageOf=u=>{const m=String(u).match(/\/latest\/page\/(\d+)/i);return m?+m[1]:1;};
    const highest=(doc,name)=>{let best=1;const pre='/performer/'+name.toLowerCase()+'/latest/page/';doc.querySelectorAll('a[href]').forEach(a=>{try{const u=new URL(a.getAttribute('href'),location.href);if(u.pathname.toLowerCase().startsWith(pre))best=Math.max(best,pageOf(u.href));}catch(e){}});return best;};
    const hasRecs=(doc,name)=>{const n=name.toLowerCase();return [...doc.querySelectorAll('a[href]')].some(a=>{const h=(a.getAttribute('href')||'').toLowerCase();return h.includes('/'+n+'/video/')||h.includes('/performer/'+n+'/video/');});};
    const fetchDoc=async url=>{const ctl=new AbortController();setTimeout(()=>ctl.abort(),15000);const r=await fetch(url,{credentials:'include',signal:ctl.signal});if(!r.ok)throw new Error('HTTP '+r.status);return new DOMParser().parseFromString(await r.text(),'text/html');};
    async function findLast(name,status){
      const key='recuLastPage:'+name.toLowerCase();
      
      status('⏳ 1');let doc=await fetchDoc(pageUrl(name,1));let lo=Math.max(1,highest(doc,name));if(lo===1){try{sessionStorage.setItem(key,'1');}catch(e){}return 1;}
      if(lo>1){status('⏳ '+lo);doc=await fetchDoc(pageUrl(name,lo));const h=highest(doc,name);if(h<=lo&&hasRecs(doc,name)){try{sessionStorage.setItem(key,String(lo));}catch(e){}return lo;}lo=Math.max(lo,h);}
      let step=1,hi=null;
      while(lo<10000){const probe=Math.min(10000,lo+step);status('⏳ '+probe);let ok=false;try{ok=hasRecs(await fetchDoc(pageUrl(name,probe)),name);}catch(e){}if(ok){lo=probe;step*=2;if(probe>=10000)break;}else{hi=probe;break;}}
      if(hi!==null){while(hi-lo>1){const mid=Math.floor((lo+hi)/2);status('⏳ '+mid);let ok=false;try{ok=hasRecs(await fetchDoc(pageUrl(name,mid)),name);}catch(e){}if(ok)lo=mid;else hi=mid;}}
      try{sessionStorage.setItem(key,String(lo));}catch(e){}return lo;
    }
    let lastBusy=false;
    const goLast=async btn=>{if(lastBusy)return;lastBusy=true;const n=performer();const label=btn.textContent;try{const last=await findLast(n,s=>document.querySelectorAll('.recu-last-btn').forEach(b=>b.textContent=s));location.href=pageUrl(n,last);}catch(e){location.href=pageUrl(n,1);}};
    const videoEl=()=>{let best=null,area=0;document.querySelectorAll('video').forEach(v=>{const r=v.getBoundingClientRect();if(r.width>200&&r.height>100&&r.width*r.height>area){best=v;area=r.width*r.height;}});return best;};
    const anchorEl=()=>videoEl()||(()=>{let best=null,bw=400;document.querySelectorAll('img').forEach(img=>{const r=img.getBoundingClientRect();if(r.width>bw&&r.height>200){best=img;bw=r.width;}});return best;})();
    function selectRegion(){return new Promise(resolve=>{const ov=document.createElement('div');ov.style.cssText='position:fixed;inset:0;z-index:2147483646;cursor:crosshair;background:rgba(0,0,0,.2);pointer-events:auto';const sel=document.createElement('div');sel.style.cssText='position:fixed;border:2px solid #22c55e;display:none;pointer-events:none;box-shadow:0 0 0 9999px rgba(0,0,0,.45)';const tip=document.createElement('div');tip.textContent='ارسم مربع حوالين الوش — Esc للإلغاء';tip.style.cssText='position:fixed;left:50%;top:14px;transform:translateX(-50%);background:#111;color:#22c55e;border:1px solid #22c55e;padding:6px 14px;border-radius:6px;font:13px system-ui;pointer-events:none';ov.append(sel,tip);document.body.appendChild(ov);let sx=0,sy=0,drag=false;const kill=r=>{ov.remove();document.removeEventListener('keydown',esc,true);resolve(r);};const esc=e=>{if(e.key==='Escape'){e.stopPropagation();kill(null);}};document.addEventListener('keydown',esc,true);ov.addEventListener('pointerdown',e=>{drag=true;sx=e.clientX;sy=e.clientY;tip.remove();sel.style.display='block';e.preventDefault();e.stopPropagation();},true);ov.addEventListener('pointermove',e=>{if(!drag)return;sel.style.left=Math.min(sx,e.clientX)+'px';sel.style.top=Math.min(sy,e.clientY)+'px';sel.style.width=Math.abs(e.clientX-sx)+'px';sel.style.height=Math.abs(e.clientY-sy)+'px';},true);ov.addEventListener('pointerup',e=>{drag=false;const R={L:Math.min(sx,e.clientX)+scrollX,T:Math.min(sy,e.clientY)+scrollY,R:Math.max(sx,e.clientX)+scrollX,B:Math.max(sy,e.clientY)+scrollY};if(R.R-R.L<12||R.B-R.T<12){kill(null);return;}const tab=window.open('about:blank','_blank');try{if(tab){tab.document.write('<title>CamGirlFinder</title><body style="font:16px system-ui;background:#111;color:#22c55e;padding:24px">بلقط الصورة وبجهز البحث...</body>');tab.document.close();}}catch(e){}R.tab=tab;kill(R);},true);});}
    const canvasBlob=(c,type)=>new Promise(res=>{try{c.toBlob(b=>res(b),type||'image/jpeg',0.92);}catch(e){res(null);}});
    const withTimeout=(pr,ms,fallback)=>Promise.race([Promise.resolve(pr).catch(()=>fallback),new Promise(res=>setTimeout(()=>res(fallback),ms))]);
    const gmBlob=url=>new Promise(res=>{
      const req=(typeof GM_xmlhttpRequest==='function')?GM_xmlhttpRequest:null;
      if(!req)return res(null);
      try{req({method:'GET',url,responseType:'blob',timeout:6000,headers:{Accept:'image/*'},onload:r=>res(r&&r.response&&r.response.size>500?r.response:null),onerror:()=>res(null),ontimeout:()=>res(null)});}catch(e){res(null);}
    });
    const fetchBlob=async url=>{
      if(!url)return null;
      try{const ctl=new AbortController();const tm=setTimeout(()=>ctl.abort(),6000);const r=await fetch(url,{credentials:'include',signal:ctl.signal});clearTimeout(tm);if(r.ok){const b=await r.blob();if(b.size>500)return b;}}catch(e){}
      return gmBlob(url);
    };
    const bitmapOf=async blob=>{if(!blob)return null;try{return await withTimeout(createImageBitmap(blob),5000,null);}catch(e){
      return new Promise(res=>{const img=new Image();const u=URL.createObjectURL(blob);img.onload=()=>res(img);img.onerror=()=>res(null);img.src=u;});
    }};
    // Display mapping: where the FULL bitmap sits on screen (cx,cy,cw,ch).
    // Contact sheets are shown scaled 4x (img width:400% or background-size:400%)
    // with only one tile visible; mapping the sheet onto the card rect uploads
    // the whole sprite instead of the face, so honour size/position exactly.
    function posOffset(tok,box,img){
      if(tok==null)return (box-img)/2;
      tok=String(tok).trim().toLowerCase();
      if(tok==='left'||tok==='top')return 0;
      if(tok==='right'||tok==='bottom')return box-img;
      if(tok==='center')return (box-img)/2;
      if(tok.endsWith('%'))return (box-img)*(parseFloat(tok)/100);
      const n=parseFloat(tok);return Number.isFinite(n)?n:(box-img)/2;
    }
    function displayMap(bw,bh,rect,fit,cs,isBg){
      let cw,ch;
      const sizeTok=isBg?String(cs.backgroundSize||'auto').trim().split(/\s+/):null;
      if(isBg&&sizeTok&&sizeTok[0]&&sizeTok[0]!=='cover'&&sizeTok[0]!=='contain'&&sizeTok[0]!=='auto'){
        const dim=(tok,box,nat)=>tok==null||tok==='auto'?null:(tok.endsWith('%')?box*parseFloat(tok)/100:parseFloat(tok));
        cw=dim(sizeTok[0],rect.width,bw);ch=dim(sizeTok[1],rect.height,bh);
        if(cw&&!ch)ch=cw*bh/bw;if(ch&&!cw)cw=ch*bw/bh;
      }
      if(!cw||!ch){
        const mode=isBg?(sizeTok&&sizeTok[0]):fit;
        if(mode==='cover'||mode==='contain'){const sc=mode==='cover'?Math.max(rect.width/bw,rect.height/bh):Math.min(rect.width/bw,rect.height/bh);cw=bw*sc;ch=bh*sc;}
        else if(mode==='none'||mode==='auto'){cw=bw;ch=bh;}
        else{cw=rect.width;ch=rect.height;}
      }
      const pos=String(isBg?(cs.backgroundPosition||'0% 0%'):(cs.objectPosition||'50% 50%')).trim().split(/\s+/);
      let px=pos[0],py=pos[1];
      if(/^(top|bottom)$/.test(px||'')){py=px;px=pos[1];}
      return{cx:rect.left+posOffset(px,rect.width,cw),cy:rect.top+posOffset(py,rect.height,ch),cw,ch};
    }
    async function cropBitmap(bmp,R,rect,fit,cs,isBg){
      const bw=bmp.width||bmp.naturalWidth,bh=bmp.height||bmp.naturalHeight;
      if(!bw||!bh)return null;
      const {cx,cy,cw,ch}=displayMap(bw,bh,rect,fit,cs||{},!!isBg);
      const x1=Math.max(R.L,cx),y1=Math.max(R.T,cy),x2=Math.min(R.R,cx+cw),y2=Math.min(R.B,cy+ch);
      if(x2-x1<8||y2-y1<8)return null;
      const kx=bw/cw,ky=bh/ch;
      const sw=(x2-x1)*kx,sh=(y2-y1)*ky;
      // Upscale small face crops so the search site does not hang/reject them.
      const scale=Math.min(4,Math.max(1,480/Math.max(sw,sh)));
      const c=document.createElement('canvas');
      c.width=Math.max(64,Math.min(1600,Math.round(sw*scale)));c.height=Math.max(64,Math.min(1600,Math.round(sh*scale)));
      try{const ctx=c.getContext('2d');ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(bmp,(x1-cx)*kx,(y1-cy)*ky,sw,sh,0,0,c.width,c.height);}catch(e){return null;}
      const b=await canvasBlob(c);
      return b&&b.size>300?b:null;
    }
    const bgUrls=el=>{try{const bg=getComputedStyle(el).backgroundImage||'';return [...bg.matchAll(/url\((['"]?)(.*?)\1\)/g)].map(m=>m[2]).filter(u=>u&&!/^data:/.test(u));}catch(e){return[];}};
    const attrUrls=el=>{const out=[];if(!el||!el.getAttribute)return out;for(const a of el.attributes||[]){const v=a.value||'';if(v.length<8)continue;if(/^(src|poster|data-src|data-original|data-lazy|data-image|data-thumb|data-poster|data-bg|data-background)$/i.test(a.name)||(/data-/i.test(a.name)&&/\.(jpe?g|png|webp|avif)(\?|$)/i.test(v)))out.push(v.split(/\s+/)[0]);if(a.name==='srcset')out.push(v.split(',').pop().trim().split(/\s+/)[0]);}return out;};
    const docRect=el=>{const r=el.getBoundingClientRect();return{left:r.left+scrollX,top:r.top+scrollY,right:r.right+scrollX,bottom:r.bottom+scrollY,width:r.width,height:r.height};};
    function sources(R){
      const out=[],seen=new Set();
      const add=(el,bonus)=>{if(!el||seen.has(el))return;seen.add(el);const r=docRect(el);if(r.width<20||r.height<15)return;const ix=Math.min(R.R,r.right)-Math.max(R.L,r.left),iy=Math.min(R.B,r.bottom)-Math.max(R.T,r.top);if(ix>6&&iy>6){const cover=(ix*iy)/Math.max(1,(R.R-R.L)*(R.B-R.T));const sizePen=Math.min(3,(r.width*r.height)/Math.max(1,(R.R-R.L)*(R.B-R.T)));out.push({el,r,score:cover*100+(bonus||0)-sizePen});}};
      const cx=(R.L+R.R)/2,cy=(R.T+R.B)/2;try{document.elementsFromPoint(cx-scrollX,cy-scrollY).forEach((el,i)=>add(el,60-i*3));}catch(e){}
      document.querySelectorAll('video,img').forEach(el=>add(el,el.tagName==='VIDEO'?30:25));
      document.querySelectorAll('a,div,span,li,figure,section,article').forEach(el=>{
        const r=el.getBoundingClientRect();if(r.width<30||r.height<20||r.width>innerWidth*0.98)return;
        if(bgUrls(el).length||attrUrls(el).length||el.querySelector('img,video')||(el.tagName==='A'&&/\/video\//.test(el.getAttribute('href')||'')))add(el,10);
      });
      return out.sort((a,b)=>b.score-a.score).slice(0,14);
    }
    async function ogImage(url){
      try{const doc=await fetchDoc(url);const m=doc.querySelector('meta[property="og:image"],meta[name="twitter:image"],meta[property="og:image:secure_url"]');if(m&&m.content)return m.content;
      const img=doc.querySelector('video[poster],img');return img?(img.getAttribute('poster')||img.getAttribute('src')):null;}catch(e){return null;}
    }
    async function captureCanvas(R){
      for(const {el,r} of sources(R)){
        const cs=getComputedStyle(el);
        const fit=el.tagName==='IMG'||el.tagName==='VIDEO'?(cs.objectFit||'fill'):'fill';
        if(el.tagName==='VIDEO'&&el.videoWidth&&el.readyState>=2){
          const c=document.createElement('canvas');c.width=el.videoWidth;c.height=el.videoHeight;
          try{c.getContext('2d').drawImage(el,0,0);const bmp=await bitmapOf(await canvasBlob(c));const b=bmp&&await cropBitmap(bmp,R,r,fit,cs,false);if(b)return b;}catch(e){}
        }
        // Each candidate URL keeps ITS OWN element rect/style: a descendant
        // contact-sheet <img> is rendered 400% inside an overflow-hidden card,
        // so cropping with the card rect would map the whole sprite wrongly.
        const cand=[];const seenU=new Set();
        const pushCand=(url,node,isBg)=>{if(!url)return;let abs;try{abs=new URL(url,location.href).href;}catch(e){return;}const key=abs+'|'+(node===el?'self':(node.tagName||''));if(seenU.has(key))return;seenU.add(key);cand.push({url:abs,node,isBg:!!isBg});};
        attrUrls(el).forEach(u=>pushCand(u,el,false));
        bgUrls(el).forEach(u=>pushCand(u,el,true));
        if(el.querySelectorAll)el.querySelectorAll('img,video,source').forEach(d=>{
          pushCand(d.currentSrc||d.src||d.poster,d,false);
          attrUrls(d).forEach(u=>pushCand(u,d,false));
          bgUrls(d).forEach(u=>pushCand(u,d,true));
        });
        let node=el.parentElement;
        for(let i=0;i<3&&node;i++,node=node.parentElement){attrUrls(node).forEach(u=>pushCand(u,node,false));bgUrls(node).forEach(u=>pushCand(u,node,true));}
        if(el.tagName==='IMG'&&el.naturalWidth){const b=await cropBitmap(el,R,r,fit,cs,false);if(b)return b;}
        const tryCand=async({url,node:nd,isBg})=>{
          const blob=await withTimeout(fetchBlob(url),4500,null);if(!blob)throw 0;
          const bmp=await bitmapOf(blob);if(!bmp)throw 0;
          const nr=docRect(nd);
          const ncs=getComputedStyle(nd);
          const nfit=nd.tagName==='IMG'||nd.tagName==='VIDEO'?(ncs.objectFit||'fill'):'fill';
          const b=await cropBitmap(bmp,R,nr.width>10?nr:r,nfit,ncs,isBg);
          if(!b)throw 0;return b;
        };
        if(cand.length){try{return await Promise.any(cand.slice(0,10).map(tryCand));}catch(e){}}
        const link=(el.closest&&el.closest('a[href*="/video/"]'))||(el.querySelector&&el.querySelector('a[href*="/video/"]'));
        if(link){
          const og=await withTimeout(ogImage(new URL(link.getAttribute('href'),location.href).href),7000,null);
          if(og){const blob=await withTimeout(fetchBlob(new URL(og,location.href).href),7000,null);if(blob){const bmp=await bitmapOf(blob);if(bmp){const b=await cropBitmap(bmp,R,r,'cover',cs,false);if(b)return b;}}}
        }
      }
      return null;
    }
    async function camera(full){
      let R,tab=null;
      if(full){const v=anchorEl();if(!v)return toast('مفيش فيديو');tab=window.open('about:blank','_blank');const r=docRect(v);R={L:r.left,T:r.top,R:r.right,B:r.bottom};}
      else{R=await selectRegion();if(!R)return;tab=R.tab||null;}
      const goSearch=()=>{try{if(tab&&!tab.closed){tab.location.href='https://camgirlfinder.net/search';return;}}catch(e){}window.open('https://camgirlfinder.net/search','_blank');};
      try{
        toast('بلقط الصورة...');
        const blob=await withTimeout(captureCanvas(R),9000,null);
        if(!blob||blob.size<300){toast('مقدرتش ألقط — فتحت البحث، جرّب مربع أكبر');goSearch();return;}
        let copied=false;
        try{const bmp=await bitmapOf(blob);const c=document.createElement('canvas');c.width=bmp.width||bmp.naturalWidth;c.height=bmp.height||bmp.naturalHeight;c.getContext('2d').drawImage(bmp,0,0);const png=await canvasBlob(c,'image/png');await withTimeout(navigator.clipboard.write([new ClipboardItem({'image/png':png})]),3000,null);copied=true;}catch(e){}
        let stored=false;
        try{if((window.__rtGM&&window.__rtGM.set)||typeof GM_setValue==='function'){const dataUrl=await new Promise(res=>{const fr=new FileReader();fr.onload=()=>res(String(fr.result));fr.onerror=()=>res('');fr.readAsDataURL(blob);});const b64=dataUrl.split(',')[1];if(b64){(window.__rtGM&&window.__rtGM.set?window.__rtGM.set:GM_setValue)('fcf_frame',{data:b64,type:blob.type||'image/jpeg',ts:Date.now()});stored=true;}}}catch(e){}
        goSearch();
        toast(stored?'بيبحث بالصورة تلقائيًا...':(copied?'الصورة اتنسخت — الصقها في البحث':'افتح البحث والصق الصورة'));
      }catch(e){toast('مقدرتش ألقط الفريم — فتحت البحث');goSearch();}
    }
    function makeBtn(cls,text,bg,title,action){
      const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=text;b.title=title;
      b.style.cssText='position:static;display:block;padding:8px 14px;border:0;border-radius:999px;background:'+bg+';color:#fff;font:600 13px system-ui;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.35);pointer-events:auto;touch-action:manipulation;user-select:none';
      let lastFire=0;
      const fire=e=>{e.preventDefault();e.stopPropagation();if(e.stopImmediatePropagation)e.stopImmediatePropagation();const now=Date.now();if(now-lastFire<600)return;lastFire=now;action(b,e);};
      b.addEventListener('pointerdown',fire,true);
      b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();},true);
      return b;
    }
    function makeStack(id){
      let box=document.getElementById(id);
      if(box)return box;
      box=document.createElement('div');box.id=id;
      box.style.cssText='position:fixed;z-index:2147483647;display:flex;flex-direction:column;align-items:flex-end;gap:8px;pointer-events:none';
      box.append(
        makeBtn('recu-down-btn','⬇ RecuDown','#1f6feb','Add this video to RecuDownloader',()=>openPanel()),
        makeBtn('recu-similar-btn','Similar 👁','#f60','Similar',()=>window.__rtSimilar&&window.__rtSimilar.toggle()),
        makeBtn('recu-last-btn','⏭ Last Recent','#dc2626','Go to last page of Recent recordings',b=>goLast(b)),
        makeBtn('recu-cam-btn','📷','#16a34a','Capture face region (Alt+click = full frame), copy image, open CamGirlFinder',(b,e)=>camera(!!e.altKey))
      );
      document.body.appendChild(box);return box;
    }
    function ensure(){
      if(!document.body)return;
      const show=isVideo()||!!performer();
      let top=document.getElementById('recu-actions-top'),bottom=document.getElementById('recu-actions-bottom');
      if(!show){top&&top.remove();bottom&&bottom.remove();return;}
      if(/\/video\//.test(location.pathname)){bottom&&bottom.remove();bottom=null;}else{bottom=makeStack('recu-actions-bottom');bottom.style.right='24px';bottom.style.bottom='24px';bottom.style.top='auto';bottom.querySelector('.recu-down-btn').style.display='none';bottom.querySelector('.recu-cam-btn').style.display='';}
      const a=anchorEl();
      if(isVideo()&&a){const r=a.getBoundingClientRect();
        if(r.width>0){top=makeStack('recu-actions-top');top.style.top='auto';top.style.bottom='24px';top.style.right='24px';const cam=top.querySelector('.recu-cam-btn');cam.style.position='fixed';cam.style.left=Math.max(8,r.left+12)+'px';cam.style.top=Math.max(8,r.top+12)+'px';cam.style.fontSize='22px';cam.style.padding='6px 10px';top.style.display='flex';}
        else{top=makeStack('recu-actions-top');top.style.top='auto';top.style.bottom='24px';top.style.right='24px';top.style.display='flex';}
      }else if(top)top.remove();
    }
    let raf=0;const schedule=()=>{if(raf)return;raf=requestAnimationFrame(()=>{raf=0;ensure();});};
    window.addEventListener('scroll',schedule,{passive:true});
    window.addEventListener('resize',schedule);
    let timer=null;new MutationObserver(()=>{clearTimeout(timer);timer=setTimeout(ensure,400);}).observe(document.documentElement,{childList:true,subtree:true});
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ensure);else ensure();
  })();

  // Similar accounts panel only. No hiding of site sections.
  // Builds its own panel; never moves the site's DOM.
  (()=>{
    if(!IS_RECU||window.top!==window.self)return;
    const isVideo=/\/video\/[^/]+/.test(location.pathname);
    const parts=location.pathname.split('/').filter(Boolean);
    const current=(parts[0]==='performer'?parts[1]:(parts[1]==='video'?parts[0]:''))||'';
    if(!current)return;
    const dec=v=>{try{return decodeURIComponent(v);}catch(e){return v;}};
    const me=dec(current).toLowerCase();
    const accounts=new Map(); // lowercase name -> {name,thumb}
    const fetched=new Set();
    let state='idle', open=true, clicks=0, lastClick=0, panel=null, drawn='';

    const vidName=a=>{
      let p='';try{p=new URL(a.getAttribute('href')||'',location.origin).pathname;}catch(e){return '';}
      const m=p.match(/^\/performer\/([^/]+)\/video\//)||p.match(/^\/([^/]+)\/video\//);
      return m?dec(m[1]):'';
    };
    const sectionOf=doc=>{
      const h=[...doc.querySelectorAll('h1,h2,h3,h4,h5,div,span,p')].find(e=>/^\s*Similar Recordings\s*$/i.test(e.textContent||''));
      for(let el=h&&h.parentElement,i=0;el&&i<4;i++,el=el.parentElement){
        if(el===doc.body||el.querySelector('video'))return null;
        if(el.querySelector('a[href*="/video/"]'))return el;
      }
      return null;
    };
    const thumbIn=a=>{
      for(const el of [a,...a.querySelectorAll('*')]){
        const u=el.getAttribute('data-src')||el.getAttribute('data-thumb')||el.getAttribute('data-poster')||
          (el.tagName==='IMG'?el.getAttribute('src'):'')||((el.getAttribute('style')||'').match(/url\(["']?([^"')]+)/)||[])[1]||'';
        if(u&&!/^data:|logo|placeholder|blank|recu-og/i.test(u)){try{return new URL(u,location.origin).href;}catch(e){}}
      }
      return '';
    };
    const addFrom=root=>{
      root.querySelectorAll('a[href*="/video/"]').forEach(a=>{
        const n=vidName(a);if(!n||n.toLowerCase()===me)return;
        const k=n.toLowerCase(),old=accounts.get(k),thumb=thumbIn(a);
        if(!old)accounts.set(k,{name:n,thumb});else if(!old.thumb&&thumb)old.thumb=thumb;
      });
    };
    const getDoc=async url=>{
      const r=await fetch(url,{credentials:'same-origin',signal:AbortSignal.timeout(20000)});
      if(!r.ok)throw new Error('HTTP '+r.status);
      return new DOMParser().parseFromString(await r.text(),'text/html');
    };
    // "See all" / "Show more" that are real links: read those pages too.
    const followLinks=async sec=>{
      for(const a of sec.querySelectorAll('a[href]')){
        if(!/^\W*(see all|show more)\b/i.test((a.textContent||'').trim()))continue;
        const raw=a.getAttribute('href');if(!raw||/^(#|javascript:)/i.test(raw))continue;
        let u;try{u=new URL(raw,location.origin);}catch(e){continue;}
        if(u.origin!==location.origin||fetched.has(u.href)||fetched.size>=10)continue;
        fetched.add(u.href);
        try{const doc=await getDoc(u.href);const s2=sectionOf(doc);
          addFrom(s2||doc.querySelector('main')||doc.body);
          if(s2)await followLinks(s2);
        }catch(e){}
      }
    };

    const btns=()=>document.querySelectorAll('.recu-similar-btn');
    const label=()=>{
      const t='Similar 👁'+(state==='loading'?' …':state==='ready'&&accounts.size?' '+accounts.size:'');
      btns().forEach(b=>{if(b.textContent!==t)b.textContent=t;});
    };
    const place=()=>{
      const stack=document.getElementById(isVideo?'recu-actions-top':'recu-actions-bottom');
      if(false){}else{
        const h=stack?stack.getBoundingClientRect().height:120;
        panel.style.right='24px';panel.style.bottom=h+34+'px';panel.style.width='300px';
        panel.style.maxHeight=Math.max(150,innerHeight-h-60)+'px';
      }
    };
    const render=()=>{
      label();
      if(!document.body)return;
      if(!panel){
        panel=document.createElement('div');panel.id='rt-similar';
        panel.style.cssText='position:fixed;overflow-y:auto;overscroll-behavior:contain;z-index:2147483646;background:#000;border:1px solid #333;border-radius:10px;padding:8px;box-sizing:border-box;color:#eee;font:14px system-ui';
      }
      if(!panel.isConnected)document.body.appendChild(panel);
      const show=open&&(!isVideo||accounts.size>0);
      panel.style.display=show?'block':'none';
      if(!show)return;
      place();
      const sig=state+'|'+[...accounts.values()].map(x=>x.name+x.thumb).join();
      if(sig===drawn)return;drawn=sig;
      panel.textContent='';
      if(!accounts.size){panel.textContent=state==='loading'?'بيحمّل…':'ما لقيتش قسم Similar.';return;}
      for(const {name,thumb} of accounts.values()){
        const a=document.createElement('a');a.href=location.origin+'/performer/'+encodeURIComponent(name)+'/likes';
        a.style.cssText='display:block;color:#ff8c00;text-align:center;text-decoration:none;margin-bottom:8px';
        if(thumb){
          const w=document.createElement('div');w.style.cssText='position:relative;aspect-ratio:16/9;overflow:hidden;border-radius:6px;background:#111';
          const im=document.createElement('img');im.alt=name;im.loading='lazy';
          im.style.cssText='position:absolute;left:0;top:0;width:400%;height:400%;max-width:none;object-fit:cover;object-position:0 0';
          im.onload=()=>{if(im.naturalWidth<640){im.style.width=im.style.height='100%';}};
          im.onerror=()=>w.remove();im.src=thumb;w.appendChild(im);a.appendChild(w);
        }
        const s=document.createElement('span');s.textContent=name;a.appendChild(s);panel.appendChild(a);
      }
    };
    const loadForList=async()=>{
      if(state==='loading'||state==='ready')return;
      state='loading';render();
      try{
        let url=location.origin+'/performer/'+encodeURIComponent(current)+'/similar';
        for(let page=0;page<10&&url;page++){
          const doc=await getDoc(url);addFrom(doc.body);
          const next=[...doc.querySelectorAll('a[href]')].find(a=>/^\W*(next|›|»)/i.test((a.textContent||'').trim()));
          url=next?new URL(next.getAttribute('href'),location.origin).href:'';
          if(fetched.has(url))break;fetched.add(url);
        }
        state='ready';
      }catch(e){state='error';}
      render();
    };
    document.addEventListener('wheel',e=>{if(panel&&panel.contains(e.target))e.stopPropagation();},{passive:true,capture:true});
    document.addEventListener('mousedown',e=>{if(open&&panel&&!panel.contains(e.target)&&!e.target.closest('.recu-similar-btn')){open=false;render();}},true);
    window.__rtSimilar={toggle(){
      open=!open;
      if(open&&(state==='idle'||state==='error'))return loadForList();
      render();
    }};
    const tick=()=>{
      if(!document.body)return;
      if(state==='idle')loadForList();
      render();
    };
    setInterval(tick,700);
  })();

})();
