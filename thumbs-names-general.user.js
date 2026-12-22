// ==UserScript==
// @name         Thumbs + Names (General)
// @namespace    mostafa.thumbs-names
// @version      3.2.69
// @description  Generally: thumbnail grid with names (one image (most-viewed recording), 4 per row) PLUS female+couple filter, sharing one profile fetch and one cache. Replaces both separate scripts: update Thumbs with this file and disable 'Female + Couple Only (General)'.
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
// @connect      raw.githubusercontent.com
// @connect      *
// ==/UserScript==

(function () {
  'use strict';
  const IS_CAMGIRL = /(^|\.)camgirlfinder\.net$/i.test(location.hostname);
  const IS_RECU = /(^|\.)(recu\.me|recutrans\.me)$/i.test(location.hostname);
  if (window.__thumbsNamesGeneral) return;
  window.__thumbsNamesGeneral = true;


  // Recutrans inline (merged): select a username on any other site
  // (including CamGirlFinder) to preview Recutrans search in a popup;
  // inside that iframe (#rt=name)
  // isolate the site search box and type the name.
  {
    const HOST='recutrans.me', ORIGIN='https://'+HOST;
    const USERNAME_RE=/^[A-Za-z0-9_.-]{2,45}$/;
    const cleanUsername=raw=>{const n=String(raw||'').trim().replace(/^@/,'');return USERNAME_RE.test(n)?n:'';};
    if(IS_RECU){
      const hp=new URLSearchParams(location.hash.slice(1));
      const name=cleanUsername(hp.get('rt')||'');
      if(name){
        const start=()=>{
          const css=document.createElement('style');
          css.textContent='html,body{background:#0d0d0d!important;margin:0!important;overflow:hidden!important}body{padding:8px!important;box-sizing:border-box!important}.search-box{display:flex!important;width:100%!important}.search-box-result{position:static!important;width:100%!important;margin-top:6px!important;max-height:320px!important;overflow-y:auto!important}.search-box-result.show{display:block!important}';
          (document.head||document.documentElement).appendChild(css);
          let parentOrigin='';const claimed=hp.get('o')||'';
          try{const u=new URL(claimed);if((u.protocol==='https:'||u.protocol==='http:')&&u.origin===claimed)parentOrigin=u.origin;}catch(e){}
          if(!parentOrigin){try{parentOrigin=new URL(document.referrer).origin;}catch(e){}}
          let queued=false;
          const syncHeight=()=>{if(!parentOrigin||window.parent===window||queued)return;queued=true;requestAnimationFrame(()=>{queued=false;if(document.body)window.parent.postMessage({type:'rtHeight',height:document.body.scrollHeight},parentOrigin);});};
          if(document.body&&'ResizeObserver' in window)new ResizeObserver(syncHeight).observe(document.body);
          const isolate=inp=>{
            const chain=new Set();let n=inp;while(n){chain.add(n);n=n.parentElement;}
            document.querySelectorAll('body *').forEach(el=>{if(!chain.has(el)&&!el.closest('.search-box-result'))el.style.setProperty('display','none','important');});
            chain.forEach(el=>{if(!el.style)return;for(const [k,v] of [['position','static'],['overflow','visible'],['height','auto'],['max-height','none'],['background','transparent'],['padding','0'],['margin','0'],['opacity','1'],['transform','none'],['display','block'],['visibility','visible']])el.style.setProperty(k,v,'important');});
            const sb=inp.closest('.search-box');if(sb)sb.style.setProperty('display','flex','important');
            inp.style.cssText+='display:block!important;visibility:visible!important;opacity:1!important;width:100%!important;height:38px!important;font-size:14px!important;background:#1b1b1b!important;color:#eee!important;border:1px solid #444!important;border-radius:6px!important;padding:0 10px!important;box-sizing:border-box!important';
            syncHeight();
          };
          const type=(inp,text)=>{
            isolate(inp);inp.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));inp.click();inp.focus();
            let i=0;const step=()=>{const v=text.slice(0,i);inp.value=v;
              inp.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:v.slice(-1)}));
              inp.dispatchEvent(new KeyboardEvent('keyup',{bubbles:true,key:v.slice(-1)}));
              if(i++<text.length)return setTimeout(step,35);
              const res=document.querySelector('.search-box-result');if(res){res.classList.add('show');res.style.display='block';}
              syncHeight();};step();
          };
          let tries=0;const tick=()=>{
            const all=[...document.querySelectorAll('input.js-performer-search-suggest, input[placeholder*="Find as you type"], input[name="q"]')];
            const inp=all.find(i=>i.getClientRects().length)||all[0];
            if(inp)return type(inp,name);
            if(++tries<80)setTimeout(tick,200);
          };tick();
        };
        if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
        return;
      }
    } else {
      let box=null;
      const closeBox=()=>{if(box){box.remove();box=null;}};
      const gmXhr=opts=>{try{if(window.__rtGM&&window.__rtGM.xhr)return window.__rtGM.xhr(opts);}catch(e){} if(typeof GM_xmlhttpRequest==='function')return GM_xmlhttpRequest(opts); opts.onerror&&opts.onerror({});};
      const open=(raw,rect)=>{
        const name=cleanUsername(raw);if(!name)return;
        const searchUrl=ORIGIN+'/performers/page/1/type:all/period:all/search:'+encodeURIComponent(name);
        closeBox();
        box=document.createElement('div');
        const top=Math.min(window.innerHeight-220,Math.max(10,rect.bottom+8));
        const left=Math.min(window.innerWidth-300,Math.max(10,rect.left));
        box.style.cssText='position:fixed;top:'+top+'px;left:'+left+'px;width:280px;max-height:420px;z-index:2147483647;background:#0d0d0d;border:1px solid #ffb300;border-radius:8px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 8px 25px rgba(0,0,0,.8);font:12px system-ui;color:#eee';
        const header=document.createElement('div');
        header.style.cssText='display:flex;gap:8px;align-items:center;padding:4px 8px;background:#1b1b1b;cursor:move;user-select:none';
        const title=document.createElement('b');title.textContent=name;
        title.style.cssText='color:#ffb300;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
        const tabLink=document.createElement('a');tabLink.textContent='تاب ↗';tabLink.href=searchUrl;tabLink.target='_blank';tabLink.rel='noopener noreferrer';
        tabLink.style.cssText='color:#8ab4f8;margin-inline-start:auto;text-decoration:none';
        const closeBtn=document.createElement('button');closeBtn.type='button';closeBtn.textContent='✕';closeBtn.title='Close';
        closeBtn.style.cssText='background:none;border:0;color:#eee;cursor:pointer;font:12px system-ui;padding:2px 4px';
        closeBtn.addEventListener('click',closeBox);
        header.append(title,tabLink,closeBtn);
        const body=document.createElement('div');
        body.style.cssText='overflow-y:auto;padding:8px';
        body.textContent='بدوّر…';
        box.append(header,body);(document.body||document.documentElement).appendChild(box);
        header.addEventListener('pointerdown',e=>{
          if(e.target===tabLink||e.target===closeBtn)return;
          const r=box.getBoundingClientRect(),dx=e.clientX-r.left,dy=e.clientY-r.top;
          header.setPointerCapture(e.pointerId);
          const mv=ev=>{box.style.left=Math.min(window.innerWidth-60,Math.max(0,ev.clientX-dx))+'px';box.style.top=Math.min(window.innerHeight-40,Math.max(0,ev.clientY-dy))+'px';};
          const up=()=>{header.removeEventListener('pointermove',mv);header.removeEventListener('pointerup',up);header.removeEventListener('pointercancel',up);};
          header.addEventListener('pointermove',mv);header.addEventListener('pointerup',up);header.addEventListener('pointercancel',up);
          e.preventDefault();
        });
        const fail=msg=>{if(!box)return;body.textContent='';const d=document.createElement('div');d.textContent=msg+' ';const a=document.createElement('a');a.textContent='افتح البحث في تاب ↗';a.href=searchUrl;a.target='_blank';a.rel='noopener noreferrer';a.style.color='#8ab4f8';d.appendChild(a);body.appendChild(d);};
        gmXhr({method:'GET',url:searchUrl,timeout:15000,
          onload:r=>{
            if(!box)return;
            const html=String(r.responseText||'');
            if(/Security Check|Verifying your connection/i.test(html))return fail('الموقع طلب تحقق.');
            const doc=new DOMParser().parseFromString(html,'text/html');
            const seen=new Map();
            doc.querySelectorAll('a[href*="/performer/"]').forEach(a=>{
              const m=(a.getAttribute('href')||'').match(/\/performer\/([^/?#]+)/);if(!m)return;
              let n;try{n=decodeURIComponent(m[1]);}catch(e){n=m[1];}
              if(!cleanUsername(n)||n.toLowerCase()==='request'||seen.has(n.toLowerCase()))return;
              const img=a.querySelector('img')||(a.parentElement&&a.parentElement.querySelector('img'));
              let src=img&&(img.getAttribute('src')||img.getAttribute('data-src')||'');
              if(src&&src.startsWith('//'))src='https:'+src;else if(src&&src.startsWith('/'))src=ORIGIN+src;
              if(/recu-og|logo/i.test(src||''))src='';
              seen.set(n.toLowerCase(),{name:n,thumb:src||''});
            });
            const rows=[...seen.values()].sort((a,b)=>(b.name.toLowerCase()===name.toLowerCase())-(a.name.toLowerCase()===name.toLowerCase())).slice(0,30);
            if(!rows.length)return fail('مفيش نتائج.');
            body.textContent='';
            rows.forEach(row=>{
              const a=document.createElement('a');
              a.href=ORIGIN+'/performer/'+encodeURIComponent(row.name)+'/likes';a.target='_blank';a.rel='noopener noreferrer';
              a.style.cssText='display:flex;align-items:center;gap:8px;padding:5px 4px;color:#eee;text-decoration:none;border-bottom:1px solid #222';
              if(row.thumb){const im=document.createElement('img');im.src=row.thumb;im.alt='';im.loading='lazy';im.style.cssText='width:56px;height:36px;object-fit:cover;border-radius:4px;background:#222';im.onerror=()=>im.remove();a.appendChild(im);}
              const sp=document.createElement('div');sp.style.cssText='font-size:18px;font-weight:700;margin-top:10px;word-break:break-word';sp.textContent=row.name+(row.name.toLowerCase()===name.toLowerCase()?' ✓':'');a.appendChild(sp);
              body.appendChild(a);
            });
          },
          onerror:()=>fail('البحث فشل.'),ontimeout:()=>fail('البحث اتأخر.')});
      };
      let suppressClickUntil=0,mouseDown=false,selTimer=0;
      const tryOpenSelection=()=>{
        const sel=window.getSelection();if(!sel||sel.rangeCount===0||sel.isCollapsed)return;
        const anchor=sel.anchorNode&&sel.anchorNode.nodeType===1?sel.anchorNode:sel.anchorNode&&sel.anchorNode.parentElement;
        if(anchor&&anchor.closest&&anchor.closest('input,textarea,select,[contenteditable="true"]'))return;
        if(box&&anchor&&box.contains(anchor))return;
        const t=String(sel).trim();if(!cleanUsername(t))return;
        suppressClickUntil=Date.now()+700;
        open(t,sel.getRangeAt(0).getBoundingClientRect());
      };
      document.addEventListener('mousedown',e=>{mouseDown=true;if(box&&!box.contains(e.target))closeBox();},true);
      document.addEventListener('mouseup',e=>{
        mouseDown=false;
        if(box&&box.contains(e.target))return;
        if(e.target&&e.target.closest&&e.target.closest('input,textarea,select,[contenteditable="true"]'))return;
        setTimeout(tryOpenSelection,0);
      },true);
      document.addEventListener('selectionchange',()=>{
        clearTimeout(selTimer);
        selTimer=setTimeout(()=>{if(!mouseDown)tryOpenSelection();},350);
      });
      document.addEventListener('click',e=>{
        if(Date.now()<suppressClickUntil&&!(box&&box.contains(e.target))){
          e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();
        }
      },true);
      document.addEventListener('keydown',e=>{if(e.key==='Escape')closeBox();});
      if(!IS_CAMGIRL)return;
    }
  }

  // CamGirlFinder: receive the frame captured on recutrans (stored via
  // GM_setValue by the Camera button), upload it and search automatically.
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
    // Collect all aliases from face-search results, search each on
    // Recutrans, and aggregate performer + video links in one panel.
    (() => {
      const ORIGIN='https://recutrans.me';
      const gmXhr=opts=>{try{if(window.__rtGM&&window.__rtGM.xhr)return window.__rtGM.xhr(opts);}catch(e){} if(typeof GM_xmlhttpRequest==='function')return GM_xmlhttpRequest(opts); opts.onerror&&opts.onerror({});};
      const htmlCache=new Map();
      let lastReq=0,lastErr='';const throttle=async()=>{const wait=Math.max(0,lastReq+1000-Date.now());lastReq=Date.now()+wait;if(wait)await new Promise(r=>setTimeout(r,wait));};
      // Primary: postMessage bridge to wrapper sandbox (primitives only).
      // Fallbacks: direct GM bridge, then plain fetch. Log last status.
      const viaBridge=url=>new Promise((resolve,reject)=>{
        const id='rt'+Date.now()+'-'+Math.random().toString(36).slice(2);
        const to=setTimeout(()=>{cleanup();reject(new Error('bridge-timeout'));},25000);
        const cleanup=()=>{clearTimeout(to);window.removeEventListener('message',onMsg);};
        const onMsg=ev=>{const d=ev.data;if(!d||d.__rtRes!==1||d.id!==id)return;cleanup();
          if(d.ok)resolve(String(d.text||''));else reject(new Error((d.err||'http')+' '+d.status));};
        window.addEventListener('message',onMsg);
        window.postMessage({__rtReq:1,id,url,timeout:20000},'*');
      });
      const viaGm=url=>new Promise((resolve,reject)=>gmXhr({method:'GET',url,timeout:20000,anonymous:false,
        onload:r=>{if(r.status>=200&&r.status<400)resolve(String(r.responseText||''));else reject(new Error('http '+r.status));},
        onerror:r=>reject(new Error('network '+((r&&r.status)||0))),ontimeout:()=>reject(new Error('timeout'))}));
      // No plain fetch fallback: cross-origin fetch always throws
      // 'Failed to fetch' and masks the real bridge/GM error.
      const fetchHtml=url=>{
        if(htmlCache.has(url))return htmlCache.get(url);
        const once=async()=>{await throttle();let err,firstErr='';
          for(const fn of [viaBridge,viaGm]){
            try{const h=await fn(url);
              if(/Security Check|Verifying your connection/i.test(h))throw new Error('security');
              if(!h)throw new Error('empty');
              lastErr='';return h;
            }catch(e){err=e;if(!firstErr)firstErr=String(e&&e.message||e);console.warn('[rt-collect]',url,String(e&&e.message||e));}
          }
          lastErr=firstErr;throw new Error(firstErr);};
        const pr=(async()=>{let err;for(let i=0;i<2;i++){try{return await once();}catch(e){err=e;await new Promise(r=>setTimeout(r,err&&err.message==='security'?4000:1500*(i+1)));}}throw err;})();
        htmlCache.set(url,pr);pr.catch(()=>htmlCache.delete(url));return pr;
      };
      const abs=u=>{if(!u)return '';u=String(u).trim();if(u.startsWith('//'))return 'https:'+u;if(u.startsWith('/'))return ORIGIN+u;return u;};
      const thumbOf=a=>{
        const roots=[a,a.parentElement,a.closest&&a.closest('div,li,article')].filter(Boolean);
        for(const root of roots){
          const els=[root,...root.querySelectorAll('img,source,[style*="background"],[data-src],[data-lazy],[data-thumb],[data-image]')];
          for(const el of els){
            let s='';
            for(const at of ['currentSrc','src','data-src','data-lazy','data-thumb','data-image','data-original','data-poster','data-preview','data-background','poster']){
              s=(at==='currentSrc'?el.currentSrc:el.getAttribute&&el.getAttribute(at))||'';if(s&&!/^data:image\/(gif|svg)/i.test(s))break;s='';
            }
            if(!s&&el.getAttribute){const ss=el.getAttribute('srcset')||el.getAttribute('data-srcset')||'';if(ss)s=ss.split(',').pop().trim().split(/\s+/)[0];}
            if(!s&&el.getAttribute){const m=(el.getAttribute('style')||'').match(/url\(["']?([^"')]+)/);if(m)s=m[1];}
            s=abs(s);if(s&&!/recu-og|logo|placeholder|blank/i.test(s))return s;
          }
        }
        return '';
      };
      const normName=n=>String(n||'').toLowerCase().replace(/[^a-z0-9]/g,'');
      const editDist=(a,b)=>{
        const dp=Array.from({length:b.length+1},(_,i)=>i);
        for(let i=1;i<=a.length;i++){let prev=dp[0];dp[0]=i;
          for(let j=1;j<=b.length;j++){const tmp=dp[j];dp[j]=Math.min(dp[j]+1,dp[j-1]+1,prev+(a[i-1]===b[j-1]?0:1));prev=tmp;}}
        return dp[b.length];
      };
      const nameSimilarity=(a,b)=>{
        a=normName(a);b=normName(b);if(!a||!b)return 0;if(a===b)return 1;
        return 1-editDist(a,b)/Math.max(a.length,b.length);
      };
      const closeName=(a,b)=>{
        const x=normName(a),y=normName(b);if(!x||!y)return false;if(x===y)return true;
        if(Math.min(x.length,y.length)>=5&&(x.includes(y)||y.includes(x))&&Math.abs(x.length-y.length)<=2)return true;
        return nameSimilarity(x,y)>=0.70;
      };
      const isVisible=el=>{
        for(let n=el;n&&n!==document.body;n=n.parentElement){
          const cs=getComputedStyle(n);
          if(cs.display==='none'||cs.visibility==='hidden'||Number(cs.opacity)===0)return false;
        }
        return !!(el.getClientRects&&el.getClientRects().length);
      };
      const cardMeta=a=>{
        let distance=null,gender='',trap=false;
        const readText=text=>{
          const t=String(text||'').toLowerCase();
          if(/\btrap\b/.test(t))trap=true;
          if(!gender){
            if(/♀|\b(female|woman|women|girl|femme)\b|gender[-_ ]?f\b|sex[-_ ]?f\b/.test(t))gender='female';
            else if(/⚥|👫|💑|\bcouple\b|gender[-_ ]?c\b/.test(t))gender='couple';
            else if(/⚧|\b(trans|transgender)\b/.test(t))gender='trans';
            else if(/♂|\b(male|man|men|boy)\b|gender[-_ ]?m\b|sex[-_ ]?m\b/.test(t))gender='male';
          }
          if(distance===null){
            const dm=t.match(/(?:distance\s*[:=]?\s*)?\b(0\.\d{2,3}|1\.\d{2,3})\b/);
            if(dm)distance=parseFloat(dm[1]);
          }
        };
        readText([a.getAttribute('href'),a.getAttribute('title'),a.getAttribute('aria-label'),
          a.className,a.dataset&&a.dataset.distance,a.dataset&&a.dataset.gender,
          a.dataset&&a.dataset.sex,a.dataset&&a.dataset.category].join(' '));
        let node=a;
        for(let depth=0;node&&depth<8;depth++,node=node.parentElement){
          if(depth>0){
            const names=new Set();
            node.querySelectorAll('a[href*="/models/"]').forEach(x=>{
              const mm=(x.getAttribute('href')||'').match(/\/models\/[^/]+\/([^/?#]+)/);
              if(mm)names.add(mm[1].toLowerCase());
            });
            if(names.size>1)break; // container spans multiple results: meta would be ambiguous
          }
          let extra='';
          node.querySelectorAll&&node.querySelectorAll('[title],[aria-label],[alt],svg,img,i,span').forEach(x=>{
            extra+=' '+(x.getAttribute&&x.getAttribute('title')||'')+' '+(x.getAttribute&&x.getAttribute('aria-label')||'')+
              ' '+(x.getAttribute&&x.getAttribute('alt')||'')+' '+(typeof x.className==='string'?x.className:'')+
              ' '+(x.getAttribute&&x.getAttribute('src')||'')+' '+(x.dataset?Object.values(x.dataset).join(' '):'');
          });
          readText((node.innerText||node.textContent||'')+' '+extra);
          if(distance!==null&&gender)break;
        }
        return {distance,gender,trap};
      };
      const resultCandidates=()=>{
        const byName=new Map();
        document.querySelectorAll('a[href*="/models/"]').forEach(a=>{
          const m=(a.getAttribute('href')||'').match(/\/models\/[^/]+\/([^/?#]+)/);if(!m)return;
          let n;try{n=decodeURIComponent(m[1]);}catch(e){n=m[1];}
          if(!/^[A-Za-z0-9_.-]{2,45}$/.test(n))return;
          const meta=cardMeta(a);
          const cand={name:n,distance:meta.distance,gender:meta.gender,trap:meta.trap,visible:isVisible(a),thumb:thumbOf(a),url:a.href};
          cand.qualifies=cand.visible&&!cand.trap&&
            cand.gender!=='male'&&cand.gender!=='trans';
          const key=normName(n),old=byName.get(key);
          if(!old||(cand.qualifies&&!old.qualifies)||
             (cand.qualifies===old.qualifies&&(cand.distance??99)<(old.distance??99)))byName.set(key,cand);
        });
        // On a model/person page the current model may not be a /models/ link;
        // seed it so collect also searches her own name plus the similar ones.
        const cur=location.pathname.match(/^\/models\/[^/]+\/([^/?#]+)/);
        if(cur){let cn;try{cn=decodeURIComponent(cur[1]);}catch(e){cn=cur[1];}
          if(/^[A-Za-z0-9_.-]{2,45}$/.test(cn)&&!byName.has(normName(cn)))
            byName.set(normName(cn),{name:cn,distance:0,gender:null,trap:false,visible:true,qualifies:true});}
        const all=[...byName.values()];
        const qualifying=all.filter(c=>c.qualifies).sort((x,y)=>x.distance-y.distance);
        if(!qualifying.length)return {names:[],total:all.length,excluded:all.length,anchor:null};
        const anchor=qualifying[0];
        const picked=qualifying; // ALL names on the search page, not just top 20
        return {names:picked.map(c=>c.name),urls:Object.fromEntries(picked.filter(c=>c.url).map(c=>[normName(c.name),c.url])),distances:Object.fromEntries(picked.map(c=>[normName(c.name),c.distance])),thumbs:Object.fromEntries(picked.filter(c=>c.thumb).map(c=>[normName(c.name),c.thumb])),total:all.length,
          excluded:all.length-picked.length,anchor:anchor.name};
      };
      let panel=null;
      const collect=async btn=>{
        // Pre-open the Recutrans tab synchronously inside the click, or the
        // popup blocker eats it after the async similar-names fetch.
        const preTab=window.open('about:blank','_blank');
        const picked=resultCandidates();
        const names=picked.names;
        if(!names.length){if(preTab)preTab.close();status('مفيش نتائج مطابقة للفلتر — استبعدنا '+picked.excluded+' من '+picked.total);return;}
        btn.disabled=true;btn.textContent='بيجمع… 0/'+names.length;btn.style.display='none';
        if(panel)panel.remove();
        panel=document.createElement('div');
        panel.style.cssText='position:fixed;inset:8px;overflow-y:auto;z-index:2147483646;background:#0d0d0d;border:2px solid #ffb300;border-radius:14px;padding:18px;box-sizing:border-box;color:#eee;font:16px system-ui;box-shadow:0 10px 35px rgba(0,0,0,.85)';
        const head=document.createElement('div');head.style.cssText='display:flex;align-items:center;gap:8px;margin-bottom:8px';
        const title=document.createElement('b');title.textContent='كل أسمائها وحساباتها';title.style.cssText='color:#ffb300;font-size:24px';
        const close=document.createElement('button');close.textContent='✕';close.style.cssText='margin-inline-start:auto;background:#222;border:1px solid #555;border-radius:8px;color:#eee;cursor:pointer;font-size:24px;padding:4px 14px';
        close.onclick=()=>{panel.remove();panel=null;btn.style.display='';};head.append(title,close);panel.appendChild(head);
        const prog=document.createElement('div');prog.textContent='بدوّر بكل الأسماء (القريب والبعيد): '+names.join('، ')+(picked.excluded?' — استبعدنا '+picked.excluded+' نتيجة male/trans/trap أو مخفية':'');panel.appendChild(prog);
        document.body.appendChild(panel);
        // Expand: open each result's model page and add its similar-person
        // names (Persons / Most similar cards) to the search list too.
        try{
          const have=new Set(names.map(normName));let addedSimilar=0;
          for(const n of [...names]){
            const u=picked.urls&&picked.urls[normName(n)];if(!u)continue;
            try{
              const r=await fetch(u,{credentials:'include'});if(!r.ok)continue;
              const d=new DOMParser().parseFromString(await r.text(),'text/html');
              d.querySelectorAll('a[href*="/models/"]').forEach(a=>{
                const mm=(a.getAttribute('href')||'').match(/\/models\/[^/]+\/([^/?#]+)/);if(!mm)return;
                let sn;try{sn=decodeURIComponent(mm[1]);}catch(e){sn=mm[1];}
                if(!/^[A-Za-z0-9_.-]{2,45}$/.test(sn)||have.has(normName(sn)))return;
                have.add(normName(sn));names.push(sn);addedSimilar++;
                picked.distances[normName(sn)]=(picked.distances[normName(n)]||0.9)+0.05;
                const im=a.querySelector('img');const src=im&&(im.getAttribute('src')||im.getAttribute('data-src'));
                if(src)picked.thumbs[normName(sn)]=src;
              });
            }catch(e){}
          }
          if(addedSimilar)prog.textContent+=' — وضفنا '+addedSimilar+' اسم شبيه من كروت المشابهة داخل النتائج';
        }catch(e){}
        // Cross-origin GM requests to Recutrans fail with network 0, so hand
        // the names to a Recutrans tab where the search runs same-origin.
        prog.textContent='بنفتح التجميع في تاب Recutrans عشان البحث يشتغل من نفس الموقع…';
        // Security-check redirect strips the hash, so also hand names over
        // through GM storage, which survives the redirect.
        try{const set=(window.__rtGM&&window.__rtGM.set)||(typeof GM_setValue==='function'?GM_setValue:null);
          if(set)set('rt_collect_names',{names:names,ts:Date.now()});}catch(e){}
        const collectUrl=ORIGIN+'/performers/type:all/period:all#rt-collect='+encodeURIComponent(JSON.stringify(names));
        if(preTab&&!preTab.closed)preTab.location.href=collectUrl;
        else window.open(collectUrl,'_blank');
        if(panel){panel.remove();panel=null;}
        btn.disabled=false;btn.textContent='اجمع كل أسمائها وحساباتها';btn.style.display='';
        return;
        const ph=document.createElement('h3');ph.textContent='الحسابات';ph.style.cssText='color:#ffb300;margin:18px 0 10px;font-size:22px';panel.appendChild(ph);
        const grid=document.createElement('div');grid.style.cssText='display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px';panel.appendChild(grid);
        const empty=document.createElement('div');empty.textContent='لسه بندوّر…';panel.appendChild(empty);
        const visibleCount=()=>[...performers.values()].filter(p=>p.videoCount!==0).length;
        const relevance=p=>(p.score||0)*100+Math.min(p.videoCount||0,50);
        const sortGrids=()=>{const recs=[...performers.values()].sort((a,b)=>relevance(b)-relevance(a)||a.name.localeCompare(b.name));
          recs.forEach(p=>{const el=cardEls.get(normName(p.name));if(el){el.style.display=p.videoCount>0?'block':'none';grid.appendChild(el);}});};
        const cardEls=new Map();
        const renderCard=p=>{
          if(!(p.videoCount>0)){const old=cardEls.get(normName(p.name));if(old){old.remove();cardEls.delete(normName(p.name));}return;}
          empty.remove();
          let a=cardEls.get(normName(p.name));
          if(!a){a=document.createElement('a');a.target='_blank';a.rel='noopener noreferrer';
            a.style.cssText='display:block;direction:ltr;padding:10px;color:#eee;text-decoration:none;border:1px solid #333;border-radius:12px;background:#151515';
            a.innerHTML='<div class="rt-wrap" style="position:relative;width:100%;aspect-ratio:16/10;overflow:hidden;border-radius:9px;background:#222"><img loading="lazy" referrerpolicy="no-referrer" style="position:absolute;inset:0;max-width:none;object-fit:cover;object-position:0 0;display:block"></div><div class="rt-ph" style="width:100%;aspect-ratio:16/10;align-items:center;justify-content:center;border-radius:9px;background:#2a2a2a;color:#ffb300;font-size:64px;font-weight:700"></div><div class="rt-cap" style="font-size:18px;font-weight:700;margin-top:10px;word-break:break-word"></div>';
            cardEls.set(normName(p.name),a);grid.appendChild(a);}
          a.href=ORIGIN+'/performer/'+encodeURIComponent(p.name)+'/likes';
          const wrap=a.querySelector('.rt-wrap'),im=a.querySelector('img'),ph2=a.querySelector('.rt-ph'),cap=a.querySelector('.rt-cap');
          ph2.textContent=(p.name[0]||'?').toUpperCase();
          const sheet=p.sheet!==false;
          im.alt=p.name;im.style.width=(sheet?400:100)+'%';im.style.height=(sheet?400:100)+'%';
          if(p.thumb&&im.dataset.src!==p.thumb){im.dataset.src=p.thumb;im.onerror=()=>{wrap.style.display='none';ph2.style.display='flex';};im.src=p.thumb;}
          wrap.style.display=p.thumb?'block':'none';ph2.style.display=p.thumb?'none':'flex';
          cap.textContent=p.name+'  ('+[...p.aliases].join('، ')+')'+(p.videoCount!=null?' — '+p.videoCount+' فيديو':' — بيتحسب…');sortGrids();
        };
        const performers=new Map(), excludedAccounts=new Set();let done=0,failed=0;
        const cacheKey='rt-collect-v1:'+names.map(normName).sort().join('|');
        try{const cached=JSON.parse(localStorage.getItem(cacheKey)||'[]');
          cached.forEach(p=>{if(!(p.videoCount>0))return;const rec={name:p.name,thumb:p.thumb||'',sheet:p.sheet,videoCount:p.videoCount,score:p.score||0,counted:true,aliases:new Set(p.aliases||[])};performers.set(normName(p.name),rec);renderCard(rec);});}catch(e){}
        // Similar-name variants: letter/digit/underscore added or removed.
        const variantNames=base=>{const out=new Set(),b=base;
          const add=v=>{if(v&&v.length>=2&&/^[A-Za-z0-9_.-]+$/.test(v)&&normName(v)!==normName(b))out.add(v);};
          add(b.replace(/[_.-]+$/,''));add(b.replace(/\d+$/,''));add(b.replace(/[_.-]?\d+$/,''));
          add(b+'_');add(b+'x');add(b+'1');add(b+'69');add(b+'_x');
          if(b.length>3)add(b.slice(0,-1));
          add(b.replace(/_/g,''));add(b.replace(/([a-z])\1$/i,'$1'));add(b+b.slice(-1));
          return [...out].slice(0,8);};
        const exactQueue=names.map(n=>({name:n,source:n,variant:false}));
        const variantQueue=[];
        names.forEach(n=>variantNames(n).forEach(v=>variantQueue.push({name:v,source:n,variant:true})));
        const queue=[...exactQueue];let phase='الأسماء الأصلية';
        const totalQueue=exactQueue.length+variantQueue.length;
        const worker=async()=>{
          while(queue.length){
            const item=queue.shift();const name=item.name;
            try{
              const html=await fetchHtml(ORIGIN+'/performers/page/1/type:all/period:all/search:'+encodeURIComponent(name));
              const doc=new DOMParser().parseFromString(html,'text/html');
              const local=new Map();
              doc.querySelectorAll('a[href*="/performer/"]').forEach(a=>{
                const m=(a.getAttribute('href')||'').match(/\/performer\/([^/?#]+)/);if(!m)return;
                let n;try{n=decodeURIComponent(m[1]);}catch(e){n=m[1];}
                if(!/^[A-Za-z0-9_.-]{2,45}$/.test(n))return;
                if(!closeName(n,name)){excludedAccounts.add(normName(n));return;}
                const nl=normName(n);
                if(!local.has(nl))local.set(nl,{name:n,thumb:thumbOf(a),score:nameSimilarity(n,name)});
              });
              // Always union direct /performer/<name>/likes with search results (deterministic).
              try{const lh=await fetchHtml(ORIGIN+'/performer/'+encodeURIComponent(name)+'/likes');
                const ld0=new DOMParser().parseFromString(lh,'text/html');
                const hasVideos=!!ld0.querySelector('a[href*="/video/"]');
                const exactLink=[...ld0.querySelectorAll('a[href*="/performer/"]')].some(a=>{
                  const mm=(a.getAttribute('href')||'').match(/\/performer\/([^/?#]+)/);
                  return mm&&normName(decodeURIComponent(mm[1]))===normName(name);});
                if(hasVideos||exactLink){
                  const ex=local.get(normName(name));
                  local.set(normName(name),{name:ex?ex.name:name,thumb:(ex&&ex.thumb)||thumbOf(ld0.body||ld0.documentElement)||picked.thumbs[normName(name)]||'',sheet:!!thumbOf(ld0.body||ld0.documentElement),score:1});
                }
              }catch(e){}
              const found=[...local.values()]
                .sort((x,y)=>y.score-x.score||x.name.localeCompare(y.name)).slice(0,4)
                .filter(x=>performers.has(normName(x.name))||performers.size<40)
                .map(x=>{
                  const nl=normName(x.name);
                  if(!performers.has(nl))performers.set(nl,{name:x.name,thumb:x.thumb||picked.thumbs[normName(name)]||'',sheet:x.thumb?x.sheet!==false:false,score:0,aliases:new Set()});else if(x.thumb&&!performers.get(nl).thumb)performers.get(nl).thumb=x.thumb;
                  performers.get(nl).score=Math.max(performers.get(nl).score||0,(item.variant?0.55:1)*x.score-(picked.distances[normName(item.source)]||0)*0.15);
                  performers.get(nl).aliases.add(item.variant?('صيغة '+name+' ← '+item.source):name);
                  renderCard(performers.get(nl));
                  return x.name;
                });
              for(const pname of found){
                const rec=performers.get(normName(pname));
                if(rec&&rec.counted)continue;
                try{
                  const lh=await fetchHtml(ORIGIN+'/performer/'+encodeURIComponent(pname)+'/likes');
                  const ld=new DOMParser().parseFromString(lh,'text/html');
                  const seen=new Set();let bestThumb=null,bestViews=-1;
                  ld.querySelectorAll('a[href*="/video/"]').forEach(a=>{
                    const href=abs(a.getAttribute('href'));const vm=href.match(/\/video\/([^/?#]+)/);if(!vm||seen.has(vm[1]))return;
                    seen.add(vm[1]);
                    const card=a.closest('div,li,article')||a;
                    const t=(card.textContent||'').replace(/\s+/g,' ');
                    const vm2=t.match(/([\d][\d,.]*\s*[KMB]?)\s*(?:views?|watched)/i)||t.match(/(?:views?|watched)\D{0,12}([\d][\d,.]*\s*[KMB]?)/i);
                    let views=0;
                    if(vm2){const raw=vm2[1].replace(/,/g,'').trim();const mult=/K$/i.test(raw)?1e3:/M$/i.test(raw)?1e6:/B$/i.test(raw)?1e9:1;views=parseFloat(raw)*mult||0;}
                    const th=thumbOf(a)||thumbOf(card);
                    if(th&&views>=bestViews){bestViews=views;bestThumb=th;}
                  });
                  if(rec){rec.videoCount=seen.size;
                    if(!bestThumb){const og=ld.querySelector('meta[property="og:image"],meta[name="twitter:image"]');const os=og&&abs(og.getAttribute('content'));if(os&&!/recu-og|logo/i.test(os))bestThumb=os;}
                    if(!bestThumb)bestThumb=thumbOf(ld.body||ld.documentElement);
                    if(bestThumb){rec.thumb=bestThumb;rec.sheet=!/recu-og|og:image/i.test(bestThumb);}rec.counted=true;renderCard(rec);}
                }catch(e){failed++;}
              }
            }catch(e){
              // Fallback: one direct likes request only (no search) for exact names.
              let recovered=false;
              if(!item.variant){try{const lh=await fetchHtml(ORIGIN+'/performer/'+encodeURIComponent(name)+'/likes');
                const ld=new DOMParser().parseFromString(lh,'text/html');
                const seen=new Set();ld.querySelectorAll('a[href*="/video/"]').forEach(a=>{const vm=(a.getAttribute('href')||'').match(/\/video\/([^/?#]+)/);if(vm)seen.add(vm[1]);});
                if(seen.size){const k=normName(name);const rec=performers.get(k)||{name,thumb:thumbOf(ld.body||ld.documentElement)||'',sheet:true,score:1,aliases:new Set([name])};
                  rec.videoCount=seen.size;rec.counted=true;performers.set(k,rec);renderCard(rec);recovered=true;}
              }catch(e2){}}
              if(!recovered)failed++;
            }
            done++;btn.textContent='بيجمع… '+done+'/'+totalQueue;
            prog.textContent='المرحلة: '+phase+' — اتفحص '+done+'/'+totalQueue+' — لقينا '+visibleCount()+' حساب'+(failed?' — فشل '+failed+' طلب بعد إعادة المحاولة':'')+(lastErr?' — آخر خطأ: '+lastErr:'')+' — فاضل '+(totalQueue-done);
          }
        };
        prog.textContent='بنجهّز جلسة الموقع…';
        try{await fetchHtml(ORIGIN+'/');}catch(e){}
        try{const known=JSON.parse(localStorage.getItem('rt-known-accounts')||'{}');
          names.forEach(n=>{const k=normName(n),v=known[k];if(v&&v.videoCount>0&&!performers.has(k)){const rec={name:v.name||n,thumb:v.thumb||'',sheet:v.sheet,videoCount:v.videoCount,score:1,counted:true,aliases:new Set([n])};performers.set(k,rec);renderCard(rec);}});}catch(e){}
        prog.textContent='المرحلة: الأسماء الأصلية — بندوّر…';
        await Promise.all(Array.from({length:1},()=>worker()));
        phase='الصيغ القريبة';queue.push(...variantQueue);
        prog.textContent='خلصنا الأسماء الأصلية، دلوقتي الصيغ القريبة — لقينا '+visibleCount()+' حساب';
        await Promise.all(Array.from({length:1},()=>worker()));
        try{localStorage.setItem(cacheKey,JSON.stringify([...performers.values()].filter(p=>p.videoCount>0).map(p=>({name:p.name,thumb:p.thumb,sheet:p.sheet,videoCount:p.videoCount,score:p.score||0,aliases:[...p.aliases]}))));}catch(e){}
        try{const known=JSON.parse(localStorage.getItem('rt-known-accounts')||'{}');
          performers.forEach((v,k)=>{if(v.videoCount>0)known[k]={name:v.name,thumb:v.thumb,sheet:v.sheet,videoCount:v.videoCount};});
          localStorage.setItem('rt-known-accounts',JSON.stringify(known));}catch(e){}
        prog.textContent='خلص: '+visibleCount()+' حساب من '+names.length+' اسم وصيغهم القريبة'+(failed?' — فشل '+failed+' طلب'+(lastErr?' (آخر خطأ: '+lastErr+')':' (ممكن تحقق موقع)'):'');
sortGrids();
        if(!performers.size)empty.textContent='ما لقيناش حسابات مطابقة في الموقع.';
        btn.disabled=false;btn.textContent='اجمع كل أسمائها وحساباتها';
      };
      const mount=()=>{
        if(!(/^\/(jobs|models)\//.test(location.pathname))||document.getElementById('rt-collect-all')||!document.body)return;
        const btn=document.createElement('button');btn.id='rt-collect-all';btn.type='button';
        btn.textContent='اجمع كل أسمائها وحساباتها';
        btn.style.cssText='position:fixed;right:16px;bottom:16px;z-index:2147483647;background:#ffb300;color:#111;border:0;border-radius:8px;padding:12px 16px;font:700 14px system-ui;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.6)';
        btn.onclick=()=>collect(btn);document.body.appendChild(btn);
      };
      if(document.body)mount();else document.addEventListener('DOMContentLoaded',mount,{once:true});
      new MutationObserver(mount).observe(document.documentElement,{childList:true,subtree:true});
    })();
    const sleep = ms => new Promise(r => setTimeout(r, ms));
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

  // Opening a performer profile goes straight to Liked recordings:
  // /performer/<name> -> /performer/<name>/likes
  // Only the exact main profile redirects; /likes, /views, recording and
  // other subpages never do. Clicking Recent / Back to performer from a
  // performer subpage sets a one-time skip so those links are not trapped.
  function likedRedirect() {
    if (!/recutrans|recurbate|recu\.me/i.test(location.hostname)) return false;
    const m = location.pathname.match(/^\/performer\/([^/]+)\/?$/i);
    if (!m) return false;
    const name = m[1];
    try {
      if (sessionStorage.getItem('rt-skip-liked') === name) {
        sessionStorage.removeItem('rt-skip-liked');
        return false;
      }
    } catch (e) {}
    location.replace(location.origin + '/performer/' + name + '/likes');
    return true;
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a) return;
    let url;
    try { url = new URL(a.href, location.origin); } catch (err) { return; }
    const target = url.pathname.match(/^\/performer\/([^/]+)\/?$/i);
    if (!target || url.origin !== location.origin) return;
    const label = (a.textContent || '').trim();
    const fromSubpage = /^\/performer\/[^/]+\/.+/i.test(location.pathname);
    if (fromSubpage || /^(recent|back to performer)$/i.test(label)) {
      try { sessionStorage.setItem('rt-skip-liked', target[1]); } catch (err) {}
    }
  }, true);
  if (likedRedirect()) return;

  // Paste-replace, scoped to the site's performer search box only.
  // Focus selects the old text; paste replaces it fully (trimmed, extra
  // spaces collapsed) and fires input/change/keyup so suggestions appear.
  // Clicking a suggestion fills its name and keeps the list open instead
  // of navigating; Ctrl/Cmd/Shift/Alt/middle click keep normal behaviour.
  (function pasteReplaceSearch() {
    if (!/recutrans|recurbate|recu\.me/i.test(location.hostname)) return;
    let lastSearch = null;
    let savedList = null; // {parent, next, node} to restore a hidden list

    function isSearchInput(el) {
      if (!el || el.tagName !== 'INPUT') return false;
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      if (!/^(text|search|)$/.test(type)) return false;
      const hint = [el.id, el.name, el.className, el.placeholder,
        el.getAttribute('aria-label'), el.getAttribute('autocomplete'),
        el.getAttribute('role')].join(' ').toLowerCase();
      if (/pass|email|mail|user(name)?\s*(login)?$|login|phone|date/.test(hint) &&
          !/search/.test(hint)) return false;
      return /search|performer|model|autocomplete|combobox/.test(hint) ||
        !!el.closest('form[action*="search" i], [class*="search" i], [id*="search" i]');
    }
    function setVal(el, v) {
      const proto = HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value');
      if (setter && setter.set) setter.set.call(el, v); else el.value = v;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: v }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: v.slice(-1) || '' }));
    }
    function clean(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }

    // Hide the site's own suggestion row whose text is exactly
    // "request". The native dropdown is a generic element appended
    // at the end of <body> (no search/suggest classes to key on),
    // so scan broadly: any clickable row anywhere on a recu page
    // whose whole text is exactly "request" gets hidden. A
    // MutationObserver re-checks whenever the list is rebuilt or
    // re-labelled; a hidden row reused for a real name is restored.
    (function hideNativeRequestSuggestion() {
      const norm = (el) => clean(el && el.textContent)
        .replace(/^[^\p{L}\p{N}_]+/u, '').replace(/[^\p{L}\p{N}_]+$/u, '')
        .toLowerCase();
      const ROWS = 'a[href], li, button, [role="option"], [role="menuitem"],' +
        ' [onclick], div, span';
      function clickable(el) {
        for (let n = el, i = 0; n && n !== document.body && i < 5;
             n = n.parentElement, i++) {
          if (n.matches && n.matches('a[href], li, button, [role="option"],' +
              ' [role="menuitem"], [onclick]')) return true;
          try {
            if (getComputedStyle(n).cursor === 'pointer') return true;
          } catch (e) {}
        }
        return false;
      }
      // Climb to the outermost ancestor that still says exactly
      // "request" so the whole row (icon + label) disappears, not
      // just the inner label leaving a blank clickable strip.
      function rowOf(el) {
        let row = el;
        for (let n = el.parentElement, i = 0;
             n && n !== document.body && i < 5; n = n.parentElement, i++) {
          if (norm(n) !== 'request') break;
          row = n;
        }
        return row;
      }
      let queued = false, lastRun = 0;
      function scan() {
        queued = false;
        lastRun = Date.now();
        try {
          if (!document.body) return;
          // Restore rows we hid that no longer say exactly "request".
          for (const el of document.querySelectorAll('[data-rt-hidden-request]')) {
            if (norm(el) !== 'request') {
              el.removeAttribute('data-rt-hidden-request');
              el.style.removeProperty('display');
            }
          }
          for (const el of document.body.querySelectorAll(ROWS)) {
            if (el.closest('[id^="rt-"], [class^="rt-"]')) continue;
            if (el.hasAttribute('data-rt-hidden-request')) continue;
            if (el.parentElement &&
                el.parentElement.closest('[data-rt-hidden-request]')) continue;
            const t = el.textContent;
            if (!t || t.length > 24 || norm(el) !== 'request') continue;
            const row = rowOf(el);
            if (!row || row === document.body) continue;
            if (row.closest('[id^="rt-"], [class^="rt-"]')) continue;
            if (!clickable(row)) continue;
            // Row-sized only: never swallow a big page section that
            // happens to contain nothing but the word.
            const r = row.getBoundingClientRect();
            if (r.height > 90 || r.width < 40) continue;
            row.setAttribute('data-rt-hidden-request', '1');
            row.style.setProperty('display', 'none', 'important');
          }
        } catch (e) {}
      }
      function schedule() {
        if (queued) return;
        queued = true;
        const wait = Math.max(0, 120 - (Date.now() - lastRun));
        setTimeout(() => requestAnimationFrame(scan), wait);
      }
      try {
        new MutationObserver(schedule).observe(document.documentElement, {
          childList: true, subtree: true, characterData: true
        });
      } catch (e) {}
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', schedule, { once: true });
      }
      schedule();
    })();

    // Fail-safe reveal: NEVER hide body/page. Anti-flash only hides plain
    // performer list links, and always reveals within 1s or on any error.
    window.__rtReveal=function(){
      try{
        document.getElementById('rt-anti-flash')?.remove();
        if(document.body)document.body.classList.add('rt-ready');
        for(const el of [document.documentElement,document.body,
          ...document.querySelectorAll('main,header,nav,.rt-grid')]){
          if(!el)continue;
          el.classList?.remove('rt-trending-hidden');
          if(el.style.display==='none')el.style.removeProperty('display');
          if(el.style.visibility==='hidden')el.style.removeProperty('visibility');
          if(el.style.opacity==='0')el.style.removeProperty('opacity');
        }
        // Search + pagination must always be visible.
        for(const el of document.querySelectorAll('input,form')){
          if(el.style.display==='none'&&/search/i.test((el.placeholder||'')+' '+(el.className||'')+' '+(el.id||'')))
            el.style.removeProperty('display');
        }
      }catch(e){}
    };
    window.addEventListener('error',()=>window.__rtReveal(),true);
    window.addEventListener('unhandledrejection',()=>window.__rtReveal());
    if (/\/performers\//.test(location.pathname)) {
      const st=document.createElement('style'); st.id='rt-anti-flash';
      // Plain list links only: never cards, header/nav/search/pagination.
      st.textContent='body:not(.rt-ready) a[href*="/performer/"]:not(.rt-card){visibility:hidden!important}'+
        'header a,nav a,.rt-grid a{visibility:visible!important}';
      document.documentElement.appendChild(st);
      setTimeout(()=>window.__rtReveal(),1000); // hard fail-safe
    }
    // Prevent site find-as-you-type navigation while typing/pasting:
    // block Enter/submit and history pushes to search: URLs while focused.
    document.addEventListener('keydown',(e)=>{ if(isSearchInput(e.target)&&e.key==='Enter'){e.preventDefault();e.stopImmediatePropagation();} },true);
    document.addEventListener('submit',(e)=>{ if(e.target.querySelector&&[...e.target.querySelectorAll('input')].some(isSearchInput)){e.preventDefault();e.stopImmediatePropagation();} },true);
    for(const m of ['pushState','replaceState']){ const orig=history[m]; history[m]=function(st,t,u){ try{ if(lastSearch&&document.activeElement===lastSearch&&u&&/search:/.test(String(u))) return; }catch(e){} return orig.apply(this,arguments); }; }
    // Block site find-as-you-type (Loading performers list -> black page):
    // stop its input/keyup handlers in capture; we provide our own dropdown.
    let ownDropdown=null, suggestTimer=null, suggestSeq=0;
    function hideLoadingOverlay(){ for(const e of document.querySelectorAll('div,span,p')){ if(/loading performers list/i.test(e.textContent||'')&&(e.textContent||'').length<80){
      // Hide only the overlay itself; never climb into page containers
      // (that blacked out the whole page).
      if(!e.querySelector('.rt-grid,input,header,nav')) e.style.setProperty('display','none','important');
      const par=e.parentElement;
      if(par&&par!==document.body&&par.children.length<=2&&!par.querySelector('.rt-grid,input,header,nav')&&par.querySelectorAll('a[href]').length<5)
        par.style.setProperty('display','none','important');
    } } }
    setInterval(hideLoadingOverlay,500);
    for(const ev of ['input','keyup','change']){
      document.addEventListener(ev,(e)=>{ if(isSearchInput(e.target)){ e.stopPropagation(); e.stopImmediatePropagation();
        if(ev==='input') scheduleSuggest(e.target); } },true);
    }
    function ensureDropdown(input){
      if(ownDropdown&&ownDropdown.isConnected) return ownDropdown;
      ownDropdown=document.createElement('div'); ownDropdown.id='rt-suggest';
      ownDropdown.style.cssText='position:fixed;z-index:2147483647;background:#fff;color:#111;border:1px solid #999;border-radius:6px;box-shadow:0 4px 16px rgba(0,0,0,.4);overflow:hidden;font:15px system-ui,sans-serif;min-width:240px';
      document.body.appendChild(ownDropdown); return ownDropdown;
    }
    function closeDropdown(){ if(ownDropdown)ownDropdown.style.display='none'; suggestSeq++; clearTimeout(suggestTimer); }
    function isPaginationTarget(t){ const a=t&&t.closest&&t.closest('a[href],button'); if(!a)return false; const label=(a.textContent||'').trim(); let url=null; try{url=new URL(a.href||'',location.origin);}catch(e){}
      return /^(«|‹|<)?\s*(prev|previous)$/i.test(label)||/^(next)\s*(»|›|>)?$/i.test(label)||label==='«'||label==='»'||(/^\d+$/.test(label)&&!!url&&/\/page\/\d+\//.test(url.pathname))||(!!url&&/\/page\/\d+\//.test(url.pathname)&&/pagination|pager|page/i.test((a.className||'')+' '+((a.closest('[class*="pagination" i],[class*="pager" i],nav')||{}).className||''))); }
    document.addEventListener('keydown',(e)=>{ if(e.key==='Escape')closeDropdown(); },true);
    document.addEventListener('mousedown',(e)=>{ if(isPaginationTarget(e.target)){closeDropdown();return;}
      if(ownDropdown&&ownDropdown.style.display!=='none'&&!ownDropdown.contains(e.target)&&e.target!==lastSearch)closeDropdown(); },true);
    // Blur search when user scrolls away so typing later cannot yank page to focused box.
    let scrollBlurTimer=null;
    window.addEventListener('scroll',()=>{ clearTimeout(scrollBlurTimer); scrollBlurTimer=setTimeout(()=>{ const el=document.activeElement;
      if(isSearchInput(el)){ const r=el.getBoundingClientRect(); if(r.bottom<0||r.top>innerHeight){ el.blur(); closeDropdown(); } } },120); },{passive:true});
    function positionDropdown(input){ const r=input.getBoundingClientRect(); const d=ensureDropdown(input);
      d.style.left=Math.max(4,Math.min(r.left,innerWidth-r.width-4))+'px'; d.style.top=(r.bottom+2)+'px'; d.style.width=Math.max(240,r.width)+'px'; }
    function scheduleSuggest(input){
      clearTimeout(suggestTimer); const q=clean(input.value); const seq=++suggestSeq;
      if(q.length<2){ if(ownDropdown)ownDropdown.style.display='none'; return; }
      suggestTimer=setTimeout(async()=>{
        try{
          const url=location.origin+'/performers/page/1/type:all/period:all/search:'+encodeURIComponent(q);
          const r=await fetch(url,{credentials:'same-origin'}); if(!r.ok||seq!==suggestSeq)return;
          const names=parseSuggestionNames(await r.text(),8); if(seq!==suggestSeq)return;
          const d=ensureDropdown(input); positionDropdown(input);
          d.innerHTML='';
          if(!names.length){ d.style.display='none'; return; }
          for(const name of names){
            const row=document.createElement('div'); row.textContent='👤 '+name; row.dataset.name=name;
            row.style.cssText='padding:9px 12px;cursor:pointer;border-bottom:1px solid #eee';
            row.addEventListener('mouseenter',()=>row.style.background='#eee');
            row.addEventListener('mouseleave',()=>row.style.background='');
            row.addEventListener('mousedown',(ev)=>{
              if(ev.ctrlKey||ev.metaKey||ev.shiftKey||ev.altKey||ev.button!==0){ window.open(location.origin+'/performer/'+encodeURIComponent(name),'_blank'); return; }
              ev.preventDefault(); ev.stopPropagation();
              location.href=location.origin+'/performer/'+encodeURIComponent(name); // left click opens same page
            });
            d.appendChild(row);
          }
          d.style.display='block';
        }catch(e){}
      },350);
    }
    document.addEventListener('focusin',(e)=>{ if(isSearchInput(e.target)&&clean(e.target.value).length>=2) scheduleSuggest(e.target); },true);
    document.addEventListener('focusin', (e) => {
      if (!isSearchInput(e.target)) return;
      lastSearch = e.target;
      setTimeout(() => { try { e.target.select(); } catch (err) {} }, 0);
    }, true);

    document.addEventListener('paste', (e) => {
      const el = document.activeElement;
      if (!isSearchInput(el)) return;
      const txt = clean((e.clipboardData || window.clipboardData || {}).getData &&
        (e.clipboardData || window.clipboardData).getData('text'));
      if (!txt) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      lastSearch = el;
      setVal(el, txt); scheduleSuggest(el);
      try { el.setSelectionRange(txt.length, txt.length); } catch (err) {}
    }, true);

    function suggestionFrom(target) {
      if (!target || !target.closest) return null;
      if (isPaginationTarget(target)) return null;
      if (target.closest('#rt-suggest')) return null; // own rows handle themselves
      const item = target.closest(
        'li, [role="option"], a[href*="/performer/"], ' +
        '[class*="suggest" i] *, [class*="autocomplete" i] *, [class*="dropdown" i] li');
      if (!item) return null;
      const list = item.closest(
        'ul, [role="listbox"], [class*="suggest" i], [class*="autocomplete" i], [class*="dropdown" i]');
      if (!list || list === item && !/^(LI|UL)$/.test(item.tagName)) return null;
      // Must sit by the search box we last used (not a nav menu).
      const input = (lastSearch && document.contains(lastSearch)) ? lastSearch
        : document.querySelector('input[type="search"], input[placeholder*="search" i]');
      if (!input || !isSearchInput(input)) return null;
      const lr = list.getBoundingClientRect(), ir = input.getBoundingClientRect();
      if (lr.height && (lr.top < ir.top - 20 || lr.top - ir.bottom > 300)) return null;
      let name = '';
      const a = item.closest('a[href]') || item.querySelector('a[href]');
      if (a) {
        const m = (a.getAttribute('href') || '').match(/\/performer\/([^/?#]+)/i);
        if (m) name = decodeURIComponent(m[1]);
      }
      if (!name) {
        name = clean(item.textContent)
          .replace(/\s+\d+\s*(seconds?|minutes?|hours?|days?|weeks?|months?|years?)\b.*$/i, '')
          .split(' ')[0];
      }
      if (!name || name.length > 80 || /^(next|prev|previous)$/i.test(name)) return null;
      return { item, list, input, name };
    }
    function keepListOpen(list) {
      savedList = { parent: list.parentNode, next: list.nextSibling, node: list };
      const show = () => {
        if (!document.contains(list) && savedList.parent) {
          savedList.parent.insertBefore(list, savedList.next);
        }
        list.style.setProperty('display', 'block', 'important');
        list.style.setProperty('visibility', 'visible', 'important');
        list.style.setProperty('opacity', '1', 'important');
      };
      show();
      [50, 150, 400, 900].forEach((ms) => setTimeout(show, ms));
    }
    function onPick(e) {
      if (e.button !== undefined && e.button !== 0) return; // middle/right click: normal
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // modifier: normal
      if (isPaginationTarget(e.target)) { closeDropdown(); return; } // pagination always navigates
      const s = suggestionFrom(e.target);
      if (!s) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      location.href=location.origin+'/performer/'+encodeURIComponent(s.name); // left click opens same page
    }
    // mousedown first so the input never blurs (blur is what hides the list);
    // click as backstop for items that only react there.
    document.addEventListener('pointerdown', onPick, true);
    document.addEventListener('mousedown', onPick, true);
    document.addEventListener('click', onPick, true);
  })();

  const CACHE_KEY = 'performer-info-cache-v7'; // v7: name-variant thumb retry; false noRecordings from v6 dropped
  const CACHE_TTL = 7 * 24 * 3600 * 1000;
  const CONCURRENCY = 8; // merged: profile fetches are shared with the filter, no duplicate storm

  // === PURE START ===
  function normalizeSexValue(v) {
    v = String(v || '').toLowerCase().trim().replace(/^(a|an|the)\s+/, '');
    if (/^(f|female|woman|women|girl|girls)$/.test(v)) return 'female';
    if (/^(m|male|man|men|boy|boys|gay)$/.test(v)) return 'male';
    if (/^(c|couple|couples|duo)$/.test(v)) return 'couple';
    if (/^(t|trans|transgender|transsexual|shemale|ladyboy)$/.test(v)) return 'trans';
    if (/\bcouples?\b|\bduo\b/.test(v)) return 'couple';
    if (/\btrans(?:gender|sexual)?\b|\bshemale\b|\bladyboy\b/.test(v)) return 'trans';
    if (/\bfemale\b|\bwoman\b|\bwomen\b|\bgirls?\b/.test(v)) return 'female';
    if (/\bmale\b|\bman\b|\bmen\b|\bboys?\b/.test(v)) return 'male';
    return 'unknown';
  }
  function parseSex(text) {
    let t = String(text || '')
      .replace(/&quot;/gi, '"').replace(/&#0?34;/g, '"')
      .replace(/&amp;/gi, '&').replace(/\\\//g, '/')
      .replace(/\\u0022/gi, '"');
    // 1) JSON / JS object fields: "gender":"male", sex:'f', category: "couple"
    let m;
    const jsonRe = /["']?(?:performer[_-]?type|gender|sex|category|type)["']?\s*[:=]\s*["']([A-Za-z][A-Za-z ]{0,24})["']/gi;
    while ((m = jsonRe.exec(t))) {
      const v = normalizeSexValue(m[1]);
      if (v !== 'unknown') return v;
    }
    // 2) HTML attributes: data-gender="male", data-sex='f', gender="female"
    const attrRe = /\b(?:data-(?:gender|sex|category|type|performer-type)|gender|sex|category)\s*=\s*["']([A-Za-z][A-Za-z ]{0,24})["']/gi;
    while ((m = attrRe.exec(t))) {
      const v = normalizeSexValue(m[1]);
      if (v !== 'unknown') return v;
    }
    // 3) Labelled text: Sex: A Man / Gender - Female / Category: Couple
    const labelRe = /(?:Sex|Gender|Category)\s*[:\-–]\s*(?:<[^>]+>\s*)*["']?((?:a\s+|an\s+)?[A-Za-z][A-Za-z ]{0,24})/gi;
    while ((m = labelRe.exec(t))) {
      const v = normalizeSexValue(m[1]);
      if (v !== 'unknown') return v;
    }
    // 4) Explicit phrases only (never nav type: links, which list all types)
    m = t.match(/\b(?:is|as)\s+an?\s+(female|male|trans(?:gender)?|couple)\s+(?:performer|model|cam\s*model)\b/i)
      || t.match(/\b(female|male|trans(?:gender)?|couple)\s+(?:performer|model)\b/i);
    if (m) return normalizeSexValue(m[1]);
    return 'unknown';
  }
  function indexHasPerformer(html, name) {
    // Verified live 2026-12-21: type:+search: filtering works, search
    // results link as /performer/<name>?block=performers, BUT every index
    // page also carries a Trending Performers section with plain
    // /performer/<name> links. Matching those would classify a trending
    // performer as the first type queried (male). So only search-result
    // links (?block=performers) count; anything else is not evidence.
    const want = String(name || '').toLowerCase();
    const re = /href\s*=\s*["']([^"']*\/performer\/([^/"'?#]+)\?[^"']*\bblock=performers\b[^"']*)["']/gi;
    let m;
    while ((m = re.exec(String(html || '')))) {
      let got = m[2];
      try { got = decodeURIComponent(got); } catch (e) {}
      if (got.toLowerCase() === want) return true;
    }
    return false;
  }

  function displayName(raw) {
    let s = String(raw || '');
    try { s = decodeURIComponent(s); } catch (e) {}
    return s.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[_-]+/g, ' ').trim();
  }

  function nameFromHref(href) {
    let path;
    try { path = new URL(href, 'https://example.invalid').pathname; }
    catch (e) { return ''; }
    const seg = path.split('/').filter(Boolean);
    for (let i = seg.length - 1; i >= 0; i--) {
      const s = seg[i];
      if (/^\d+$/.test(s)) continue;
      if (/^(play|video|videos|watch|profile|performer|model|user|channel|page)$/i.test(s)) continue;
      return displayName(s);
    }
    return '';
  }

  function thumbScore(url, bonus) {
    const u = String(url || '').toLowerCase();
    if (!u || u.startsWith('data:')) return -999;
    let s = bonus || 0;
    if (/logo|icon|sprite|placeholder|favicon|recu-og|og-image|og_image|generic|chaturbate/.test(u)) return -999;
    if (/avatar/.test(u)) s -= 35; // usable last-resort fallback
    if (/thumb|preview|poster|cover|snapshot|screen/.test(u)) s += 30;
    if (/\.(jpe?g|png|webp)(\?|$)/.test(u)) s += 10;
    if (/\.(svg|gif)(\?|$)/.test(u)) s -= 50;
    return s;
  }
  function parseViewCount(text) {
    const t = String(text || '');
    const m = t.match(/(?:\u{1F441}|views?|watched)\D{0,12}([\d][\d,.\s]*\s*[KMB]?)/iu)
      || t.match(/([\d][\d,.]*\s*[KMB]?)\s*(?:views?|watched)/i);
    if (!m) return -1;
    let v = m[1].replace(/[\s,]/g, '');
    const mult = /K$/i.test(v) ? 1e3 : /M$/i.test(v) ? 1e6 : /B$/i.test(v) ? 1e9 : 1;
    v = parseFloat(v.replace(/[KMB]$/i, ''));
    return isNaN(v) ? -1 : Math.round(v * mult);
  }
  function parseSuggestionNames(html, limit) {
    const out=[]; const seen=new Set();
    const re=/href\s*=\s*["'][^"']*\/performer\/([^/"'?#]+)\?[^"']*\bblock=performers\b[^"']*["']/gi;
    let m; while((m=re.exec(String(html||'')))){ let n=m[1]; try{n=decodeURIComponent(n);}catch(e){}
      const k=n.toLowerCase(); if(k!=='request'&&!seen.has(k)){seen.add(k);out.push(n);} if(out.length>=(limit||8))break; }
    return out;
  }
  function nameVariants(name, href) {
    const out=[]; const seen=new Set();
    const add=(v)=>{ v=String(v||'').trim(); const k=v.toLowerCase(); if(v&&!seen.has(k)){seen.add(k);out.push(v);} };
    let slug='';
    try { const m=new URL(href||'','https://example.invalid').pathname.match(/\/performer\/([^/]+)/); if(m) slug=decodeURIComponent(m[1]); } catch(e){}
    for (const base of [slug, name]) {
      if(!base) continue;
      add(base); add(base.replace(/\s+/g,'_')); add(base.replace(/_/g,' '));
      add(base.replace(/\s+/g,'_')+'_'); add(base.replace(/_+$/,''));
      add(base.replace(/\s+/g,'_').replace(/_+$/,'')+'_');
    }
    return out;
  }
  // === PURE END ===

  let cacheObj = (() => {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}'); }
    catch (e) { return {}; }
  })();
  let cacheTimer = null;
  function readCache() { return cacheObj; }
  function writeCache(cache) {
    cacheObj = cache;
    clearTimeout(cacheTimer);
    cacheTimer = setTimeout(() => {
      try {
        const names = Object.keys(cacheObj);
        if (names.length > 3000) {
          names.sort((a, b) => (cacheObj[a].ts || 0) - (cacheObj[b].ts || 0));
          for (const n of names.slice(0, names.length - 3000)) delete cacheObj[n];
        }
        localStorage.setItem(CACHE_KEY, JSON.stringify(cacheObj));
      } catch (e) {}
    }, 400);
  }

  // Seed sex values cached by the old separate filter script (v1 cache).
  try {
    const oldSex = Object.assign({}, JSON.parse(localStorage.getItem('performer-info-cache-v1') || '{}'), JSON.parse(localStorage.getItem('performer-info-cache-v3') || '{}'), JSON.parse(localStorage.getItem('performer-info-cache-v5') || '{}'), JSON.parse(localStorage.getItem('performer-info-cache-v6') || '{}'));
    for (const [n, v] of Object.entries(oldSex)) {
      if (!v || typeof v !== 'object') continue;
      if (!cacheObj[n] && !v.noRecordings) cacheObj[n] = Object.assign({}, v);
      else if (v.sex && v.sex !== 'unknown' && (!cacheObj[n].sex || cacheObj[n].sex === 'unknown')) {
        cacheObj[n] = Object.assign({}, cacheObj[n], { sex: v.sex, ts: cacheObj[n].ts || v.ts || Date.now() });
      }
    }
  } catch (e) {}
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let generation = 0; // bumped on AJAX URL change; stale workers stop

  function collectThumbs(doc, html, name) {
    const found = new Map();
    const add = (url, bonus) => {
      if (!url) return;
      url = String(url).trim().replace(/&amp;/g, '&');
      if (!url || url.startsWith('data:')) return;
      try { url = new URL(url, location.origin).href; } catch (e) { return; }
      const low = url.toLowerCase();
      if (/\/flags\/|favicon|recu-og|og-image|\.svg(\?|$)/.test(low)) return;
      const score = thumbScore(url, bonus);
      if (score <= -50) return;
      if (!found.has(url) || found.get(url) < score) found.set(url, score);
    };
    const addFrom = (root, bonus) => {
      if (!root || !root.querySelectorAll) return;
      const nodes = [root, ...root.querySelectorAll('img,video,[style*="background"],[data-thumb],[data-poster],[data-preview],[data-image],[data-src]')];
      for (const n of nodes) {
        if (!n.getAttribute) continue;
        // Lazy-load attributes hold the real image; plain src is often the
        // site placeholder (the black "R" card), so rank them higher.
        add(n.getAttribute('data-src'), bonus + 30);
        add(n.getAttribute('data-lazy'), bonus + 30);
        add(n.getAttribute('data-original'), bonus + 30);
        add(n.getAttribute('data-thumb'), bonus + 30);
        add(n.getAttribute('data-poster'), bonus + 30);
        add(n.getAttribute('data-preview'), bonus + 30);
        add(n.getAttribute('data-image'), bonus + 30);
        add(n.getAttribute('poster'), bonus + 25);
        const ss = n.getAttribute('srcset') || n.getAttribute('data-srcset');
        if (ss) {
          const parts = ss.split(',').map((x) => x.trim().split(/\s+/)).filter((x) => x[0]);
          parts.sort((a, b) => (parseInt(b[1]) || 0) - (parseInt(a[1]) || 0));
          if (parts[0]) add(parts[0][0], bonus + 28);
        }
        const style = n.getAttribute('style') || '';
        const m = style.match(/url\(["']?([^"')]+)["']?\)/);
        if (m) add(m[1], bonus + 26);
        add(n.getAttribute('src'), bonus);
      }
    };
    // Most-viewed recording first: find each recording card, parse its view
    // count (eye icon / "views" near the thumb), rank its thumb by views.
    // A single recording naturally wins; no view data -> falls through below.
    const seenCards = new Set();
    for (const a of doc.querySelectorAll('a[href*="/video"],a[href*="/recording"],a[href*="/watch"],a[href*="/play/"],a[href*="/clip"]')) {
      let el = a;
      for (let depth = 0; el && depth < 6; depth++, el = el.parentElement) {
        if (!el.querySelector || !el.querySelector('img')) continue;
        const views = parseViewCount(el.textContent || '');
        if (views >= 0 && !seenCards.has(el)) {
          seenCards.add(el);
          addFrom(el, 1000 + Math.log10(views + 1) * 200);
          break;
        }
      }
      if (seenCards.size >= 60) break;
    }
    // Recording cards first: climb from each video link, collecting from the
    // link itself and its ancestors (thumbnail is often a sibling/background).
    const videoLinks = [...doc.querySelectorAll(
      'a[href*="/video"],a[href*="/recording"],a[href*="/watch"],a[href*="/play/"],a[href*="/clip"]'
    )].slice(0, 8);
    videoLinks.forEach((a, i) => {
      let el = a;
      for (let depth = 0; el && depth < 4; depth++, el = el.parentElement) {
        addFrom(el, 80 - i * 5 - depth * 8);
      }
    });
    // Always scan body images too: Recordings thumbs may not be inside a
    // recognisable video link (aniellia_shine case). Lower bonus keeps
    // recording-card images ranked first.
    addFrom(doc.body, -20);
    const urls = String(html || '').replace(/\\\//g, '/').replace(/&quot;/g, '"').match(/https?:\/\/[^\s"'<>)\\]+?\.(?:jpe?g|png|webp)(?:\?[^\s"'<>)\\]*)?/gi) || [];
    for (const u of urls) add(u, 1);
    // og:image last: on archive sites it is usually the generic site logo.
    const og = doc.querySelector('meta[property="og:image"], meta[name="twitter:image"]');
    if (og) add(og.getAttribute('content'), -30);
    const ranked = [...found.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    // Chaturbate live-thumb fallback by performer name (archive names may be
    // offline; the loader below rejects it if it does not return an image).
    if (/recutrans|recurbate|recu\.me/i.test(location.hostname) && name) {
      for (const v of nameVariants(name, '')) {
        ranked.push('https://thumb.live.mmcdn.com/ri/' + encodeURIComponent(v) + '.jpg');
        ranked.push('https://thumb.live.mmcdn.com/riw/' + encodeURIComponent(v) + '.jpg');
      }
    }
    return [...new Set(ranked)].slice(0, 12);
  }

  function analyzePage(doc, html, name) {
    const text = (doc.body ? doc.body.textContent : html) || '';
    const recLinks = doc.querySelectorAll('a[href*="/video"],a[href*="/recording"],a[href*="/watch"],a[href*="/play/"],a[href*="/clip"]');
    const noRec = /no recordings available|no recordings found/i.test(text);
    return { thumbs: collectThumbs(doc, html, name), hasRecordings: recLinks.length > 0 && !noRec, noRecText: noRec };
  }
  async function fetchDoc(url) {
    let lastErr;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const ctrl = new AbortController();
        const to = setTimeout(() => ctrl.abort(), 12000);
        const res = await fetch(url, { credentials: 'same-origin', signal: ctrl.signal });
        clearTimeout(to);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const html = await res.text();
        if (html.length <= 500) throw new Error('short html');
        return { html, doc: new DOMParser().parseFromString(html, 'text/html') };
      } catch (e) {
        lastErr = e;
        if (attempt < 2) await sleep(700 * 2 ** attempt + Math.random() * 400);
      }
    }
    throw lastErr;
  }
  function performerBase(href, name) {
    try {
      const u = new URL(href, location.origin);
      const m = u.pathname.match(/^(\/performer\/[^/]+)/);
      if (m) return location.origin + m[1];
    } catch (e) {}
    return location.origin + '/performer/' + encodeURIComponent(name);
  }

  // Strong sex fallback: exact-name lookup in the site's own type index.
  // Order male/trans first (the ones the filter must hide), then
  // female/couple; stop at first exact /performer/<name> match.
  const sexLookupPromises = {};
  async function lookupSexByTypeIndex(name) {
    if (!/recutrans|recurbate|recu\.me/i.test(location.hostname)) return 'unknown';
    if (!sexLookupPromises[name]) {
      sexLookupPromises[name] = (async () => {
        for (const type of ['male', 'trans', 'female', 'couple']) {
          try {
            const url = location.origin + '/performers/page/1/type:' + type +
              '/period:all/search:' + encodeURIComponent(name);
            const ctrl = new AbortController();
            const to = setTimeout(() => ctrl.abort(), 10000);
            const r = await fetch(url, { credentials: 'same-origin', signal: ctrl.signal });
            clearTimeout(to);
            if (!r.ok) continue;
            const html = await r.text();
            if (indexHasPerformer(html, name)) return type;
          } catch (e) {}
        }
        return 'unknown';
      })().finally(() => { delete sexLookupPromises[name]; });
    }
    return sexLookupPromises[name];
  }
  async function resolveSex(name, mainHtml) {
    let sex = parseSex(mainHtml);
    if (sex === 'unknown') sex = await lookupSexByTypeIndex(name);
    return sex;
  }

  function getInfo(name, href, force) {
    const hit = cacheObj[name];
    if (!force && hit && (hit.thumb || hit.noRecordings) && Date.now() - (hit.ts || 0) < CACHE_TTL) {
      const sexKnown = hit.sex && hit.sex !== 'unknown';
      const sexCheckedRecently = hit.sexTs && Date.now() - hit.sexTs < 24 * 3600 * 1000;
      if (sexKnown || sexCheckedRecently) return Promise.resolve(hit);
      // Thumbs are cached but sex is unknown (3.2.6 bug: shown 243/hidden 1):
      // resolve sex only, keep thumbs, update cache + notify filter.
      return resolveSex(name, '').then((sex) => {
        cacheObj[name] = Object.assign({}, cacheObj[name], { sex, sexTs: Date.now() });
        writeCache(cacheObj);
        document.dispatchEvent(new CustomEvent('performer-info', {
          detail: { name, sex, thumb: cacheObj[name].thumb || '', thumbs: cacheObj[name].thumbs || [], noRecordings: !!cacheObj[name].noRecordings },
        }));
        return cacheObj[name];
      }).catch(() => hit);
    }
    // Own promise map: the filter script shares __performerInfoPromises but
    // resolves a sex STRING; reusing it made info.thumbs undefined -> the
    // AJAX-Next "no thumb" storm (filter won the race after pagination).
    window.__thumbsInfoPromises = window.__thumbsInfoPromises || {};
    if (force) delete window.__thumbsInfoPromises[name];
    if (!window.__thumbsInfoPromises[name]) {
      window.__thumbsInfoPromises[name] = (async () => {
        const base = performerBase(href, name);
        const main = await fetchDoc(href);
        const sex = await resolveSex(name, main.html); // profile HTML/JSON, then type-index exact lookup
        let pages = [analyzePage(main.doc, main.html, name)];
        // Empty/black card fix: main profile may show only avatar/highlights
        // while recordings live under /likes and /views. Fetch those when
        // main has no recording thumbs, or to confirm "no recordings".
        if (!pages[0].hasRecordings || pages[0].thumbs.length < 3) {
          for (const suffix of ['/likes', '/views']) {
            try {
              const extra = await fetchDoc(base + suffix);
              pages.push(analyzePage(extra.doc, extra.html, name));
            } catch (e) {}
            if (pages.some((x) => x.hasRecordings && x.thumbs.length)) break;
          }
        }
        // Black-card fix: display name may differ from profile slug
        // (nahiara evans -> nahiara_evans_). Try slug variants' likes/views.
        if (!pages.some((x) => x.hasRecordings && x.thumbs.length)) {
          for (const v of nameVariants(name, href)) {
            const vbase = location.origin + '/performer/' + encodeURIComponent(v);
            if (vbase === base) continue;
            for (const suffix of ['/likes', '/views', '']) {
              try {
                const extra = await fetchDoc(vbase + suffix);
                const an = analyzePage(extra.doc, extra.html, v);
                pages.push(an);
                if (an.hasRecordings && an.thumbs.length) break;
              } catch (e) {}
            }
            if (pages.some((x) => x.hasRecordings && x.thumbs.length)) break;
          }
        }
        const hasRecordings = pages.some((x) => x.hasRecordings);
        // Most-viewed (/views, last fetched) first, then likes, then main.
        let thumbs = hasRecordings
          ? [...new Set(pages.slice().reverse().flatMap((x) => x.thumbs))].slice(0, 16)
          : [];
        const noRecordings = !hasRecordings;
        if (noRecordings) thumbs = []; // avatar/live image must not imply videos exist
        const prevSex = (cacheObj[name] && cacheObj[name].sex) || 'unknown';
        cacheObj[name] = {
          sex: sex !== 'unknown' ? sex : prevSex, sexTs: Date.now(),
          thumb: thumbs[0] || '', thumbs, hasRecordings, noRecordings,
          // Confirmed no-recordings is cached (flag only); empty thumbs are not:
          // ts backdated so next visit retries extraction.
          ts: (thumbs.length || noRecordings) ? Date.now() : Date.now() - CACHE_TTL,
        };
        writeCache(cacheObj);
        document.dispatchEvent(new CustomEvent('performer-info', {
          detail: { name, sex: cacheObj[name].sex, thumb: thumbs[0] || '', thumbs, noRecordings },
        }));
        return cacheObj[name];
      })().catch((err) => {
        delete window.__thumbsInfoPromises[name];
        throw err;
      });
    }
    return window.__thumbsInfoPromises[name];
  }

  function injectStyle() {
    if (document.getElementById('tn-style')) return;
    const style = document.createElement('style');
    style.id = 'tn-style';
    style.textContent = `
      .rt-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));
        gap:14px;width:100%;margin:10px 0 20px}
      @media (max-width:1100px){.rt-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
      @media (max-width:700px){.rt-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
      .rt-card{display:block;background:#000;border:1px solid #333;border-radius:10px;
        overflow:hidden;text-decoration:none;min-width:0}
      .rt-card .rt-thumb{position:relative;aspect-ratio:16/9;background:#111;display:flex;
        align-items:center;justify-content:center;color:#777;font:14px system-ui;
        overflow:hidden}
      /* Source thumbs are contact sheets (tiled frames in one image):
         scale 4x and crop to the first frame so one image fills the card. */
      .rt-card img{position:absolute;inset:0;width:400%;height:400%;max-width:none;
        object-fit:cover;object-position:0 0;display:block}
      .rt-card img.rt-single{width:100%;height:100%}
      .rt-name-bar,.rt-card .rt-name{display:block;color:#ff8c00;text-align:center;
        padding:14px 8px;font:17px system-ui,sans-serif;background:#000;
        white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
      #rt-thumbs-counter,#rt-thumbs-toggle{display:none!important}
    `;
    document.head.appendChild(style);
  }

  function isBigImg(img) {
    const r = img.getBoundingClientRect();
    return r.width >= 120 && r.height >= 60;
  }
  function bigImgCount(el) {
    let n = 0;
    for (const img of el.querySelectorAll('img')) {
      if (isBigImg(img)) n++;
      if (n > 1) break;
    }
    return n;
  }
  function cardFor(img) {
    let card = img;
    let el = img.parentElement;
    for (let depth = 0; el && el !== document.body && depth < 8; depth++) {
      if (bigImgCount(el) !== 1) break;
      if ((el.innerText || '').length > 500) break;
      card = el;
      el = el.parentElement;
    }
    return card === img ? null : card;
  }

  // Mode 1: page already has a thumbnail grid -> add missing name bars.
  function gridMode() {
    const cards = new Map();
    for (const img of document.images) {
      if (!isBigImg(img)) continue;
      const card = cardFor(img);
      if (card && !cards.has(card)) cards.set(card, img);
    }
    if (cards.size < 12) return false;
    injectStyle();
    let added = 0;
    for (const [card, img] of cards) {
      if (card.dataset.tnDone || card.querySelector('.rt-name-bar,.rt-name')) continue;
      const link = card.closest('a') || card.querySelector('a[href]');
      const name =
        displayName(img.alt) ||
        displayName(img.title) ||
        (link ? nameFromHref(link.href) : '') ||
        nameFromHref(img.src);
      if (!name) continue;
      const visible = (card.innerText || '').toLowerCase().replace(/[_-]+/g, ' ');
      card.dataset.tnDone = '1';
      if (visible.includes(name.toLowerCase())) continue; // name already shown
      const bar = document.createElement('span');
      bar.className = 'rt-name-bar';
      bar.textContent = name;
      card.appendChild(bar);
      added++;
    }
    return true;
  }

  // Mode 2: repeated profile-link list (no thumbnails) -> build the grid.
  function profileLinkGroup() {
    const groups = new Map();
    const trendHead=[...document.querySelectorAll('h1,h2,h3,h4,div,span,p')].find(e=>(e.textContent||'').trim().toLowerCase()==='trending performers');
    const allLinks=[...document.querySelectorAll('a[href]')];
    const hasBlock=allLinks.some(a=>/block=performers/.test(a.href));
    for (const a of allLinks) {
      if(hasBlock && !/block=performers/.test(a.href)) continue;
      if(a.closest('.rt-trending-hidden,.rt-grid')) continue;
      if(trendHead && (trendHead.compareDocumentPosition(a)&Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      if(/want|add performer/i.test(a.textContent||'')) continue;
      let url;
      try { url = new URL(a.href, location.origin); } catch (e) { continue; }
      if (url.origin !== location.origin) continue;
      const seg = url.pathname.split('/').filter(Boolean);
      if (seg.length < 2 || seg.length > 3) continue;
      if (/^\d+$/.test(seg[seg.length-1])) continue;
      const text = (a.innerText || '').trim();
      if (!text || text.length > 40) continue;
      if (a.querySelector('img')) continue;
      const key = seg.slice(0, -1).join('/').toLowerCase();
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ a, name: decodeURIComponent(seg[seg.length-1]), href: url.href });
    }
    let best = null;
    for (const list of groups.values()) {
      const seen = new Set();
      const dedup = list.filter((x) => !seen.has(x.name) && seen.add(x.name));
      if (!best || dedup.length > best.length) best = dedup;
    }
    return best && best.length >= 8 ? best : null;
  }

  function listContainer(links) {
    let el = links[0].a;
    const target = Math.ceil(links.length * 0.9);
    const hrefs = new Set(links.map((l) => l.href));
    while (el && el !== document.body) {
      el = el.parentElement;
      if (!el) break;
      let count = 0;
      for (const a of el.querySelectorAll('a[href]')) if (hrefs.has(a.href)) count++;
      if (count >= target) return el;
    }
    return null;
  }

  let listBuilt = false;
  let builtGrid = null;
  let builtUrl = '';
  function listMode() {
    if (listBuilt && builtGrid && builtGrid.isConnected && builtUrl === location.href) return true;
    if (listBuilt) { listBuilt = false; builtGrid = null; } // pagination replaced DOM/URL
    const links = profileLinkGroup();
    if (!links) return false;
    const container = listContainer(links);
    if (!container || !container.parentElement) return false;
    listBuilt = true;
    injectStyle();

    document.getElementById('rt-thumbs-counter')?.remove();
    document.getElementById('rt-thumbs-toggle')?.remove();

    const grid = document.createElement('div');
    grid.className = 'rt-grid';
    const cards = new Map();
    for (const { name, href } of links) {
      const card = document.createElement('a');
      card.className = 'rt-card';
      card.href = href;
      card.dataset.name = name;
      card.dataset.sex = 'pending'; card.dataset.thumb='loading'; card.classList.add('fc-checking');
      card.innerHTML = '<div class="rt-thumb">loading…</div><span class="rt-name"></span>';
      card.querySelector('.rt-name').textContent = displayName(name);
      card.title = name;
      grid.appendChild(card);
      cards.set(name, card);
    }
    container.parentElement.insertBefore(grid, container);
    builtGrid = grid; builtUrl = location.href;
    if(window.__rtReveal)window.__rtReveal();
    // Hide the plain list ONLY if container is purely the list. If it also
    // holds header/search/pagination/grid, hiding it blacks the page:
    // hide the plain links individually instead.
    const containerSafe = container!==document.body &&
      !container.contains(grid) &&
      !container.querySelector('input,header,nav,form,.rt-grid') &&
      ![...container.querySelectorAll('a,button')].some(a=>/^(«?\s*prev|next\s*»?|\d{1,4})$/i.test((a.textContent||'').trim()));
    if(containerSafe) container.style.display='none';
    else for(const {a} of links){ if(a.isConnected&&!a.classList.contains('rt-card')) a.style.setProperty('display','none','important'); }

    let ok = 0;
    let fail = 0;
    const total = links.length;
    const update = () => {}; // thumbs counter bars hidden per user; top filter counter remains
    update();

    const gen = generation;
    // Rounds: failed cards are requeued (force refetch) up to 2 more times
    // with backoff and shrinking concurrency; "no thumb" only at the end.
    async function processRound(items, round) {
      const retry = [];
      const queue = [...items];
      const conc = round === 0 ? CONCURRENCY : round === 1 ? 2 : 1;
      async function worker() {
        while (queue.length) {
          if (gen !== generation) return; // AJAX moved on; abandon stale page
          const { name, href } = queue.shift();
          const card = cards.get(name);
          const box = card.querySelector('.rt-thumb');
          try {
            const info = await getInfo(name, href, round > 0);
            if (gen !== generation) return;
            card.dataset.sex = info.sex || 'unknown';
            if (info.noRecordings) { box.textContent = 'no recordings'; card.dataset.thumb='done'; card.classList.remove('fc-checking'); ok++; update(); continue; }
            const candidates = (info.thumbs && info.thumbs.length ? info.thumbs : [info.thumb]).filter(Boolean);
            let loaded = false;
            for (const src of candidates) {
              loaded = await new Promise((resolve) => {
                const img = document.createElement('img');
                img.alt = displayName(name);
                img.referrerPolicy = 'strict-origin-when-cross-origin';
                const to = setTimeout(() => resolve(false), 10000);
                img.onload = () => {
                  clearTimeout(to);
                  // Reject near-black placeholder/contact-sheet frames.
                  let black = false;
                  try {
                    const c = document.createElement('canvas'); c.width = 32; c.height = 18;
                    const ctx = c.getContext('2d'); ctx.drawImage(img, 0, 0, 32, 18);
                    const d = ctx.getImageData(0, 0, 32, 18).data;
                    let sum = 0; for (let i = 0; i < d.length; i += 16) sum += d[i] + d[i+1] + d[i+2];
                    black = sum / (d.length / 16) < 24;
                    let white=0,total=0; for(let i=0;i<d.length;i+=16){total++; if(d[i]>240&&d[i+1]>240&&d[i+2]>240)white++;}
                    if(total&&white/total>0.82) black=true; // Chaturbate logo on white = placeholder
                  } catch (e) {}
                  if (!black && img.naturalWidth >= 120 && img.naturalHeight >= 60) {
                    if (img.naturalWidth < 640) img.classList.add('rt-single');
                    box.textContent = ''; box.appendChild(img); resolve(true);
                  } else resolve(false);
                };
                img.onerror = () => { clearTimeout(to); resolve(false); };
                img.src = src;
              });
              if (loaded) break;
            }
            if (!loaded) throw new Error('all thumb candidates failed');
            card.dataset.thumb='done'; card.classList.remove('fc-checking'); ok++;
          } catch (e) {
            if (gen !== generation) return;
            if (cacheObj[name] && !cacheObj[name].noRecordings) { cacheObj[name].thumb=''; cacheObj[name].thumbs=[]; cacheObj[name].ts=Date.now()-CACHE_TTL; } writeCache(cacheObj);
            if (window.__thumbsInfoPromises) delete window.__thumbsInfoPromises[name];
            if (round < 2) { box.textContent = 'retry…'; retry.push({ name, href }); }
            else { box.textContent = 'no thumb'; card.dataset.thumb='done'; card.classList.remove('fc-checking'); fail++; }
          }
          update();
        }
      }
      await Promise.all(Array.from({ length: conc }, worker));
      return retry;
    }
    (async () => {
      let items = links;
      for (let round = 0; round < 3 && items.length; round++) {
        if (round) await sleep(round === 1 ? 2000 : 5000);
        if (gen !== generation) return;
        items = await processRound(items, round);
      }
      update();
    })();
    // Finalize any card stuck checking (hung fetch/image): after 20s mark done.
    setTimeout(()=>{ if(gen!==generation)return; for(const card of cards.values()){
      if(card.dataset.thumb==='loading'){ card.dataset.thumb='done'; card.classList.remove('fc-checking');
        if(card.dataset.sex==='pending')card.dataset.sex='unknown';
        const b=card.querySelector('.rt-thumb'); if(b&&/loading|retry/.test(b.textContent))b.textContent='no thumb'; } }
      if(window.__rtScheduleCounter)window.__rtScheduleCounter(); },20000);
    return true;
  }

  function run() {
    if (!document.body) return;
    try{
      const grid = document.querySelector('.rt-grid');
      if (grid && grid.isConnected && builtUrl === location.href) return;
      if (gridMode()) { if(window.__rtReveal)window.__rtReveal(); return; }
      if(!listMode()&&window.__rtReveal)window.__rtReveal();
    }catch(e){ if(window.__rtReveal)window.__rtReveal(); }
  }
  let lastUrl = location.href;
  // Browser Back/Forward must also land at top, not restored scroll pos.
  try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch (e) {}
  function isEditableFocus() {
    const el = document.activeElement;
    return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  }
  function scrollTopSoon(force) {
    const go = () => { if (force || !isEditableFocus()) window.scrollTo(0, 0); };
    go();
    requestAnimationFrame(go);
    setTimeout(go, 300);
    setTimeout(go, 1200);
  }
  function handleUrlChange(){ if(likedRedirect())return; lastUrl=location.href; generation++; window.__thumbsInfoPromises={}; listBuilt=false; builtGrid=null; builtUrl=''; document.querySelectorAll('.rt-grid').forEach(g=>g.remove()); document.body&&document.body.classList.remove('rt-ready'); setTimeout(()=>window.__rtReveal&&window.__rtReveal(),1000); if(window.__rtResetFilter)window.__rtResetFilter(); if(!isEditableFocus())scrollTopSoon(); [0,300,900,1800].forEach(ms=>setTimeout(run,ms)); }
  setInterval(() => { if (location.href !== lastUrl) handleUrlChange(); }, 250);
  window.addEventListener('popstate', handleUrlChange);
  window.addEventListener('pageshow', (e) => {
    let navType = '';
    try { navType = (performance.getEntriesByType('navigation')[0] || {}).type || ''; } catch (err) {}
    if ((e.persisted || navType === 'back_forward') && !isEditableFocus()) scrollTopSoon();
  });
  // Pagination (Prev/Next/page numbers): force a clean full navigation.
  // The site AJAX pager left the user at page bottom and Prev did not
  // return; full load + scroll-top flag fixes both and rebuilds the grid.
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || a.classList.contains('rt-card')) return;
    const label = (a.textContent || '').trim();
    const isPrev = /^(«|‹|<)?\s*(prev|previous)$/i.test(label) || label === '«' || label === '‹';
    const isNext = /^(next)\s*(»|›|>)?$/i.test(label) || label === '»' || label === '›';
    let url = null;
    try { url = new URL(a.href, location.origin); } catch (err) {}
    const isPageNum = /^\d+$/.test(label) && url && /\/page\/\d+\//.test(url.pathname);
    if (!isPrev && !isNext && !isPageNum) return;
    if (!url || url.origin !== location.origin || !/\/page\/\d+\//.test(url.pathname)) {
      // Prev/Next with missing/# href: compute from current /page/N/
      const m = location.pathname.match(/^(.*\/page\/)(\d+)(\/.*)$/);
      if (!m) return;
      const n = parseInt(m[2], 10) + (isNext ? 1 : -1);
      if (n < 1) return;
      url = new URL(location.origin + m[1] + n + m[3] + location.search);
    }
    if (url.href === location.href) return;
    e.preventDefault(); e.stopPropagation();
    try { sessionStorage.setItem('rt-scroll-top', '1'); } catch (err) {}
    location.assign(url.href);
  }, true);
  try {
    if (sessionStorage.getItem('rt-scroll-top') === '1') {
      sessionStorage.removeItem('rt-scroll-top');
      window.scrollTo(0, 0);
      setTimeout(() => window.scrollTo(0, 0), 300);
      setTimeout(() => window.scrollTo(0, 0), 1200);
    }
  } catch (e) {}

  let timer = null;
  new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(run, 30);
  }).observe(document.documentElement, { childList: true, subtree: true });


  // ===== Female + Couple filter (merged, shared fetch/cache) =====
  const FILTER_CONCURRENCY = 16;
  const KEEP = new Set(['female', 'couple']);
  const PROFILE_SEG = /^(performers?|models?|profiles?|users?|channels?|girls?|camgirls?|members?)$/i;

  // === PURE START ===

  function classifyText(explicitValue, haystack) {
    const codeMap = { f: 'female', c: 'couple', m: 'male', t: 'trans' };
    const wordMap = {
      female: 'female', woman: 'female', women: 'female', girl: 'female', girls: 'female',
      couple: 'couple', couples: 'couple', duo: 'couple',
      male: 'male', man: 'male', men: 'male', gay: 'male', boy: 'male', boys: 'male',
      trans: 'trans', transgender: 'trans', shemale: 'trans', ladyboy: 'trans',
    };
    const explicit = String(explicitValue || '').toLowerCase().trim();
    if (codeMap[explicit]) return codeMap[explicit];
    if (wordMap[explicit]) return wordMap[explicit];
    const text = ' ' + String(haystack || '').toLowerCase().replace(/[_\-/.:|]+/g, ' ') + ' ';
    const code = text.match(/\b(?:gender|category|cat|type|sex) ([fcmt])\b/);
    if (code) return codeMap[code[1]];
    if (/\b(couples?|duo)\b/.test(text) || /\b(venus mars|mars venus)\b/.test(text)) return 'couple';
    if (/\b(trans|transgender|transsexual|shemale|ladyboy)\b/.test(text)) return 'trans';
    if (/\b(females?|woman|women|girls?|venus)\b/.test(text) || text.includes('♀')) return 'female';
    if (/\b(males?|man|men|gay|boys?|mars)\b/.test(text) || text.includes('♂')) return 'male';
    return 'unknown';
  }
  function nameVariants(name, href) {
    const out=[]; const seen=new Set();
    const add=(v)=>{ v=String(v||'').trim(); const k=v.toLowerCase(); if(v&&!seen.has(k)){seen.add(k);out.push(v);} };
    let slug='';
    try { const m=new URL(href||'','https://example.invalid').pathname.match(/\/performer\/([^/]+)/); if(m) slug=decodeURIComponent(m[1]); } catch(e){}
    for (const base of [slug, name]) {
      if(!base) continue;
      add(base); add(base.replace(/\s+/g,'_')); add(base.replace(/_/g,' '));
      add(base.replace(/\s+/g,'_')+'_'); add(base.replace(/_+$/,''));
      add(base.replace(/\s+/g,'_').replace(/_+$/,'')+'_');
    }
    return out;
  }
  // === PURE END ===

  let enabled = true;
  try { enabled = localStorage.getItem('fc-filter-enabled') !== '0'; } catch (e) {}

  // Persistent cache across pages: loaded once, kept in memory, written debounced.
  // Merged: sex comes from the SAME profile fetch as the thumbnail
  // (getInfo), so each profile is fetched once, not twice.
  function getSex(name, href) {
    return getInfo(name, href, false).then((info) => info.sex || 'unknown');
  }

  function profileInfo(href) {
    let url;
    try { url = new URL(href, location.origin); } catch (e) { return null; }
    if (url.origin !== location.origin) return null;
    const seg = url.pathname.split('/').filter(Boolean);
    if (seg.length !== 2 || !PROFILE_SEG.test(seg[0])) return null;
    return { name: decodeURIComponent(seg[1]), href: url.href };
  }

  function domSex(el) {
    let explicit = '';
    const parts = [];
    for (const node of [el, ...el.querySelectorAll('*')]) {
      if (!node.attributes) continue;
      for (const attr of node.attributes) {
        const name = attr.name.toLowerCase();
        if (!explicit && /^(data-gender|data-sex|data-category|data-type|gender|sex|category)$/.test(name)) {
          explicit = attr.value;
        }
        if (name.startsWith('data-') || ['class', 'id', 'title', 'aria-label', 'alt', 'href'].includes(name)) {
          parts.push(attr.value);
        }
      }
    }
    parts.push((el.innerText || '').slice(0, 300));
    return classifyText(explicit, parts.join(' '));
  }

  function items() {
    const rtCards = [...document.querySelectorAll('.rt-card[data-name]')];
    if (rtCards.length >= 10) {
      return rtCards.map((el) => ({
        el,
        name: el.dataset.name,
        sex: el.dataset.sex && el.dataset.sex !== 'pending' ? el.dataset.sex : null,
        profile: profileInfo(el.href) || { name: el.dataset.name, href: el.href },
      }));
    }
    const cards = new Map();
    for (const img of document.images) {
      if (!isBigImg(img)) continue;
      const card = cardFor(img);
      if (card && !cards.has(card)) cards.set(card, img);
    }
    if (cards.size >= 12) {
      return [...cards.keys()].map((el) => {
        const link = el.closest('a') || el.querySelector('a[href]');
        const profile = link ? profileInfo(link.href) : null;
        return {
          el,
          name: profile ? profile.name : (link ? link.href : ''),
          sex: domSex(el),
          profile,
        };
      });
    }
    // Repeated profile-link list.
    const groups = new Map();
    for (const a of document.querySelectorAll('a[href]')) {
      const profile = profileInfo(a.href);
      if (!profile) continue;
      const text = (a.innerText || '').trim();
      if (!text || text.length > 40 || a.querySelector('img')) continue;
      const key = new URL(a.href).pathname.split('/').filter(Boolean)[0].toLowerCase();
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ a, profile });
    }
    let best = null;
    for (const list of groups.values()) {
      const seen = new Set();
      const dedup = list.filter((x) => !seen.has(x.profile.name) && seen.add(x.profile.name));
      if (!best || dedup.length > best.length) best = dedup;
    }
    if (!best || best.length < 20) return [];
    return best.map(({ a, profile }) => {
      let el = a;
      let parent = a.parentElement;
      for (let depth = 0; parent && parent !== document.body && depth < 5; depth++) {
        const links = [...parent.querySelectorAll('a[href]')].filter((x) => profileInfo(x.href));
        if (links.length !== 1) break;
        if ((parent.innerText || '').length > 80) break;
        el = parent;
        parent = parent.parentElement;
      }
      return { el, name: profile.name, sex: null, profile };
    });
  }


  const sexByName = new Map();
  const queued = new Set();
  const queue = [];
  let active = 0;
  let button = null;

  function ensureButton() {
    if (button && button.isConnected) return button;
    button = document.createElement('button');
    button.type = 'button';
    button.style.cssText = [
      'position:fixed', 'right:12px', 'left:auto', 'top:12px', 'z-index:2147483647', 'max-width:calc(100vw - 24px)', 'box-sizing:border-box', 'white-space:normal', 'text-align:right', 'overflow-wrap:anywhere',
      'background:#111', 'color:#ff8c00', 'border:1px solid #ff8c00',
      'border-radius:8px', 'padding:8px 12px', 'font:600 13px system-ui,sans-serif',
      'cursor:pointer', 'box-shadow:0 2px 10px rgba(0,0,0,.5)',
    ].join(';');
    button.addEventListener('click', () => {
      enabled = !enabled;
      try { localStorage.setItem('fc-filter-enabled', enabled ? '1' : '0'); } catch (e) {}
      apply();
    });
    document.body.appendChild(button);
    return button;
  }

  // Checking badge + dim style for unchecked cards (shown, not hidden).
  const style = document.createElement('style');
  // 3.2.16: no checking badge/dimming, and no checking segment in counter.
  style.textContent = '.fc-checking{opacity:1!important}';
  document.documentElement.appendChild(style);

  let currentList = [];
  let counterTimer = null;

  function mark(item) {
    const sex = sexByName.get(item.name) || null;
    if (!enabled || !sex || sex === 'unknown') {
      // Non-strict (3.2.5): unchecked/unknown show dimmed with badge;
      // only confirmed male/trans are hidden.
      item.el.style.display = item.el.classList.contains('rt-card') ? 'block' : '';
      item.el.classList.toggle('fc-checking', enabled && (!sex || sex==='unknown' || item.el.dataset.thumb==='loading') && !!item.profile);
    } else {
      item.el.classList.toggle('fc-checking', item.el.dataset.thumb==='loading');
      item.el.style.display = KEEP.has(sex)
        ? (item.el.classList.contains('rt-card') ? 'block' : '') : 'none';
    }
  }

  function updateCounter() {
    if (!currentList.length) return;
    let shown = 0, hidden = 0;
    const seen=new Set();
    for (const item of currentList) {
      if(seen.has(item.name)) continue; seen.add(item.name);
      const sex = sexByName.get(item.name) || null;
      if (enabled && sex && sex !== 'unknown' && !KEEP.has(sex)) hidden++; else shown++; // non-strict: checking/unknown count as shown
    }
    ensureButton().textContent =
      'Female+Couple: ' + (enabled ? 'ON' : 'OFF') +
      ' • shown ' + shown + ' • hidden ' + hidden;
  }
  function scheduleCounter() {
    if (counterTimer) return;
    counterTimer = setTimeout(() => { counterTimer = null; updateCounter(); }, 100);
  }

  function queueSex(item) {
    if (!item.profile || queued.has(item.name) || sexByName.has(item.name)) return;
    queued.add(item.name);
    queue.push(item);
    pump();
  }
  function pump() {
    while (active < FILTER_CONCURRENCY && queue.length) {
      const item = queue.shift();
      active++;
      getSex(item.name, item.profile.href)
        .then((sex) => sexByName.set(item.name, sex || 'unknown'))
        .catch(() => sexByName.set(item.name, 'unknown'))
        .finally(() => {
          active--;
          for (const it of currentList) if (it.name === item.name) mark(it);
          scheduleCounter();
          pump();
        });
    }
  }

  function hideTrending() {
    if (!document.getElementById('rt-hide-trending-style')) {
      const st = document.createElement('style');
      st.id = 'rt-hide-trending-style';
      st.textContent = '.rt-trending-hidden{display:none!important;visibility:hidden!important}';
      (document.head || document.documentElement).appendChild(st);
    }
    const norm = (e) => (e.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
    for(const a of document.querySelectorAll('a')){ if(/want to add.*favorite performer/i.test(a.textContent||'')){ a.style.setProperty('display','none','important'); const par=a.parentElement; if(par&&par!==document.body&&(par.innerText||'').length<160&&!par.querySelector('.rt-grid')) par.style.setProperty('display','none','important'); } }
    const hide = (el) => {
      if (!el || el === document.body || el === document.documentElement) return;
      if (el.querySelector && el.querySelector('.rt-grid,input,header,nav,form')) return;
      if (el.querySelectorAll && el.querySelectorAll('a[href]').length>14) return;
      if (el.getBoundingClientRect && el.getBoundingClientRect().height>720) return;
      el.classList.add('rt-trending-hidden');
      el.style.setProperty('display', 'none', 'important');
    };
    // Safety: unhide anything previously hidden that is page-level.
    for (const el of document.querySelectorAll('.rt-trending-hidden')) {
      if (el === document.body || el === document.documentElement ||
          el.querySelector('.rt-grid')) {
        el.classList.remove('rt-trending-hidden');
        el.style.removeProperty('display');
      }
    }
    const headings = [...document.querySelectorAll('h1,h2,h3,h4,div,span,p')]
      .filter((e) => norm(e) === 'trending performers' && e.children.length <= 2)
      .sort((a, b) => a.querySelectorAll('*').length - b.querySelectorAll('*').length);
    for (const h of headings.slice(0, 2)) {
      // 1) Cards after the heading, before pagination, in DOM order.
      const cards = [];
      const all = [...document.querySelectorAll('a[href]')];
      let after = false;
      for (const a of all) {
        if (!after) {
          if (h.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING) after = true;
          else continue;
        }
        const t = (a.textContent || '').trim();
        if (/^(«?\s*prev|next\s*»?)$/i.test(t)) break; // pagination reached
        if (a.closest('.rt-grid')) continue;
        const hasImg = !!a.querySelector('img') ||
          /url\(/.test(a.getAttribute('style') || '') ||
          [...a.querySelectorAll('*')].some((n) => /url\(/.test(n.getAttribute && n.getAttribute('style') || ''));
        const looksVideo = /\bHD\s*\d+:\d+/i.test(a.textContent || '') ||
          /\/video|\/recording|\/watch|\/clip/i.test(a.getAttribute('href') || '');
        if (!hasImg && !looksVideo) continue;
        // Card ancestor: climb while it holds only this link/image area.
        let card = a;
        let el = a.parentElement;
        for (let d = 0; el && d < 5; d++, el = el.parentElement) {
          if (el === document.body || el.querySelector('.rt-grid')) break;
          const links = el.querySelectorAll('a[href]').length;
          const r = el.getBoundingClientRect();
          if (links > 2 || r.height > 450) break;
          card = el;
        }
        if (!cards.includes(card)) cards.push(card);
        if (cards.length >= 12) break;
      }
      cards.forEach(hide);
      hide(h);
      // 2) Bordered wrapper: climb from heading/cards; hide a branch only if
      // it contains no rt-grid and no pagination. If an ancestor contains
      // the grid in another branch, hide only the child branch on our path.
      const seeds = [h, ...cards];
      for (const seed of seeds) {
        let branch = seed;
        let anc = seed.parentElement;
        for (let d = 0; anc && d < 8; d++, anc = anc.parentElement) {
          if (anc === document.body || anc === document.documentElement) break;
          const hasGrid = !!anc.querySelector('.rt-grid');
          const hasPag = [...anc.querySelectorAll('a,button')].some((a) =>
            /^(«?\s*prev|next\s*»?)$/i.test((a.textContent || '').trim()));
          if (hasGrid || hasPag) {
            // Hide only our branch if it is not the grid/pagination branch.
            if (!branch.querySelector('.rt-grid') &&
                ![...branch.querySelectorAll('a,button')].some((a) =>
                  /^(«?\s*prev|next\s*»?)$/i.test((a.textContent || '').trim()))) {
              const r = branch.getBoundingClientRect();
              if (r.height <= 700) hide(branch);
            }
            break;
          }
          branch = anc;
          const r = anc.getBoundingClientRect();
          if (r.height > 700) break;
          hide(anc); // safe wrapper: no grid, no pagination
        }
      }
    }
  }
  // Dedicated reapply: site AJAX can re-insert the section after apply().
  let trendingTimer = null;
  new MutationObserver(() => {
    clearTimeout(trendingTimer);
    trendingTimer = setTimeout(hideTrending, 150);
  }).observe(document.documentElement, { childList: true, subtree: true });
  setInterval(hideTrending, 1000);

  window.__rtResetFilter=()=>{ currentList=[]; queue.length=0; queued.clear(); if(button)button.textContent='Female+Couple: ON'; };
  function apply() {
    if (!document.body) return;
    hideTrending();
    const list = items();
    if (list.length < 10) return;
    currentList = list;
    for (const item of list) {
      // Seed instantly from DOM data or persistent cache: no fetch, no wait.
      let sex = sexByName.get(item.name) || null;
      if (!sex && item.sex && item.sex !== 'unknown') sex = item.sex;
      if (!sex) {
        const hit = cacheObj[item.name];
        if (hit && hit.sex && hit.sex !== 'unknown' && Date.now() - (hit.ts || 0) < CACHE_TTL) sex = hit.sex;
      }
      if (sex) sexByName.set(item.name, sex);
      mark(item);               // non-strict: unchecked cards appear dimmed
      if (!sex) queueSex(item); // fetched 16 at a time in background
    }
    updateCounter();
  }

  document.addEventListener('performer-info', (e) => {
    if (e.detail && e.detail.name && e.detail.sex) {
      sexByName.set(e.detail.name, e.detail.sex);
      for (const it of currentList) if (it.name === e.detail.name) mark(it);
      scheduleCounter();
    }
  });
  document.addEventListener('rt-performer-info', (e) => {
    if (e.detail && e.detail.name && e.detail.sex) {
      sexByName.set(e.detail.name, e.detail.sex);
      for (const it of currentList) if (it.name === e.detail.name) mark(it);
      scheduleCounter();
    }
  });

  let fcTimer = null;
  new MutationObserver(() => {
    clearTimeout(fcTimer);
    fcTimer = setTimeout(apply, 200);
  }).observe(document.documentElement, { childList: true, subtree: true });

  apply();
  setInterval(apply, 5000);

  // Video actions: RecuDown + Last Recent + Camera, top-right over video AND bottom-right.
  (function(){
    if(window.top!==window.self||window.__recuActionsMerged)return;window.__recuActionsMerged=true;
    const isVideo=()=>/\/video\/[^/]+/.test(location.pathname)||new URLSearchParams(location.search).has('video');
    const performer=()=>{const a=location.pathname.replace(/^\/+|\/+$/g,'').split('/');if(a[0]==='performer'&&a[1])return decodeURIComponent(a[1]);if(a[1]==='video'&&a[0])return decodeURIComponent(a[0]);return'';};
    const fmt=sec=>{if(!Number.isFinite(sec)||sec<=0)return'';sec=Math.floor(sec);return[Math.floor(sec/3600),Math.floor(sec%3600/60),sec%60].map(v=>String(v).padStart(2,'0')).join(':');};
    const duration=()=>{const v=document.querySelector('video');if(v&&Number.isFinite(v.duration)&&v.duration>0)return fmt(v.duration);for(const el of document.querySelectorAll('span,div,li,p,time')){if(el.children.length>2)continue;const t=(el.textContent||'').trim();const m=t.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/);if(m){const n=String(m[1]||0).padStart(2,'0')+':'+m[2].padStart(2,'0')+':'+m[3];if(n!=='00:00:00')return n;}}return'';};
    const toast=msg=>{let t=document.getElementById('recu-actions-toast');if(!t){t=document.createElement('div');t.id='recu-actions-toast';t.style.cssText='position:fixed;right:24px;bottom:150px;z-index:2147483647;padding:8px 14px;border-radius:8px;background:#111;color:#22c55e;border:1px solid #22c55e;font:600 13px system-ui;opacity:0;transition:opacity .16s;pointer-events:none';document.body.appendChild(t);}t.textContent=msg;t.style.opacity='1';clearTimeout(t._h);t._h=setTimeout(()=>t.style.opacity='0',2500);};
    const send=()=>{const d=duration();const a=document.createElement('a');a.href='recudown://add?url='+encodeURIComponent(location.href)+(d?'&total='+encodeURIComponent(d):'');a.style.display='none';document.body.appendChild(a);a.click();a.remove();toast(d?'Sent ('+d+') to RecuDownloader!':'Sent to RecuDownloader!');};
    const pageUrl=(name,n)=>location.origin+'/performer/'+encodeURIComponent(name)+'/latest'+(n>1?'/page/'+n:'');
    const pageOf=u=>{const m=String(u).match(/\/latest\/page\/(\d+)/i);return m?+m[1]:1;};
    const highest=(doc,name)=>{let best=1;const pre='/performer/'+name.toLowerCase()+'/latest/page/';doc.querySelectorAll('a[href]').forEach(a=>{try{const u=new URL(a.getAttribute('href'),location.href);if(u.pathname.toLowerCase().startsWith(pre))best=Math.max(best,pageOf(u.href));}catch(e){}});return best;};
    const hasRecs=(doc,name)=>{const n=name.toLowerCase();return [...doc.querySelectorAll('a[href]')].some(a=>{const h=(a.getAttribute('href')||'').toLowerCase();return h.includes('/'+n+'/video/')||h.includes('/performer/'+n+'/video/');});};
    const fetchDoc=async url=>{const r=await fetch(url,{credentials:'include'});if(!r.ok)throw new Error('HTTP '+r.status);const doc=new DOMParser().parseFromString(await r.text(),'text/html');doc.__finalUrl=r.url||url;return doc;};
    async function findLast(name,status){
      const key='recuLastPageV2:'+name.toLowerCase();
      try{const c=sessionStorage.getItem(key);if(c)return +c;}catch(e){}
      status('⏳ 1');let doc=await fetchDoc(pageUrl(name,1));let lo=Math.max(1,highest(doc,name));
      if(lo>1){status('⏳ '+lo);doc=await fetchDoc(pageUrl(name,lo));const h=highest(doc,name);if(h<=lo&&hasRecs(doc,name)){try{sessionStorage.setItem(key,String(lo));}catch(e){}return lo;}lo=Math.max(lo,h);}
      // The site clamps/redirects out-of-range pages back to the real last
      // page, so a probe only counts if the final URL is the probed page.
      // Without this, hasRecs stayed true up to the 10000 cap.
      const probePage=async n=>{const d=await fetchDoc(pageUrl(name,n));const actual=pageOf(d.__finalUrl||'');if(actual<n)return{ok:false,actual};return{ok:hasRecs(d,name),actual:n};};
      let step=1,hi=null;
      while(lo<10000){const probe=Math.min(10000,lo+step);status('⏳ '+probe);let r={ok:false};try{r=await probePage(probe);}catch(e){}if(r.actual&&r.actual<probe){lo=Math.max(lo,r.actual);hi=probe;break;}if(r.ok){lo=probe;step*=2;if(probe>=10000)break;}else{hi=probe;break;}}
      if(hi!==null){while(hi-lo>1){const mid=Math.floor((lo+hi)/2);status('⏳ '+mid);let r={ok:false};try{r=await probePage(mid);}catch(e){}if(r.actual&&r.actual<mid){lo=Math.max(lo,r.actual);hi=mid;}else if(r.ok)lo=mid;else hi=mid;}}
      try{sessionStorage.setItem(key,String(lo));}catch(e){}return lo;
    }
    let lastBusy=false;
    const goLast=async btn=>{if(lastBusy)return;lastBusy=true;const n=performer();const label=btn.textContent;try{const last=await findLast(n,s=>document.querySelectorAll('.recu-last-btn').forEach(b=>b.textContent=s));location.href=pageUrl(n,last);}catch(e){document.querySelectorAll('.recu-last-btn').forEach(b=>b.textContent='⚠ Error');lastBusy=false;setTimeout(()=>document.querySelectorAll('.recu-last-btn').forEach(b=>b.textContent='⏭ Last Recent'),2000);}};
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
        makeBtn('recu-down-btn','⬇ RecuDown','#1f6feb','Send this video to RecuDownloader',()=>send()),
        makeBtn('recu-last-btn','⏭ Last Recent','#dc2626','Go to last page of Recent recordings',b=>goLast(b)),
        makeBtn('recu-cam-btn','📷 Camera','#16a34a','Capture face region (Alt+click = full frame), copy image, open CamGirlFinder',(b,e)=>camera(!!e.altKey))
      );
      document.body.appendChild(box);return box;
    }
    function ensure(){
      if(!document.body)return;
      const show=isVideo()||!!performer();
      let top=document.getElementById('recu-actions-top'),bottom=document.getElementById('recu-actions-bottom');
      if(!show){top&&top.remove();bottom&&bottom.remove();return;}
      bottom=makeStack('recu-actions-bottom');
      bottom.style.right='24px';bottom.style.bottom='24px';bottom.style.top='auto';
      bottom.querySelector('.recu-down-btn').style.display='none'; // bottom RecuDown removed
      bottom.querySelector('.recu-cam-btn').style.display=''; // Camera on performer pages too
      const a=anchorEl();
      if(isVideo()&&a){const r=a.getBoundingClientRect();
        if(r.width>0&&r.bottom>0&&r.top<innerHeight){top=makeStack('recu-actions-top');top.style.top=Math.max(8,r.top+12)+'px';top.style.right=Math.max(8,innerWidth-r.right+12)+'px';top.style.bottom='auto';top.style.display='flex';}
        else if(top)top.style.display='none';
      }else if(top)top.remove();
    }
    let raf=0;const schedule=()=>{if(raf)return;raf=requestAnimationFrame(()=>{raf=0;ensure();});};
    window.addEventListener('scroll',schedule,{passive:true});
    window.addEventListener('resize',schedule);
    let timer=null;new MutationObserver(()=>{clearTimeout(timer);timer=setTimeout(ensure,400);}).observe(document.documentElement,{childList:true,subtree:true});
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ensure);else ensure();
  })();

  // Same-origin collect receiver: CamGirlFinder collect opens this page with
  // #rt-collect=["name",...]; search each name + close variants here, where
  // fetch is same-origin and works, and render account cards progressively.
  (function(){
    if(!IS_RECU||window.top!==window.self)return;
    if(!/^\/performers(\/|$)/.test(location.pathname))return;
    const m=location.hash.match(/rt-collect=([^&]+)/);
    let names=[];try{if(m)names=JSON.parse(decodeURIComponent(m[1]));}catch(e){}
    if(!Array.isArray(names)||!names.length){
      // Hash may have been stripped by the security-check redirect; the
      // sender also stored the names in GM storage.
      try{const get=(window.__rtGM&&window.__rtGM.get)||(typeof GM_getValue==='function'?GM_getValue:null);
        const stored=get?get('rt_collect_names',null):null;
        if(stored&&Array.isArray(stored.names)&&Date.now()-(stored.ts||0)<10*60*1000)names=stored.names;
        const del=(window.__rtGM&&window.__rtGM.del)||(typeof GM_deleteValue==='function'?GM_deleteValue:null);
        if(del&&names.length)del('rt_collect_names');
      }catch(e){}
    }
    if(!Array.isArray(names)||!names.length)return;
    history.replaceState(null,'',location.pathname+location.search);
    const norm=n=>String(n||'').toLowerCase().replace(/[^a-z0-9]/g,'');
    const variants=n=>{const out=new Set([n]);const s=n.replace(/[_.-]+$/,'');
      out.add(s.replace(/\d+$/,''));out.add(s.replace(/_/g,''));out.add(s+'_');out.add(s+'1');
      if(s.length>3)out.add(s.slice(0,-1));out.add(s+s.slice(-1));
      return [...out].filter(x=>x&&x.length>=2);};
    const panel=document.createElement('div');
    panel.style.cssText='position:fixed;inset:8px;overflow-y:auto;z-index:2147483646;background:#0d0d0d;border:2px solid #ffb300;border-radius:14px;padding:18px;box-sizing:border-box;color:#eee;font:16px system-ui';
    panel.innerHTML='<div style="display:flex;align-items:center"><b style="color:#ffb300;font-size:24px">كل أسمائها وحساباتها</b><button id="rt-collect-x" style="margin-inline-start:auto;background:#222;border:1px solid #555;border-radius:8px;color:#eee;cursor:pointer;font-size:24px;padding:4px 14px">✕</button></div><div id="rt-collect-prog" style="margin:10px 0"></div><div id="rt-collect-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:16px"></div>';
    const start=async()=>{
      document.body.appendChild(panel);
      panel.querySelector('#rt-collect-x').onclick=()=>panel.remove();
      const prog=panel.querySelector('#rt-collect-prog'),grid=panel.querySelector('#rt-collect-grid');
      const queue=[];names.forEach(n=>variants(n).forEach(v=>queue.push({name:v,source:n,variant:v!==n})));
      queue.sort((a,b)=>(a.variant?1:0)-(b.variant?1:0));
      const seen=new Set(),cards=new Map();let done=0,failed=0,found=0;
      const thumbOf=(doc,html)=>{for(const img of doc.querySelectorAll('img')){const s=img.getAttribute('src')||img.getAttribute('data-src')||'';if(s&&/mediafront|thumb/i.test(s)&&!/logo|og-/i.test(s))return s.startsWith('//')?'https:'+s:s;}
        const m=String(html||'').match(/https?:\/\/[^\s"'<>\\]*mediafront[^\s"'<>\\]*/i);
        return m?m[0].replace(/&amp;/g,'&'):'';};
      for(const item of queue){
        done++;prog.textContent='المرحلة: '+(item.variant?'الصيغ القريبة':'الأسماء الأصلية')+' — اتفحص '+done+'/'+queue.length+' — لقينا '+found+' حساب — فاضل '+(queue.length-done)+(failed?' — فشل '+failed+' طلب':'');
        try{
          const r=await fetch(location.origin+'/performers/page/1/type:all/period:all/search:'+encodeURIComponent(item.name),{credentials:'same-origin'});
          if(!r.ok)throw new Error('http '+r.status);
          const doc=new DOMParser().parseFromString(await r.text(),'text/html');
          const hits=new Set();
          doc.querySelectorAll('a[href*="/performer/"]').forEach(a=>{const mm=(a.getAttribute('href')||'').match(/\/performer\/([^/?#]+)/);if(mm&&(a.getAttribute('href')||'').includes('block=performers'))hits.add(decodeURIComponent(mm[1]));});
          if(!hits.size)hits.add(item.name);
          for(const hit of hits){
            if(seen.has(norm(hit)))continue;seen.add(norm(hit));
            try{
              const lr=await fetch(location.origin+'/performer/'+encodeURIComponent(hit)+'/likes',{credentials:'same-origin'});
              if(!lr.ok)continue;
              const likesHtml=await lr.text();
              const ld=new DOMParser().parseFromString(likesHtml,'text/html');
              const vids=new Set();ld.querySelectorAll('a[href*="/video/"]').forEach(a=>vids.add(a.getAttribute('href')));
              if(!vids.size)continue;
              found++;
              const card=document.createElement('a');card.target='_blank';card.rel='noopener noreferrer';
              card.href=location.origin+'/performer/'+encodeURIComponent(hit)+'/likes';
              card.style.cssText='display:block;direction:ltr;padding:10px;color:#eee;text-decoration:none;border:1px solid #333;border-radius:12px;background:#151515';
              const th=thumbOf(ld,likesHtml);
              card.innerHTML='<div style="position:relative;width:100%;aspect-ratio:16/10;overflow:hidden;border-radius:9px;background:#222">'+(th?'<img src="'+th.replace(/"/g,'&quot;')+'" style="position:absolute;inset:0;width:400%;height:400%;max-width:none;object-fit:cover;object-position:0 0">':'')+'</div><div style="font-size:18px;font-weight:700;margin-top:10px;word-break:break-word"></div>';
              card.querySelector('div:last-child').textContent=hit+'  ('+item.source+') — '+vids.size+' فيديو';
              grid.appendChild(card);cards.set(norm(hit),card);
            }catch(e){failed++;}
          }
        }catch(e){failed++;}
        await new Promise(r=>setTimeout(r,600));
      }
      prog.textContent='خلص: '+found+' حساب من '+names.length+' اسم وصيغهم القريبة'+(failed?' — فشل '+failed+' طلب':'');
      if(!found)grid.innerHTML='<div>ما لقيناش حسابات مطابقة في الموقع.</div>';
    };
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
  })();

  // Thumbnail harvest from the RENDERED page (after this script injects card
  // images; raw HTML has no card <img>). Start by adding #rt-harvest=100 to a
  // recordings list URL (e.g. recu.me Recent + Female). It extracts model,
  // profile URL and thumbnail URL from each rendered card, follows Next with
  // a 2.5s pause, and downloads CSV+JSON at the end. Stop button downloads
  // whatever was collected so far.
  (function(){
    if(!IS_RECU||window.top!==window.self)return;
    const KEY='rtHarvestState';
    const load=()=>{try{return JSON.parse(sessionStorage.getItem(KEY)||'null');}catch(e){return null;}};
    const save=s=>{try{sessionStorage.setItem(KEY,JSON.stringify(s));}catch(e){}};
    const clear=()=>{try{sessionStorage.removeItem(KEY);}catch(e){}};
    const m=(location.hash+location.search).match(/rt-harvest=(\d+)/);
    if(m){save({target:Math.max(1,+m[1]),page:0,rows:[],seen:{}});history.replaceState(null,'',location.pathname);}
    let st=load();
    if(!st){
      // Start button on list pages: hash triggers get stripped by the site
      // security-check redirect, a button on the loaded page cannot be lost.
      if(/\/performer\/|\/video\//.test(location.pathname))return;
      const mount=()=>{if(!document.body)return;
        const old=document.getElementById('rt-harvest-btn');
        if(old&&old.dataset.v==='3.2.64')return; if(old)old.remove();
        const b=document.createElement('button');b.id='rt-harvest-btn';b.dataset.v='3.2.64';b.type='button';b.textContent='🌾 حصاد الثامبنايلز';
        b.style.cssText='position:fixed;left:16px;bottom:16px;z-index:2147483647;background:#ffb300;color:#111;border:0;border-radius:8px;padding:12px 16px;font:700 14px system-ui;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.6)';
        b.onclick=()=>{
          if(document.getElementById('rt-harvest-panel'))return;
          const p=document.createElement('div');p.id='rt-harvest-panel';
          p.style.cssText='position:fixed;left:16px;bottom:70px;z-index:2147483647;background:#1b1b22;color:#fff;border:1px solid #555;border-radius:10px;padding:12px;font:600 14px system-ui;display:flex;gap:8px;align-items:center;box-shadow:0 8px 24px rgba(0,0,0,.7)';
          const label=document.createElement('span');label.textContent='عدد الصفحات';
          const inp=document.createElement('input');inp.type='number';inp.value='100';inp.min='1';
          inp.style.cssText='width:80px;padding:8px;border-radius:6px;border:1px solid #777;background:#111;color:#fff;font:700 15px system-ui';
          const go=document.createElement('button');go.type='button';go.textContent='ابدأ الحصاد';
          go.style.cssText='background:#ffb300;color:#111;border:0;border-radius:8px;padding:10px 14px;font:700 14px system-ui;cursor:pointer';
          go.onclick=()=>{const n=parseInt(inp.value,10);if(!n||n<1)return;
            save({target:n,page:0,rows:[],seen:{}});location.reload();};
          p.append(label,inp,go);document.body.appendChild(p);inp.focus();inp.select();
        };
        document.body.appendChild(b);};
      if(document.body)mount();else document.addEventListener('DOMContentLoaded',mount,{once:true});
      new MutationObserver(mount).observe(document.documentElement,{childList:true,subtree:true});
      return;
    }
    if(/\/performer\/|\/video\//.test(location.pathname)){clear();return;}
    const pill=document.createElement('div');
    pill.style.cssText='position:fixed;left:16px;bottom:16px;z-index:2147483647;background:#111;color:#ffb300;border:1px solid #ffb300;border-radius:10px;padding:10px 14px;font:600 14px system-ui;display:flex;gap:10px;align-items:center;box-shadow:0 8px 25px rgba(0,0,0,.7)';
    const label=document.createElement('span');const stop=document.createElement('button');
    stop.textContent='وقف ونزّل';stop.style.cssText='background:#dc2626;color:#fff;border:0;border-radius:6px;padding:6px 10px;font:600 13px system-ui;cursor:pointer';
    pill.append(label,stop);
    const show=()=>{label.textContent='حصاد الثامبنايلز: صفحة '+(st.page+1)+'/'+st.target+' • '+st.rows.length+' صف';};
    const download=(name,text,type)=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);};
    const finish=()=>{clear();const stamp=new Date().toISOString().replace(/[:.]/g,'-');
      download('recu-thumbs-'+stamp+'.json',JSON.stringify(st.rows,null,2),'application/json');
      const cols=['page','model','profile_url','thumbnail_url','source_page'];
      download('recu-thumbs-'+stamp+'.csv','\ufeff'+[cols.join(',')].concat(st.rows.map(r=>cols.map(c=>'"'+String(r[c]??'').replace(/"/g,'""')+'"').join(','))).join('\n'),'text/csv;charset=utf-8');
      label.textContent='خلص الحصاد: '+st.rows.length+' صف من '+st.page+' صفحة';stop.remove();setTimeout(()=>pill.remove(),8000);};
    stop.onclick=finish;
    const extract=()=>{let added=0;
      document.querySelectorAll('.rt-card[data-name]').forEach(card=>{
        if(card.dataset.sex==='male'||card.dataset.sex==='trans')return; // Female + Couple only
        const img=card.querySelector('img');const thumb=img&&(img.currentSrc||img.src)||'';
        if(!thumb||/recu-og|logo/i.test(thumb))return;
        const name=card.dataset.name;const k=name.toLowerCase()+'|'+thumb;
        if(st.seen[k])return;st.seen[k]=1;added++;
        st.rows.push({page:st.page+1,model:name,profile_url:location.origin+'/performer/'+encodeURIComponent(name),thumbnail_url:thumb,source_page:location.href});
      });return added;};
    const nextLink=()=>[...document.querySelectorAll('a[href]')].find(a=>/\/page:next\//.test(a.getAttribute('href')||''))||
      [...document.querySelectorAll('a[href]')].find(a=>/^next/i.test((a.textContent||'').trim()));
    const runPage=async()=>{
      if(!document.body){setTimeout(runPage,300);return;}
      document.body.appendChild(pill);show();
      // Wait for the grid images to be injected (poll up to 40s).
      const t0=Date.now();let last=-1,stable=0;
      while(Date.now()-t0<40000){
        const n=document.querySelectorAll('.rt-card[data-name] img').length;
        if(n>0&&n===last){if(++stable>=3)break;}else stable=0;
        last=n;await new Promise(r=>setTimeout(r,700));
      }
      const before=st.rows.length;extract();
      // Signed thumbnail URLs 403 outside the browser session, so embed the
      // image bytes (small harvests only) for the local matcher.
      if(st.target<=10){
        for(const row of st.rows.slice(before)){
          if(!row.thumbnail_url)continue;
          try{
            const blob=await new Promise(res=>{
              const xhr=(window.__rtGM&&window.__rtGM.xhr)||(typeof GM_xmlhttpRequest==='function'?GM_xmlhttpRequest:null);
              if(!xhr){res(null);return;}
              try{xhr({method:'GET',url:row.thumbnail_url,responseType:'blob',timeout:20000,
                onload:r=>res(r.status>=200&&r.status<400?r.response:null),
                onerror:()=>res(null),ontimeout:()=>res(null)});}catch(e){res(null);}
            });
            if(!blob)continue;
            row.thumbnail_data=await new Promise(res=>{const fr=new FileReader();
              fr.onload=()=>res(String(fr.result));fr.onerror=()=>res('');fr.readAsDataURL(blob);});
          }catch(e){}
        }
      }
      st.page++;save(st);show();
      if(st.page>=st.target){finish();return;}
      const nx=nextLink();
      if(!nx){finish();return;}
      label.textContent='حصاد الثامبنايلز: خلصت صفحة '+st.page+'/'+st.target+' • '+st.rows.length+' صف — التالية بعد 2.5 ثانية';
      setTimeout(()=>{location.href=nx.href;},2500);
    };
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',runPage);else runPage();
  })();

  run();
})();
