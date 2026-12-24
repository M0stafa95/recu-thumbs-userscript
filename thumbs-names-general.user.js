// ==UserScript==
// @name         Thumbs + Names (General)
// @namespace    mostafa.thumbs-names
// @version      4.9.45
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
// @connect      mediafront.net
// @connect      mmcdn.com
// @connect      raw.githubusercontent.com
// @connect      127.0.0.1
// @connect      *
// ==/UserScript==

(function () {
  'use strict';
  const RT_VERSION='4.9.45';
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
      // Old Recutrans inline, verbatim behaviour: inside the iframe
      // (#rt=name) isolate the site search box, type the name, and let
      // the site's own suggestions show everything that comes up.


      // Collect worker: a CamGirlFinder panel sends names through GM
      // storage; this tab searches same-origin (passes the shield) and
      // writes results back for the panel to render in the same page.
      const gmSet=(k,v)=>{try{window.__rtGM&&window.__rtGM.set(k,v);}catch(e){}};
      const gmGet=k=>{try{return window.__rtGM&&window.__rtGM.get(k);}catch(e){return null;}};
      let lastJobId='';
      const runJob=async job=>{
        const names=job.names||[];
        const norm=n=>String(n||'').toLowerCase().replace(/[^a-z0-9]/g,'');
        const close=(a,b)=>{const x=norm(a),y=norm(b);if(!x||!y)return false;if(x===y)return true;
          if(Math.min(x.length,y.length)>=5&&(x.includes(y)||y.includes(x))&&Math.abs(x.length-y.length)<=2)return true;
          let d=0;const m=Math.min(x.length,y.length);
          for(let i=0;i<m;i++)if(x[i]!==y[i])d++;
          return 1-(d+Math.abs(x.length-y.length))/Math.max(x.length,y.length)>=0.70;};
        const thumbOf=a=>{
          const roots=[];let rn=a;for(let i=0;i<5&&rn;i++){roots.push(rn);rn=rn.parentElement;}
          for(const root of roots){
            for(const el of root.querySelectorAll('img,[data-src],[data-lazy],[data-thumb],[style*="background"]')){
              let src=el.currentSrc||el.getAttribute('src')||el.getAttribute('data-src')||el.getAttribute('data-lazy')||el.getAttribute('data-thumb')||'';
              if(src&&!/^data:/i.test(src)&&!/recu-og|logo|placeholder|blank/i.test(src))
                return src.startsWith('//')?'https:'+src:src.startsWith('/')?ORIGIN+src:src;
            }
          }
          return '';
        };
        const seen=new Map();let done=0,failed=0,lastErr='';
        const publish=finished=>gmSet('rt-collect-result',JSON.stringify({
          id:job.id,done,total:names.length,failed,lastErr,finished:!!finished,
          rows:[...seen.values()].map(r=>({name:r.name,thumb:r.thumb,aliases:[...r.aliases],
            videoCount:r.videoCount||0,moreVideos:!!r.moreVideos,counted:!!r.counted}))
        }));
        publish(false);
        if(job.mode==='thumb'){
          // Fast path for selection card: one likes fetch per name,
          // first video thumb, no search/count/delays.
          await Promise.all(names.map(async name=>{
            try{
              const lr=await fetch(ORIGIN+'/performer/'+encodeURIComponent(name)+'/likes',{credentials:'same-origin',signal:AbortSignal.timeout(20000)});
              if(lr.ok){
                const ld=new DOMParser().parseFromString(await lr.text(),'text/html');
                let thumb='';
                for(const a of ld.querySelectorAll('a[href*="/video/"]')){thumb=thumbOf(a);if(thumb)break;}
                if(thumb)seen.set(norm(name),{name,thumb,aliases:new Set([name]),counted:true});
              }
            }catch(e){failed++;lastErr=String(e&&e.message||e);}
            done++;publish(false);
          }));
          publish(true);return;
        }
        for(const name of names){
          if(done)await new Promise(r=>setTimeout(r,1200));
          try{
            const r=await fetch(ORIGIN+'/performers/page/1/type:all/period:all/search:'+encodeURIComponent(name),{credentials:'same-origin',signal:AbortSignal.timeout(20000)});
            if(!r.ok)throw new Error('http '+r.status);
            const doc=new DOMParser().parseFromString(await r.text(),'text/html');
            const local=new Map();
            doc.querySelectorAll('a[href*="/performer/"]').forEach(a=>{
              const m=(a.getAttribute('href')||'').match(/\/performer\/([^/?#]+)/);if(!m)return;
              let n;try{n=decodeURIComponent(m[1]);}catch(e){n=m[1];}
              if(!/^[A-Za-z0-9_.-]{2,45}$/.test(n)||!close(n,name)||local.has(norm(n)))return;
              local.set(norm(n),{name:n,thumb:thumbOf(a)});
            });
            for(const x of [...local.values()].slice(0,4)){
              let rec=seen.get(norm(x.name));
              if(!rec){rec={name:x.name,thumb:x.thumb,aliases:new Set()};seen.set(norm(x.name),rec);}
              rec.aliases.add(name);if(x.thumb&&!rec.thumb)rec.thumb=x.thumb;
              publish(false);
              if(!rec.counted){
                try{
                  await new Promise(res=>setTimeout(res,900));
                  const lr=await fetch(ORIGIN+'/performer/'+encodeURIComponent(x.name)+'/likes',{credentials:'same-origin',signal:AbortSignal.timeout(20000)});
                  if(lr.ok){
                    const ld=new DOMParser().parseFromString(await lr.text(),'text/html');
                    const vids=new Set();
                    ld.querySelectorAll('a[href*="/video/"]').forEach(a=>{
                      const vm=(a.getAttribute('href')||'').match(/\/video\/([^/?#]+)/);if(vm)vids.add(vm[1]);
                      if(!rec.thumb)rec.thumb=thumbOf(a);
                    });
                    rec.videoCount=vids.size;
                    rec.moreVideos=vids.size>=36&&!!ld.querySelector('a[href*="page:2"],a[href*="/page/2"],a[rel="next"]');
                    rec.counted=true;publish(false);
                  }
                }catch(e){}
              }
            }
          }catch(e){failed++;lastErr=String(e&&e.message||e);}
          done++;publish(false);
        }
        publish(true);
      };
      setInterval(()=>{
        gmSet('rt-collect-heartbeat',String(Date.now()));
        try{
          const job=JSON.parse(gmGet('rt-collect-job')||'null');
          if(job&&job.id&&job.id!==lastJobId&&Date.now()-job.ts<120000){
            lastJobId=job.id;runJob(job);
          }
        }catch(e){}
      },1000);
      const cm=location.hash.match(/^#rtcollect=(.+)/);
      if(cm){
        const startCollect=async()=>{
          let names=[];try{names=decodeURIComponent(cm[1]).split(',').filter(Boolean);}catch(e){}
          document.title='كل أسمائها وحساباتها v'+RT_VERSION;
          document.body.innerHTML='';
          document.body.style.cssText='background:#0d0d0d;color:#eee;font:14px system-ui;margin:0;padding:16px;box-sizing:border-box';
          const title=document.createElement('h2');title.textContent='كل أسمائها وحساباتها v'+RT_VERSION;
          title.style.cssText='color:#ffb300;margin:0 0 8px';
          const prog=document.createElement('div');prog.textContent='بدوّر بكل الأسماء: '+names.join('، ');
          const grid=document.createElement('div');grid.style.marginTop='12px';
          document.body.append(title,prog,grid);
          const norm=n=>String(n||'').toLowerCase().replace(/[^a-z0-9]/g,'');
          const close=(a,b)=>{const x=norm(a),y=norm(b);if(!x||!y)return false;if(x===y)return true;
            if(Math.min(x.length,y.length)>=5&&(x.includes(y)||y.includes(x))&&Math.abs(x.length-y.length)<=2)return true;
            let d=0;const m=Math.min(x.length,y.length);
            for(let i=0;i<m;i++)if(x[i]!==y[i])d++;
            return 1-(d+Math.abs(x.length-y.length))/Math.max(x.length,y.length)>=0.70;};
          const thumbOf=a=>{
            const roots=[a,a.parentElement,a.closest&&a.closest('div,li,article')].filter(Boolean);
            for(const root of roots){
              for(const el of root.querySelectorAll('img,[data-src],[data-lazy],[data-thumb]')){
                let src=el.currentSrc||el.getAttribute('src')||el.getAttribute('data-src')||el.getAttribute('data-lazy')||el.getAttribute('data-thumb')||'';
                if(!src&&el.getAttribute){const bm=(el.getAttribute('style')||'').match(/url\(["']?([^"')]+)/);if(bm)src=bm[1];}
                if(src&&!/^data:/i.test(src)&&!/recu-og|logo|placeholder|blank/i.test(src))
                  return src.startsWith('//')?'https:'+src:src.startsWith('/')?ORIGIN+src:src;
              }
            }
            return '';
          };
          const seen=new Map();let done=0,failed=0,lastErr='';
          const render=rec=>{
            let a=grid.querySelector('[data-name="'+CSS.escape(rec.name)+'"]');
            if(!a){
              a=document.createElement('a');a.dataset.name=rec.name;a.target='_blank';a.rel='noopener noreferrer';
              a.href=ORIGIN+'/performer/'+encodeURIComponent(rec.name)+'/likes';
              a.style.cssText='display:flex;direction:ltr;align-items:center;gap:14px;padding:10px 6px;color:#eee;text-decoration:none;border-bottom:1px solid #222;font-size:16px';
              a.innerHTML='<div class="rt-wrap" style="position:relative;width:168px;height:105px;flex:0 0 168px;overflow:hidden;border-radius:5px;background:#222"><img loading="lazy" referrerpolicy="no-referrer" style="position:absolute;inset:0;width:400%;height:400%;max-width:none;object-fit:cover;object-position:0 0;display:block"></div><span class="rt-cap"></span>';
              grid.appendChild(a);
            }
            const im=a.querySelector('img'),cap=a.querySelector('.rt-cap');
            if(rec.thumb&&im.dataset.src!==rec.thumb){im.dataset.src=rec.thumb;im.src=rec.thumb;}
            cap.textContent=rec.name+'  ('+[...rec.aliases].join('، ')+')'+(rec.counted?' — '+rec.videoCount+(rec.moreVideos?'+':'')+' فيديو':'');
          };
          for(const name of names){
            if(done)await new Promise(r=>setTimeout(r,500));
            try{
              const r=await fetch(ORIGIN+'/performers/page/1/type:all/period:all/search:'+encodeURIComponent(name),{credentials:'same-origin',signal:AbortSignal.timeout(20000)});
              if(!r.ok)throw new Error('http '+r.status);
              const doc=new DOMParser().parseFromString(await r.text(),'text/html');
              const local=new Map();
              doc.querySelectorAll('a[href*="/performer/"]').forEach(a=>{
                const m=(a.getAttribute('href')||'').match(/\/performer\/([^/?#]+)/);if(!m)return;
                let n;try{n=decodeURIComponent(m[1]);}catch(e){n=m[1];}
                if(!/^[A-Za-z0-9_.-]{2,45}$/.test(n)||!close(n,name)||local.has(norm(n)))return;
                local.set(norm(n),{name:n,thumb:thumbOf(a)});
              });
              for(const x of [...local.values()].slice(0,4)){
                let rec=seen.get(norm(x.name));
                if(!rec){rec={name:x.name,thumb:x.thumb,aliases:new Set()};seen.set(norm(x.name),rec);}
                rec.aliases.add(name);if(x.thumb&&!rec.thumb)rec.thumb=x.thumb;
                render(rec);
                if(!rec.counted){
                  try{
                    await new Promise(res=>setTimeout(res,400));
                    const lr=await fetch(ORIGIN+'/performer/'+encodeURIComponent(x.name)+'/likes',{credentials:'same-origin',signal:AbortSignal.timeout(20000)});
                    if(lr.ok){
                      const ld=new DOMParser().parseFromString(await lr.text(),'text/html');
                      const vids=new Set();
                      ld.querySelectorAll('a[href*="/video/"]').forEach(a=>{
                        const vm=(a.getAttribute('href')||'').match(/\/video\/([^/?#]+)/);if(vm)vids.add(vm[1]);
                        if(!rec.thumb)rec.thumb=thumbOf(a);
                      });
                      rec.videoCount=vids.size;
                      rec.moreVideos=vids.size>=36&&!!ld.querySelector('a[href*="page:2"],a[href*="/page/2"],a[rel="next"]');
                      rec.counted=true;render(rec);
                    }
                  }catch(e){}
                }
              }
            }catch(e){failed++;lastErr=String(e&&e.message||e);}
            done++;
            prog.textContent='اتفحص '+done+'/'+names.length+' اسم — لقينا '+seen.size+' حساب موجود في الموقع'+(failed?' — فشل '+failed+' طلب'+(lastErr?' (آخر خطأ: '+lastErr+')':''):'');
          }
          prog.textContent='خلص: '+seen.size+' حساب موجود في الموقع من '+names.length+' اسم'+(failed?' — فشل '+failed+' طلب'+(lastErr?' (آخر خطأ: '+lastErr+')':''):'');
          if(!seen.size){const d=document.createElement('div');d.textContent='ما لقيناش حسابات موجودة في الموقع للأسماء دي.';grid.appendChild(d);}
        };
        if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',startCollect,{once:true});else startCollect();
        return;
      }
      let name='';
      const grab=()=>{const m=location.hash.match(/^#rt=(.+)/);if(m){try{name=decodeURIComponent(m[1]);}catch(e){name=m[1];}}};
      grab();
      if(name){
        const start=()=>{
          document.title=name+' — بحث Recutrans v'+RT_VERSION;
          const css=document.createElement('style');
          css.textContent='html,body{background:#0d0d0d!important;margin:0!important;overflow:hidden!important}body{padding:8px!important;box-sizing:border-box!important}.search-box{display:flex!important;width:100%!important}.search-box-result{position:static!important;width:100%!important;margin-top:6px!important;max-height:320px!important;overflow-y:auto!important}.search-box-result.show{display:block!important}';
          (document.head||document.documentElement).appendChild(css);
          const syncHeight=()=>{
            if(!document.body)return;
            document.documentElement.style.setProperty('background','#0d0d0d','important');
            document.body.style.setProperty('background','#0d0d0d','important');
            let bottom=0,right=0;
            document.querySelectorAll('.search-box,.search-box-result').forEach(el=>{
              const r=el.getBoundingClientRect();
              if(r.height>0){bottom=Math.max(bottom,r.bottom);right=Math.max(right,r.right);}
            });
            if(!bottom)bottom=70;
            window.parent.postMessage({rtHeight:Math.ceil(bottom)+16,rtWidth:Math.ceil(right)+16},'*');
          };
          if(document.body&&'ResizeObserver' in window)new ResizeObserver(syncHeight).observe(document.body);
          if(document.body)new MutationObserver(syncHeight).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class','style']});
          [300,800,1500,2500,4000].forEach(ms=>setTimeout(syncHeight,ms));
          const isolate=inp=>{
            const chain=new Set();let n=inp;while(n){chain.add(n);n=n.parentElement;}
            document.querySelectorAll('body *').forEach(el=>{if(!chain.has(el)&&!el.closest('.search-box-result'))el.style.setProperty('display','none','important');});
            chain.forEach(el=>{if(!el.style)return;for(const [k,v] of [['position','static'],['overflow','visible'],['height','auto'],['max-height','none'],['background','transparent'],['padding','0'],['margin','0'],['opacity','1'],['transform','none'],['display','block'],['visibility','visible']])el.style.setProperty(k,v,'important');});
            const sb=inp.closest('.search-box');if(sb)sb.style.setProperty('display','flex','important');
            inp.style.cssText+='display:block!important;visibility:visible!important;opacity:1!important;width:100%!important;height:38px!important;font-size:14px!important;background:#1b1b1b!important;color:#eee!important;border:1px solid #444!important;border-radius:6px!important;padding:0 10px!important;box-sizing:border-box!important';
            syncHeight();
          };
          const type=(inp,text)=>{
            isolate(inp);
            inp.dispatchEvent(new MouseEvent('mousedown',{bubbles:true}));
            inp.click();inp.focus();
            let i=0;const step=()=>{
              const v=text.slice(0,i);inp.value=v;
              inp.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:v.slice(-1)}));
              inp.dispatchEvent(new KeyboardEvent('keyup',{bubbles:true,key:v.slice(-1)}));
              if(i++<text.length)return setTimeout(step,35);
              const res=document.querySelector('.search-box-result');
              if(res){res.classList.add('show');res.style.display='block';}
              syncHeight();
            };step();
          };
          let tries=0;const tick=()=>{
            grab();
            const all=[...document.querySelectorAll('input.js-performer-search-suggest, input[placeholder*="Find as you type"], input[name="q"]')];
            const inp=all.find(i=>i.getClientRects().length)||all[0];
            if(inp&&name)return type(inp,name);
            if(++tries<80)setTimeout(tick,200);
          };tick();
        };
        if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
        return;
      }
    } else {
      // Card next to the selected name that searches the site by name
      // and shows everything that comes up, like the old inline script.
      // The site shield blocks its own search inside an iframe in
      // Brave/Chrome, so the card fetches the site search results
      // through the wrapper bridge and renders them as the site's
      // white suggestion rows. Typing in the box searches again.
      let box=null,searchSeq=0,searchTimer=0;
      const closeBox=()=>{searchSeq++;clearTimeout(searchTimer);if(box){box.remove();box=null;}};
      const gmXhr=opts=>{try{if(window.__rtGM&&window.__rtGM.xhr)return window.__rtGM.xhr(opts);}catch(e){} if(typeof GM_xmlhttpRequest==='function')return GM_xmlhttpRequest(opts); opts.onerror&&opts.onerror({});};
      const gmFetch=url=>new Promise((resolve,reject)=>{
        const viaBridge=u=>new Promise((res,rej)=>{
          const id='rt'+Date.now()+'-'+Math.random().toString(36).slice(2);
          const to=setTimeout(()=>{cleanup();rej(new Error('bridge-timeout'));},15000);
          const cleanup=()=>{clearTimeout(to);window.removeEventListener('message',onMsg);};
          const onMsg=ev=>{const d=ev.data;if(!d||d.__rtRes!==1||d.id!==id)return;cleanup();
            if(d.ok)res(String(d.text||''));else rej(new Error((d.err||'http')+' '+d.status));};
          window.addEventListener('message',onMsg);
          window.postMessage({__rtReq:1,id,url:u,timeout:12000},'*');
        });
        const viaGm=u=>new Promise((res,rej)=>gmXhr({method:'GET',url:u,timeout:15000,anonymous:false,
          onload:r=>{if(r.status>=200&&r.status<400)res(String(r.responseText||''));else rej(new Error('http '+r.status));},
          onerror:r=>rej(new Error('network '+((r&&r.status)||0))),ontimeout:()=>rej(new Error('timeout'))}));
        (async()=>{let err;
          for(const u of [url,url.replace(ORIGIN,'https://recu.me')]){
            for(const fn of [viaBridge,viaGm]){
              try{const h=await fn(u);
                if(/Security Check|Verifying your connection|Establishing a secure connection/i.test(h))throw new Error('security');
                if(h)return resolve(h);
              }catch(e){err=e;}
            }
          }
          reject(err||new Error('empty'));
        })();
      });
      const open=(raw,rect)=>{
        const name=String(raw||'').trim().replace(/^@/,'');
        if(!name||name.length>45||name.includes('\n'))return;
        closeBox();
        box=document.createElement('div');
        const top=Math.min(window.innerHeight-220,Math.max(10,rect.bottom+8));
        const left=Math.min(window.innerWidth-340,Math.max(10,rect.left));
        box.style.cssText='position:fixed;top:'+top+'px;left:'+left+'px;width:320px;z-index:2147483647;background:#0d0d0d;border:1px solid #ffb300;border-radius:8px;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 8px 25px #000c;font:12px system-ui;color:#eee';
        const header=document.createElement('div');
        header.style.cssText='display:flex;gap:8px;align-items:center;padding:4px 8px;background:#1b1b1b;cursor:move;user-select:none';
        const title=document.createElement('b');title.textContent=name;
        title.style.cssText='color:#ffb300;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
        const ver=document.createElement('span');ver.textContent='v'+RT_VERSION;ver.style.cssText='color:#777;font-size:10px';
        const tabLink=document.createElement('a');tabLink.textContent='تاب ↗';tabLink.target='_blank';tabLink.rel='noopener noreferrer';
        tabLink.href=ORIGIN+'/performers/page/1/type:all/period:all/search:'+encodeURIComponent(name);
        tabLink.style.cssText='color:#8ab4f8;margin-inline-start:auto;text-decoration:none';
        const closeBtn=document.createElement('button');closeBtn.type='button';closeBtn.textContent='✕';closeBtn.title='Close';
        closeBtn.style.cssText='background:none;border:0;color:#eee;cursor:pointer;font:12px system-ui;padding:2px 4px';
        closeBtn.addEventListener('click',closeBox);
        header.append(title,ver,tabLink,closeBtn);
        const body=document.createElement('div');body.style.cssText='padding:8px';
        const inp=document.createElement('input');inp.value=name;inp.autocomplete='off';inp.spellcheck=false;
        inp.style.cssText='display:block;width:100%;height:38px;font-size:14px;background:#1b1b1b;color:#eee;border:1px solid #444;border-radius:6px;padding:0 10px;box-sizing:border-box';
        const results=document.createElement('div');
        results.style.cssText='margin-top:6px;max-height:320px;overflow-y:auto;border-radius:4px';
        body.append(inp,results);
        box.append(header,body);
        (document.body||document.documentElement).appendChild(box);
        header.addEventListener('mousedown',e=>{
          if(e.target===tabLink||e.target===closeBtn)return;
          const r=box.getBoundingClientRect(),dx=e.clientX-r.left,dy=e.clientY-r.top;
          const mv=ev=>{box.style.left=ev.clientX-dx+'px';box.style.top=ev.clientY-dy+'px';};
          const up=()=>{removeEventListener('mousemove',mv);removeEventListener('mouseup',up);};
          addEventListener('mousemove',mv);addEventListener('mouseup',up);
          e.preventDefault();
        });
        const rowEl=(n,meta,thumb)=>{
          const a=document.createElement('a');
          a.href=ORIGIN+'/performer/'+encodeURIComponent(n)+'/likes';a.target='_blank';a.rel='noopener noreferrer';
          a.style.cssText='display:flex;align-items:center;gap:10px;background:#fff;color:#111;padding:6px;text-decoration:none;font-size:14px;border-bottom:1px solid #eee';
          if(thumb){
            const wrap=document.createElement('div');
            wrap.style.cssText='position:relative;width:150px;height:94px;flex:0 0 150px;overflow:hidden;border-radius:5px;background:#222';
            const im=document.createElement('img');im.loading='lazy';im.referrerPolicy='no-referrer';im.alt=n;
            im.style.cssText='position:absolute;inset:0;width:400%;height:400%;max-width:none;object-fit:cover;object-position:0 0;display:block';
            im.onerror=()=>wrap.remove();im.src=thumb;wrap.appendChild(im);a.appendChild(wrap);
          }
          const sp=document.createElement('span');sp.textContent=(thumb?'':'👤 ')+n;sp.style.cssText='overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
          a.appendChild(sp);
          if(meta){const m=document.createElement('span');m.textContent=meta;m.style.cssText='margin-inline-start:auto;color:#666;font-size:12px;white-space:nowrap';a.appendChild(m);}
          a.addEventListener('mouseenter',()=>a.style.background='#eee');
          a.addEventListener('mouseleave',()=>a.style.background='#fff');
          return a;
        };
        const noteEl=text=>{
          const d=document.createElement('div');d.textContent=text;
          d.style.cssText='color:#999;padding:6px 2px 0';return d;
        };
        const search=async q=>{
          const seq=++searchSeq;
          title.textContent=q;
          tabLink.href=ORIGIN+'/performers/page/1/type:all/period:all/search:'+encodeURIComponent(q);
          results.textContent='';results.appendChild(noteEl('بدوّر في الموقع…'));
          const cacheKey='rt-search-v4:'+q.toLowerCase();
          try{const cached=JSON.parse(localStorage.getItem(cacheKey)||'null');
            if(cached&&Date.now()-cached.ts<86400000&&cached.rows&&cached.rows.length&&cached.rows.every(r=>r.thumb)){
              results.textContent='';cached.rows.forEach(r=>results.appendChild(rowEl(r.name,r.meta,r.thumb)));return;
            }}catch(e){}
          let html=null,lastErr='';
          for(let attempt=0;attempt<2&&!html;attempt++){
            try{html=await gmFetch(ORIGIN+'/performers/page/1/type:all/period:all/search:'+encodeURIComponent(q));}
            catch(e){lastErr=String(e&&e.message||e);if(attempt===0)await new Promise(r=>setTimeout(r,2500));}
            if(seq!==searchSeq)return;
          }
          if(!box||seq!==searchSeq)return;
          results.textContent='';
          if(!html){
            results.appendChild(noteEl('البحث في الموقع اتحجب'+(lastErr?' ('+lastErr+')':'')+' — دوس «تاب ↗» فوق يفتح البحث في تاب.'));
            return;
          }
          const doc=new DOMParser().parseFromString(html,'text/html');
          const seen=new Map();
          doc.querySelectorAll('a[href*="/performer/"]').forEach(a=>{
            const m=(a.getAttribute('href')||'').match(/\/performer\/([^/?#]+)/);if(!m)return;
            let n;try{n=decodeURIComponent(m[1]);}catch(e){n=m[1];}
            if(!/^[A-Za-z0-9_.-]{2,45}$/.test(n)||n.toLowerCase()==='request'||seen.has(n.toLowerCase()))return;
            let meta=(a.textContent||'').replace(/\s+/g,' ').trim();
            meta=meta.replace(n,'').replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g,'').trim();
            if(meta.length>24||/views?|recordings?|videos?/i.test(meta))meta='';
            let thumb='';
            const roots=[a,a.parentElement,a.closest&&a.closest('div,li,article')].filter(Boolean);
            for(const root of roots){
              for(const el of root.querySelectorAll('img,[data-src],[data-lazy],[data-thumb]')){
                let src=el.currentSrc||el.getAttribute('src')||el.getAttribute('data-src')||el.getAttribute('data-lazy')||el.getAttribute('data-thumb')||'';
                if(src&&!/^data:/i.test(src)&&!/recu-og|logo|placeholder|blank/i.test(src)){
                  thumb=src.startsWith('//')?'https:'+src:src.startsWith('/')?ORIGIN+src:src;break;
                }
              }
              if(thumb)break;
            }
            seen.set(n.toLowerCase(),{name:n,meta,thumb});
          });
          const rows=[...seen.values()]
            .sort((a,b)=>(b.name.toLowerCase()===q.toLowerCase())-(a.name.toLowerCase()===q.toLowerCase()))
            .slice(0,12);
          if(!rows.length){results.appendChild(noteEl('الاسم ده مش موجود في الموقع.'));return;}
          const rowEls=rows.map(r=>{const el=rowEl(r.name,r.meta,r.thumb);results.appendChild(el);return el;});
          // Thumbnails come from the site tab worker (same-origin),
          // because direct cross-origin fetches get shield-blocked.
          if(rows.some(r=>!r.thumb)){
            const gmSet=(k,v)=>{try{window.__rtGM&&window.__rtGM.set(k,v);}catch(e){}};
            const gmGet=k=>{try{return window.__rtGM&&window.__rtGM.get(k);}catch(e){return null;}};
            let opened=false;
            if(Date.now()-Number(gmGet('rt-collect-heartbeat')||0)>6000){
              try{window.postMessage({__rtOpenTab:1,url:ORIGIN+'/'},'*');opened=true;}catch(e){}
            }
            const jobId='sel'+Date.now();
            const diag=noteEl('بيجيب الصور…');results.appendChild(diag);
            gmSet('rt-collect-job',JSON.stringify({id:jobId,mode:'thumb',names:rows.map(r=>r.name),ts:Date.now()}));
            const t0=Date.now();
            const timer=setInterval(()=>{
              if(!box||seq!==searchSeq||Date.now()-t0>90000){
                clearInterval(timer);
                if(opened)try{window.postMessage({__rtCloseTab:1},'*');}catch(e){}
                return;
              }
              let res=null;try{res=JSON.parse(gmGet('rt-collect-result')||'null');}catch(e){}
              if(!res||res.id!==jobId)return;
              (res.rows||[]).forEach(wr=>{
                if(!wr.thumb)return;
                rows.forEach((r,i)=>{
                  if(r.thumb)return;
                  if(wr.name.toLowerCase()===r.name.toLowerCase()||(wr.aliases||[]).some(a=>a.toLowerCase()===r.name.toLowerCase())){
                    r.thumb=wr.thumb;
                    const fresh=rowEl(r.name,r.meta,wr.thumb);
                    rowEls[i].replaceWith(fresh);rowEls[i]=fresh;
                  }
                });
              });
              if(res.finished){
                clearInterval(timer);
                diag.remove();
                if(opened)try{window.postMessage({__rtCloseTab:1},'*');}catch(e){}
                try{localStorage.setItem(cacheKey,JSON.stringify({ts:Date.now(),rows}));}catch(e){}
              }
            },700);
          }

        };
        inp.addEventListener('input',()=>{
          clearTimeout(searchTimer);
          const q=inp.value.trim();
          if(q.length<2)return;
          searchTimer=setTimeout(()=>search(q),350);
        });
        inp.addEventListener('keydown',e=>{if(e.key==='Escape')closeBox();e.stopPropagation();});
        search(name);
      };
      document.addEventListener('mousedown',e=>{if(box&&!box.contains(e.target))closeBox();},true);
      document.addEventListener('mouseup',e=>{
        if(box&&box.contains(e.target))return;
        const sel=window.getSelection();if(!sel||sel.rangeCount===0)return;
        const anchor=sel.anchorNode&&sel.anchorNode.nodeType===1?sel.anchorNode:sel.anchorNode&&sel.anchorNode.parentElement;
        if(anchor&&anchor.closest&&anchor.closest('input,textarea,select,[contenteditable="true"]'))return;
        const t=String(sel).trim();
        if(t)open(t,sel.getRangeAt(0).getBoundingClientRect());
      });
      document.addEventListener('keydown',e=>{if(e.key==='Escape')closeBox();});
      // Clicking a name opens the card too, no need to highlight it,
      // and the site's own link must never open another window.
      const nameFromEvent=e=>{
        if(/^\/search/.test(location.pathname)||/^\/models\/?$/.test(location.pathname))return ''; // search results open normally
        const t=e.target;
        if(!t||!t.closest||t.closest('button,input,textarea,select,[contenteditable="true"],#rt-collect-all,header,nav'))return '';
        const navLink=t.closest('a[href]');
        if(navLink){
          let path='';try{path=new URL(navLink.href).pathname;}catch(err){}
          if(/^\/(models|search|images|jobs|home)?\/?$/.test(path))return '';
        }
        const tagged=t.closest('a[data-rt-name]');
        if(tagged)return tagged.dataset.rtName;
        const modelsLink=t.closest('a[href*="/models/"]');
        if(modelsLink){
          const m=(modelsLink.getAttribute('href')||'').match(/\/models\/[^/]+\/([^/?#]+)/);
          if(m){try{return decodeURIComponent(m[1]);}catch(err){return m[1];}}
        }
        const anyLink=t.closest('a[href]');
        const linkTxt=anyLink?(anyLink.textContent||'').trim():'';
        if(/^[A-Za-z0-9_.-]{2,45}$/.test(linkTxt))return linkTxt;
        const card=t.closest('div,li,article,section');
        if(card){
          const inner=card.querySelector('a[href*="/models/"]');
          if(inner){
            const m=(inner.getAttribute('href')||'').match(/\/models\/[^/]+\/([^/?#]+)/);
            const txt=(t.textContent||'').trim();
            if(m&&(/^[A-Za-z0-9_.-]{2,45}$/.test(txt)||t.tagName==='IMG')){
              try{return decodeURIComponent(m[1]);}catch(err){return m[1];}
            }
          }
        }
        const txt=(t.textContent||'').trim();
        if(/^[A-Za-z0-9_.-]{2,45}$/.test(txt)&&!t.querySelector('img'))return txt;
        return '';
      };
      let lastNameClick=0;
      const onNamePress=e=>{
        if(box&&box.contains(e.target))return;
        if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||(e.button!==undefined&&e.button!==0))return;
        const name=nameFromEvent(e);
        if(!name)return;
        e.preventDefault();e.stopPropagation();e.stopImmediatePropagation();
        if(e.type==='click'&&Date.now()-lastNameClick<600)return;
        if(e.type!=='click')lastNameClick=Date.now();
        open(name,e.target.getBoundingClientRect());
      };
      document.addEventListener('pointerdown',onNamePress,true);
      document.addEventListener('mousedown',onNamePress,true);
      document.addEventListener('click',onNamePress,true);
      // Neutralize name links themselves so the site cannot open
      // an external room tab from them.
      const neutralize=()=>{
        if(/^\/search/.test(location.pathname)||/^\/models\/?$/.test(location.pathname))return;
        document.querySelectorAll('a[href]').forEach(a=>{
          if(box&&box.contains(a))return;
          if(a.closest('header,nav'))return;
          let path='';try{path=new URL(a.href).pathname;}catch(err){}
          if(/^\/(models|search|images|jobs|home)?\/?$/.test(path))return;
          const txt=(a.textContent||'').trim();
          const href=a.getAttribute('href')||'';
          const m=href.match(/\/models\/[^/]+\/([^/?#]+)/);
          let name='';
          if(m){try{name=decodeURIComponent(m[1]);}catch(err){name=m[1];}}
          else if(/^[A-Za-z0-9_.-]{2,45}$/.test(txt))name=txt;
          if(!name)return;
          a.dataset.rtName=name;
          a.removeAttribute('target');
          a.setAttribute('href','javascript:void(0)');
        });
      };
      neutralize();
      new MutationObserver(()=>neutralize()).observe(document.documentElement,{childList:true,subtree:true});
      setInterval(neutralize,2000);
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
      const fetchHtml=url=>{
        if(htmlCache.has(url))return htmlCache.get(url);
        const viaBridge=u=>new Promise((resolve,reject)=>{
          const id='rt'+Date.now()+'-'+Math.random().toString(36).slice(2);
          const to=setTimeout(()=>{cleanup();reject(new Error('bridge-timeout'));},25000);
          const cleanup=()=>{clearTimeout(to);window.removeEventListener('message',onMsg);};
          const onMsg=ev=>{const d=ev.data;if(!d||d.__rtRes!==1||d.id!==id)return;cleanup();
            if(d.ok)resolve(String(d.text||''));else reject(new Error((d.err||'http')+' '+d.status));};
          window.addEventListener('message',onMsg);
          window.postMessage({__rtReq:1,id,url:u,timeout:20000},'*');
        });
        const viaGm=u=>new Promise((resolve,reject)=>gmXhr({method:'GET',url:u,timeout:20000,anonymous:false,
          onload:r=>{if(r.status>=200&&r.status<400)resolve(String(r.responseText||''));else reject(new Error('http '+r.status));},
          onerror:r=>reject(new Error('network '+((r&&r.status)||0))),ontimeout:()=>reject(new Error('timeout'))}));
        const once=async()=>{let err;
          for(const fn of [viaBridge,viaGm]){
           for(const u of [url,url.replace(ORIGIN,'https://recu.me')]){
            try{const h=await fn(u);
              if(/Security Check|Verifying your connection|Establishing a secure connection/i.test(h))throw new Error('security');
              if(!h)throw new Error('empty');
              return h;
            }catch(e){err=e;}
           }
          }
          throw err;};
        const pr=(async()=>{let err;for(let i=0;i<2;i++){try{return await once();}catch(e){err=e;await new Promise(r=>setTimeout(r,1000*(i+1)));}}throw err;})();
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
      const thumbOfLive=a=>{
        // On the live results page pick the biggest real photo in the
        // card; platform logos/icons are small or named like a platform.
        let card=a;
        for(let i=0;i<5&&card.parentElement;i++){
          card=card.parentElement;
          if(card.querySelectorAll('a[href*="/models/"]').length>1){card=card.parentElement||card;break;}
        }
        const bad=/logo|icon|sprite|chaturbate|stripchat|bongacams|myfreecams|camsoda|livejasmin|flirt4free|streamate|imlive|xlovecam|jerkmate|placeholder|blank/i;
        let best='',bestArea=0;
        (card||a).querySelectorAll('img').forEach(im=>{
          const src=im.currentSrc||im.getAttribute('src')||im.getAttribute('data-src')||'';
          if(!src||bad.test(src)||bad.test(im.alt||'')||bad.test(im.className||''))return;
          const r=im.getBoundingClientRect(),area=r.width*r.height;
          if(r.width<80||area<6000)return;
          if(area>bestArea){bestArea=area;best=src;}
        });
        return best?abs(best):'';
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
        document.querySelectorAll('a[href*="/models/"],a[data-rt-name]').forEach(a=>{
          const m=(a.getAttribute('href')||'').match(/\/models\/[^/]+\/([^/?#]+)/);
          let n=a.dataset&&a.dataset.rtName||'';
          if(!n&&m){try{n=decodeURIComponent(m[1]);}catch(e){n=m[1];}}
          if(!n)return;
          if(!/^[A-Za-z0-9_.-]{2,45}$/.test(n))return;
          if(/^(chaturbate|camgirlfinder|models|search|images|trap|stripchat|amateurtv|bongacams|cam4|camsoda|cherrytv|dreamcam|flirt4free|imlive|livejasmin|myfreecams|showuptv|streamate|streamray|xlovecam|cgfcamgirlfinder|cgf|contact|deutsch|english|finished|persons|schedule)$/i.test(n))return;
          const meta=cardMeta(a);
          const cand={name:n,distance:meta.distance,gender:meta.gender,trap:meta.trap,visible:isVisible(a),thumb:thumbOfLive(a)};
          cand.qualifies=cand.visible&&a.getClientRects().length>0&&(a.textContent||'').trim().length>0&&!cand.trap&&
            cand.gender!=='male'&&cand.gender!=='trans';
          const key=normName(n),old=byName.get(key);
          if(!old||(cand.qualifies&&!old.qualifies)||
             (cand.qualifies===old.qualifies&&(cand.distance??99)<(old.distance??99)))byName.set(key,cand);
        });
        document.querySelectorAll('div,span,a,h1,h2,h3,h4').forEach(h=>{
          const n=(h.textContent||'').trim();
          // A heading candidate must contain a letter: distance badges
          // ("0.900"), ages ("26") and percentages are not names, and
          // searching them wastes requests and triggers the site shield.
          if(!/^[A-Za-z0-9_.-]{2,45}$/.test(n)||!/[A-Za-z]/.test(n))return;
          if(/^(chaturbate|camgirlfinder|models|search|images|trap|stripchat|amateurtv|bongacams|cam4|camsoda|cherrytv|dreamcam|flirt4free|imlive|livejasmin|myfreecams|showuptv|streamate|streamray|xlovecam|cgfcamgirlfinder|cgf|contact|deutsch|english|finished|persons|schedule)$/i.test(n))return;
          const meta=cardMeta(h);
          if(meta.distance===null)return;
          const cand={name:n,distance:meta.distance-10,gender:meta.gender,trap:meta.trap,visible:true,heading:true,thumb:thumbOfLive(h)};
          cand.qualifies=true;
          const key=normName(n),old=byName.get(key);
          if(!old||(cand.qualifies&&!old.qualifies)||(cand.qualifies===old.qualifies&&(cand.distance??99)<(old.distance??99)))byName.set(key,cand);
        });
        // On a model/person page the current model may not be a /models/ link;
        // seed it so collect also searches her own name plus the similar ones.
        const cur=location.pathname.match(/^\/models\/[^/]+\/([^/?#]+)/);
        if(cur){let cn;try{cn=decodeURIComponent(cur[1]);}catch(e){cn=cur[1];}
          if(/^[A-Za-z0-9_.-]{2,45}$/.test(cn)&&!byName.has(normName(cn)))
            byName.set(normName(cn),{name:cn,distance:0,gender:null,trap:false,visible:true,qualifies:true});}
        const all=[...byName.values()];
        const heads=all.filter(c=>c.qualifies&&(c.heading||/^\/models\//.test(location.pathname)));
        const withDist=heads.length?heads:all.filter(c=>c.qualifies&&c.distance!==null&&c.distance!==undefined);
        const qualifying=(withDist.length?withDist:all.filter(c=>c.qualifies)).sort((x,y)=>(x.distance??99)-(y.distance??99));
        if(!qualifying.length)return {names:[],total:all.length,excluded:all.length,anchor:null};
        const anchor=qualifying[0];
        const picked=qualifying.slice(0,60);
        return {debug:all.filter(c=>c.heading).map(c=>c.name+':'+c.distance).join(','),names:picked.map(c=>c.name),thumbs:Object.fromEntries(picked.filter(c=>c.thumb).map(c=>[normName(c.name),c.thumb])),total:all.length,
          excluded:all.length-picked.length,anchor:anchor.name};
      };
      let panel=null;
      const collect=async btn=>{
        const picked=resultCandidates();
        const names=picked.names;
        if(!names.length){status('مفيش نتائج مطابقة للفلتر — استبعدنا '+picked.excluded+' من '+picked.total);return;}
        btn.disabled=true;btn.textContent='بيجمع… 0/'+names.length;
        if(panel)panel.remove();
        panel=document.createElement('div');
        panel.style.cssText='position:fixed;top:10px;right:10px;width:min(640px,96vw);max-height:96vh;overflow-y:auto;z-index:2147483646;background:#0d0d0d;border:1px solid #ffb300;border-radius:10px;padding:16px;box-sizing:border-box;color:#eee;font:14px system-ui;box-shadow:0 10px 35px rgba(0,0,0,.85)';
        const head=document.createElement('div');head.style.cssText='display:flex;align-items:center;gap:8px;margin-bottom:8px';
        const title=document.createElement('b');title.textContent='كل أسمائها وحساباتها v'+RT_VERSION;title.style.color='#ffb300';
        const close=document.createElement('button');close.textContent='✕';close.style.cssText='margin-inline-start:auto;background:none;border:0;color:#eee;cursor:pointer;font-size:16px';
        close.onclick=()=>panel.remove();head.append(title,close);panel.appendChild(head);
        const prog=document.createElement('div');prog.textContent='بدوّر بكل الأسماء (القريب والبعيد): '+names.join('، ')+(picked.excluded?' — استبعدنا '+picked.excluded+' نتيجة male/trans/trap أو مخفية':'');panel.appendChild(prog);
        const ph=document.createElement('h3');ph.textContent='الحسابات';ph.style.cssText='color:#ffb300;margin:14px 0 6px';panel.appendChild(ph);
        const grid=document.createElement('div');panel.appendChild(grid);
        const empty=document.createElement('div');empty.textContent='لسه بندوّر…';panel.appendChild(empty);
        document.body.appendChild(panel);
        const cardEls=new Map();
        const visibleCount=()=>[...performers.values()].filter(p=>p.existing||p.videoCount>0).length;
        const renderCard=p=>{
          if(!(p.existing||p.videoCount>0)){const old=cardEls.get(normName(p.name));if(old){old.remove();cardEls.delete(normName(p.name));}return;}
          empty.remove();
          let a=cardEls.get(normName(p.name));
          if(!a){a=document.createElement('a');a.target='_blank';a.rel='noopener noreferrer';
            a.style.cssText='display:flex;direction:ltr;align-items:center;gap:14px;padding:10px 6px;color:#eee;text-decoration:none;border-bottom:1px solid #222;font-size:16px';
            a.innerHTML='<div class="rt-wrap" style="position:relative;width:168px;height:105px;flex:0 0 168px;overflow:hidden;border-radius:5px;background:#222"><img loading="lazy" referrerpolicy="no-referrer" style="position:absolute;inset:0;max-width:none;object-fit:cover;object-position:0 0;display:block"></div><div class="rt-ph" style="width:168px;height:105px;flex:0 0 168px;align-items:center;justify-content:center;border-radius:5px;background:#2a2a2a;color:#ffb300;font-size:24px;font-weight:700"></div><span class="rt-cap"></span>';
            cardEls.set(normName(p.name),a);grid.appendChild(a);}
          a.href=ORIGIN+'/performer/'+encodeURIComponent(p.name)+'/likes';
          const wrap=a.querySelector('.rt-wrap'),im=a.querySelector('img'),ph2=a.querySelector('.rt-ph'),cap=a.querySelector('.rt-cap');
          ph2.textContent=(p.name[0]||'?').toUpperCase();
          const sheet=p.sheet!==false;
          im.alt=p.name;im.style.width=(sheet?400:100)+'%';im.style.height=(sheet?400:100)+'%';
          if(p.thumb&&im.dataset.src!==p.thumb){im.dataset.src=p.thumb;im.onerror=()=>{wrap.style.display='none';ph2.style.display='flex';};im.src=p.thumb;}
          wrap.style.display=p.thumb?'block':'none';ph2.style.display=p.thumb?'none':'flex';
          cap.textContent=p.name+'  ('+[...p.aliases].join('، ')+')'+(p.counted?' — '+p.videoCount+(p.moreVideos?'+':'')+' فيديو':'');
        };
        const performers=new Map(), excludedAccounts=new Set();let done=0,failed=0,lastErr='';
        const cacheKey='rt-collect-v2:'+names.map(normName).sort().join('|');
        try{const cached=JSON.parse(localStorage.getItem(cacheKey)||'[]');
          cached.forEach(p=>{if(!(p.existing||p.videoCount>0))return;const rec={name:p.name,thumb:p.thumb||'',sheet:p.sheet,videoCount:p.videoCount,moreVideos:!!p.moreVideos,counted:!!p.counted,existing:true,aliases:new Set(p.aliases||[])};performers.set(normName(p.name),rec);renderCard(rec);});}catch(e){}
        // Only accounts verified to exist on the site render as
        // image cards, progressively as each one is counted.
        const seedEls=new Map();
        const queue=[...names].sort((a,b)=>normName(a).localeCompare(normName(b)));
        const worker=async()=>{
          let firstName=true;
          while(queue.length){
            const name=queue.shift();
            if(!firstName)await new Promise(r=>setTimeout(r,700));
            firstName=false;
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
              const found=[...local.values()]
                .sort((x,y)=>y.score-x.score||x.name.localeCompare(y.name)).slice(0,4)
                .filter(x=>performers.has(normName(x.name))||performers.size<40)
                .map(x=>{
                  const nl=normName(x.name);
                  if(!performers.has(nl))performers.set(nl,{name:x.name,thumb:x.thumb||'',sheet:x.thumb?x.sheet!==false:false,aliases:new Set()});
                  const rec0=performers.get(nl);rec0.aliases.add(name);rec0.existing=true;
                  if(x.thumb&&!rec0.thumb)rec0.thumb=x.thumb;
                  renderCard(rec0);
                  return x.name;
                });
              let countFailed=false;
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
                  if(rec){rec.videoCount=seen.size;rec.moreVideos=seen.size>=36&&!!ld.querySelector('a[href*="page:2"],a[href*="/page/2"],a[rel="next"]');
                    if(!bestThumb){const og=ld.querySelector('meta[property="og:image"],meta[name="twitter:image"]');const os=og&&abs(og.getAttribute('content'));if(os&&!/recu-og|logo/i.test(os))bestThumb=os;}
                    if(!bestThumb)bestThumb=thumbOf(ld.body||ld.documentElement);
                    if(bestThumb){rec.thumb=bestThumb;rec.sheet=!/recu-og|og:image/i.test(bestThumb);}rec.counted=true;renderCard(rec);}
                }catch(e){countFailed=true;lastErr=String(e&&e.message||e);}
              }
              const seed=seedEls.get(normName(name));
              if(seed&&!countFailed){seed.remove();seedEls.delete(normName(name));}
              else if(seed){seed.style.opacity='1';const cap=seed.querySelector('.rt-cap');if(cap)cap.textContent=name+' — ⚠ ما اتحققش، الموقع رفض الطلب ('+lastErr+')';}
            }catch(e){failed++;lastErr=String(e&&e.message||e);
              const seed=seedEls.get(normName(name));
              if(seed){seed.style.opacity='1';const cap=seed.querySelector('.rt-cap');if(cap)cap.textContent=name+' — ⚠ ما اتحققش، الموقع رفض الطلب ('+lastErr+')';}}
            done++;btn.textContent='بيجمع… '+done+'/'+names.length;
            prog.textContent='اتفحص '+done+'/'+names.length+' اسم — لقينا '+visibleCount()+' حساب'+(failed?' — فشل '+failed+' طلب'+(lastErr?' (آخر خطأ: '+lastErr+')':''):'');
          }
        };
        await worker();
        try{localStorage.setItem(cacheKey,JSON.stringify([...performers.values()].filter(p=>p.existing||p.videoCount>0).map(p=>({name:p.name,thumb:p.thumb,sheet:p.sheet,videoCount:p.videoCount,moreVideos:!!p.moreVideos,counted:!!p.counted,existing:true,aliases:[...p.aliases]}))));}catch(e){}
        [...performers.values()].filter(p=>p.existing||p.videoCount>0).sort((a,b)=>a.name.localeCompare(b.name))
          .forEach(p=>{renderCard(p);const el=cardEls.get(normName(p.name));if(el)grid.appendChild(el);});
        seedEls.forEach(el=>grid.appendChild(el));
        prog.textContent='خلص: '+visibleCount()+' حساب موجود في الموقع من '+names.length+' اسم'+(failed?' — فشل '+failed+' طلب'+(lastErr?' (آخر خطأ: '+lastErr+')':''):'');
        if(!visibleCount()){empty.textContent=failed?'البحث في الموقع اتحجب، ما قدرناش نتحقق من الأسماء.':'ما لقيناش حسابات موجودة في الموقع للأسماء دي.';panel.appendChild(empty);}
        btn.disabled=false;btn.textContent='اجمع كل أسمائها وحساباتها';
      };

      const collectInPage=async btn=>{
        if(btn.disabled)return;
        btn.disabled=true;btn.textContent='بيفتح باقي النتائج…';
        if(/^\/models\//.test(location.pathname)&&!location.hash){const first=[...document.querySelectorAll('a,img,div')].find(e=>e.getClientRects().length&&e.querySelector&&e.querySelector('img'));if(first)first.click();location.hash='1';await new Promise(r=>setTimeout(r,2500));}
        // Expand Show more so collect covers extra results too.
        for(let i=0;i<10;i++){
          const more=[...document.querySelectorAll('button,a,div,span')].find(e=>/^▶?\s*Show more results$/i.test((e.textContent||'').trim())&&e.getClientRects().length);
          if(!more)break;
          more.click();
          await new Promise(r=>setTimeout(r,900));
        }
        const picked=resultCandidates();
        const names=picked.names;
        if(!names.length){collect(btn);return;}
        if(panel)panel.remove();
        panel=document.createElement('div');
        panel.style.cssText='position:fixed;top:10px;right:10px;width:min(640px,96vw);max-height:96vh;overflow-y:auto;z-index:2147483646;background:#0d0d0d;border:1px solid #ffb300;border-radius:10px;padding:16px;box-sizing:border-box;color:#eee;font:14px system-ui;box-shadow:0 10px 35px rgba(0,0,0,.85)';
        const head=document.createElement('div');head.style.cssText='display:flex;align-items:center;gap:8px;margin-bottom:8px';
        const title=document.createElement('b');title.textContent='كل أسمائها وحساباتها v'+RT_VERSION;title.style.color='#ffb300';
        const close=document.createElement('button');close.textContent='✕';close.style.cssText='margin-inline-start:auto;background:none;border:0;color:#eee;cursor:pointer;font-size:16px';
        head.append(title,close);panel.appendChild(head);
        const prog=document.createElement('div');prog.textContent='بدوّر بكل الأسماء: '+names.join('، ');panel.appendChild(prog);
        const note=document.createElement('div');note.style.cssText='margin-top:8px;color:#ffb300;display:none';panel.appendChild(note);
        const openBtn=document.createElement('button');openBtn.type='button';openBtn.textContent='افتح تاب الموقع عشان يبحث';
        openBtn.style.cssText='display:none;margin-top:8px;background:#ffb300;color:#111;border:0;border-radius:8px;padding:10px 14px;font:700 14px system-ui;cursor:pointer';
        openBtn.onclick=()=>{window.open(ORIGIN+'/','_blank');note.textContent='سيب تاب الموقع مفتوح وارجع هنا، النتائج هتظهر في الكارت ده.';openBtn.style.display='none';};
        panel.appendChild(openBtn);
        const ph=document.createElement('h3');ph.textContent='الحسابات';ph.style.cssText='color:#ffb300;margin:14px 0 6px';panel.appendChild(ph);
        const grid=document.createElement('div');grid.style.cssText='display:grid;grid-template-columns:repeat(3,1fr);gap:10px';panel.appendChild(grid);
        document.body.appendChild(panel);
        const gmSet=(k,v)=>{try{window.__rtGM&&window.__rtGM.set(k,v);}catch(e){}};
        const gmGet=k=>{try{return window.__rtGM&&window.__rtGM.get(k);}catch(e){return null;}};
        const id='job'+Date.now();
        let workerWin=null,workerViaBridge=false;
        if(Date.now()-Number(gmGet('rt-collect-heartbeat')||0)>6000){
          try{window.postMessage({__rtOpenTab:1,url:ORIGIN+'/'},'*');workerViaBridge=true;}catch(e){}
          if(!workerViaBridge){try{workerWin=window.open(ORIGIN+'/','_blank');if(workerWin){workerWin.blur();window.focus();}}catch(e){}}
        }
        const closeWorker=()=>{if(workerViaBridge){try{window.postMessage({__rtCloseTab:1},'*');}catch(e){}workerViaBridge=false;}
          if(workerWin&&!workerWin.closed)workerWin.close();};
        gmSet('rt-collect-job',JSON.stringify({id,names,ts:Date.now()}));
        btn.disabled=true;btn.textContent='بيجمع…';
        let stopped=false,started=Date.now();
        const closePanel=()=>{stopped=true;panel.remove();document.removeEventListener('mousedown',outsideClose,true);closeWorker();btn.disabled=false;btn.textContent='اجمع كل أسمائها وحساباتها';};
        const outsideClose=e=>{if(panel.isConnected&&!panel.contains(e.target)&&e.target!==btn)closePanel();};
        document.addEventListener('mousedown',outsideClose,true);
        close.onclick=closePanel;
        const renderRow=rec=>{
          let a=grid.querySelector('[data-name="'+CSS.escape(rec.name)+'"]');
          if(!a){
            a=document.createElement('a');a.dataset.name=rec.name;a.target='_blank';a.rel='noopener noreferrer';
            a.href=ORIGIN+'/performer/'+encodeURIComponent(rec.name)+'/likes';
            a.style.cssText='display:flex;flex-direction:column;direction:ltr;gap:6px;padding:6px;color:#eee;text-decoration:none;border:1px solid #222;border-radius:8px;font-size:14px;background:#141414';
            a.innerHTML='<div class="rt-wrap" style="position:relative;width:100%;height:118px;overflow:hidden;border-radius:5px;background:#222"><img loading="lazy" referrerpolicy="no-referrer" style="position:absolute;inset:0;width:400%;height:400%;max-width:none;object-fit:cover;object-position:0 0;display:block"></div><span class="rt-cap" style="word-break:break-word"></span>';
            grid.appendChild(a);
          }
          const im=a.querySelector('img'),cap=a.querySelector('.rt-cap');
          if(rec.thumb&&im.dataset.src!==rec.thumb){im.dataset.src=rec.thumb;im.src=rec.thumb;}
          cap.textContent=rec.name+'  ('+(rec.aliases||[]).join('، ')+')'+(rec.counted?' — '+rec.videoCount+(rec.moreVideos?'+':'')+' فيديو':'');
        };
        const timer=setInterval(()=>{
          if(stopped){clearInterval(timer);return;}
          note.style.display='none';openBtn.style.display='none';
          let res=null;try{res=JSON.parse(gmGet('rt-collect-result')||'null');}catch(e){}
          if(!res||res.id!==id)return;
          (res.rows||[]).forEach(renderRow);
          prog.textContent=res.finished
            ?'خلص: '+(res.rows||[]).length+' حساب موجود في الموقع من '+res.total+' اسم'+(res.failed?' — فشل '+res.failed+' طلب'+(res.lastErr?' (آخر خطأ: '+res.lastErr+')':''):'')
            :'اتفحص '+res.done+'/'+res.total+' اسم — لقينا '+(res.rows||[]).length+' حساب موجود في الموقع'+(res.failed?' — فشل '+res.failed+' طلب':'');
          if(res.finished){
            clearInterval(timer);
            closeWorker();
            if(!(res.rows||[]).length){const d=document.createElement('div');d.textContent='ما لقيناش حسابات موجودة في الموقع للأسماء دي.';grid.appendChild(d);}
            btn.disabled=false;btn.textContent='اجمع كل أسمائها وحساباتها';
          }
        },700);
      };
      const mount=()=>{
        if(!(/^\/(jobs|models)\//.test(location.pathname))||document.getElementById('rt-collect-all')||!document.body)return;
        const btn=document.createElement('button');btn.id='rt-collect-all';btn.type='button';
        btn.textContent='اجمع كل أسمائها وحساباتها';
        btn.style.cssText='position:fixed;right:16px;bottom:16px;z-index:2147483647;background:#ffb300;color:#111;border:0;border-radius:8px;padding:12px 16px;font:700 14px system-ui;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.6)';
        btn.onclick=()=>collectInPage(btn);document.body.appendChild(btn);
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
          const r=await fetch(url,{credentials:'same-origin',signal:AbortSignal.timeout(20000)}); if(!r.ok||seq!==suggestSeq)return;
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


  // Video actions: RecuDown + Last Recent + Camera, top-right over video AND bottom-right.
  (function(){
    if(window.top!==window.self||window.__recuActionsMerged)return;window.__recuActionsMerged=true;
    const isVideo=()=>/\/video\/[^/]+/.test(location.pathname)||new URLSearchParams(location.search).has('video');
    const performer=()=>{const a=location.pathname.replace(/^\/+|\/+$/g,'').split('/');if(a[0]==='performer'&&a[1])return decodeURIComponent(a[1]);if(a[1]==='video'&&a[0])return decodeURIComponent(a[0]);return'';};
    const fmt=sec=>{if(!Number.isFinite(sec)||sec<=0)return'';sec=Math.floor(sec);return[Math.floor(sec/3600),Math.floor(sec%3600/60),sec%60].map(v=>String(v).padStart(2,'0')).join(':');};
    const duration=()=>{const v=document.querySelector('video,iframe')||document.querySelector('h1');if(v&&Number.isFinite(v.duration)&&v.duration>0)return fmt(v.duration);for(const el of document.querySelectorAll('span,div,li,p,time')){if(el.children.length>2)continue;const t=(el.textContent||'').trim();const m=t.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/);if(m){const n=String(m[1]||0).padStart(2,'0')+':'+m[2].padStart(2,'0')+':'+m[3];if(n!=='00:00:00')return n;}}return'';};
    const toast=msg=>{let t=document.getElementById('recu-actions-toast');if(!t){t=document.createElement('div');t.id='recu-actions-toast';t.style.cssText='position:fixed;right:24px;bottom:150px;z-index:2147483647;padding:8px 14px;border-radius:8px;background:#111;color:#22c55e;border:1px solid #22c55e;font:600 13px system-ui;opacity:0;transition:opacity .16s;pointer-events:none';document.body.appendChild(t);}t.textContent=msg;t.style.opacity='1';clearTimeout(t._h);t._h=setTimeout(()=>t.style.opacity='0',2500);};
    const exactTitle=()=>{const m=document.querySelector('meta[property="og:title"]');const t=(m&&m.content||'').trim();if(t)return t;const h=document.querySelector('h1');return ((h&&h.textContent)||document.title||'').trim().replace(/\s+/g,' ');};
    const parseTime=s=>{s=String(s||'').trim();if(!s)return null;const m=s.match(/^(\d{1,2}):(\d{2}):(\d{2})$/);if(!m)return null;if(+m[2]>59||+m[3]>59)return null;return (+m[1])*3600+(+m[2])*60+(+m[3]);};const maskTime=v=>{let d=String(v||'').replace(/\D/g,'').replace(/^0+(?=\d)/,'');if(!d)return '';d=d.slice(-6).padStart(6,'0');let t=Math.min(359999,(+d.slice(0,2))*3600+(+d.slice(2,4))*60+(+d.slice(4,6)));return[Math.floor(t/3600),Math.floor(t%3600/60),t%60].map(x=>String(x).padStart(2,'0')).join(':');};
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
        const mk=(label,key)=>{const lab=document.createElement('span');lab.textContent=label;lab.style.cssText='color:#8FA3BF;font-size:13px';const inp=document.createElement('input');inp.value=rows[i][key];inp.style.cssText=inputCss;inp.autocomplete='off';inp.addEventListener('input',()=>{const masked=maskTime(inp.value);inp.value=masked;rows[i][key]=masked;box.querySelector('.rp-len').textContent=len();totals();validateRow();});inp.addEventListener('keydown',e=>e.stopPropagation());const now=document.createElement('button');now.textContent='Now';now.title='Use current player time';now.style.cssText='background:#1E2534;color:#B8C4D8;border:0;border-radius:8px;padding:9px 10px;cursor:pointer;font-size:12px';now.onclick=()=>{let best=null;const consider=v=>{if(v&&Number.isFinite(v.currentTime)&&(!best||v.currentTime>best.currentTime))best=v;};document.querySelectorAll('video').forEach(consider);document.querySelectorAll('iframe').forEach(f=>{try{f.contentDocument&&f.contentDocument.querySelectorAll('video').forEach(consider);}catch(e){}});const t=best?best.currentTime:0;rows[i][key]=t>0?fmt(Math.min(t,359999)):'00:00:00';inp.value=rows[i][key];box.querySelector('.rp-len').textContent=len();totals();validateRow();if(!(t>0))toast('المشغل واقف — اتملت 00:00:00');};line.append(lab,inp,now);};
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

  // Similar accounts panel + video-page cleanup (4.8.0).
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

    // --- Hide blocks under the video (video page only) ---
    const PROTECT='video,iframe,ins,header,nav,main,#rt-similar,[id^="recu-actions"]';
    const hideBlock=(start,content)=>{
      const v=document.querySelector('video');
      if(!v||!(v.compareDocumentPosition(start)&Node.DOCUMENT_POSITION_FOLLOWING))return;
      let el=start;
      while(el.parentElement&&el.parentElement!==document.body&&!(content&&(el.matches(content)||el.querySelector(content)))){
        const p=el.parentElement;
        if(p.matches('main,header,nav')||p.querySelector('video,iframe'))break;
        el=p;
      }
      if(el.matches('main,header,nav')||el.querySelector('video,iframe'))return;
      el.style.setProperty('display','none','important');
    };
    const clean=()=>{
      // Comment box is hidden here; every tab/section below the video
      // (Recordings, Recommended, Clips, Similar, Comments) is
      // hideBelowVideo's job.
      document.querySelectorAll('textarea').forEach(e=>{
        const t=(e.placeholder||'').toLowerCase();
        if(/comment/.test(t)){e.style.setProperty('display','none','important');}
      });
    };
    // Video page only: hide every tab and section below the player --
    // the performer's Recordings, Recommended, Clips, Similar and
    // Comments, including their tab buttons/links and tab panels.
    // The player, title/actions and this script's own UI (download
    // panel, Similar panel/buttons) are never hidden: ancestors that
    // contain them stop the climb, so a whole page column is safe.
    const hideBelowVideo=()=>{
      if(!isVideo||!document.body)return;
      const own='#rt-similar,#recu-panel,#rt-collect-all,#rt-suggest,[id^="recu-actions"],.recu-down-btn,.recu-similar-btn,.recu-last-btn,.recu-cam-btn';
      const norm=e=>(e&&e.textContent||'').replace(/\s+/g,' ').trim();
      const labelText=e=>norm(e).replace(/\s*(see all|show more|show all|view all)\s*$/i,'').replace(/\s*[\[(]?\d+[\])]?\s*$/,'').replace(/^[^A-Za-z]+|[^A-Za-z]+$/g,'').trim();
      const labelRe=/^(?:comments?|recommended(?: recordings| videos| for you)?|similar(?: recordings| videos)?|related(?: recordings| videos)?|more (?:recordings|videos)(?: from .+)?|more from .+|.+['\u2019]s (?:recordings|clips|videos|playlists)|recordings|clips|videos|playing now|live now|playlists?(?: with this video)?|up next|watch next|you may also like)$/i;
      const isLabel=e=>!!e&&e.children.length<=3&&labelText(e).length<=80&&labelRe.test(labelText(e));
      const area=e=>{const r=e.getBoundingClientRect();return r.width*r.height;};
      const mainPlayer=[...document.querySelectorAll('video')]
        .filter(v=>!v.closest('a[href*="/video/"]'))
        .sort((a,b)=>area(b)-area(a))[0]||null;
      const playerFrame=mainPlayer?null:[...document.querySelectorAll('iframe')]
        .sort((a,b)=>area(b)-area(a))[0]||null;
      const anchor=mainPlayer||playerFrame;
      const hasActions=e=>[...e.querySelectorAll('a,button')].some(x=>/^(favorite|bookmark|share|report|add to playlist)$/i.test(norm(x)));
      // HARD GUARD (4.9.45, after 4.9.44 blanked the page): never run
      // cleanup on a partial DOM. Without a laid-out player (height
      // and width > 0) and the title/actions row present, afterPlayer
      // cannot be trusted and a climb can hide an ancestor that the
      // parser later fills with the whole page. The 700ms interval
      // retries until the page is really there; a visible remnant
      // for a few hundred ms beats a black page.
      if(!anchor)return;
      const anchorRect=anchor.getBoundingClientRect();
      if(anchorRect.height<=0||anchorRect.width<=0)return;
      if(!document.querySelector('h1')&&!hasActions(document.body))return;
      const afterPlayer=e=>!!(anchor.compareDocumentPosition(e)&Node.DOCUMENT_POSITION_FOLLOWING);
      // Spatial guard: only elements at/below the player's bottom
      // edge (height-0 inactive tab panels allowed) may hide.
      const belowPlayer=e=>{const r=e.getBoundingClientRect();
        return r.height===0||r.top>=anchorRect.bottom-8;};
      // Central hide guard: whatever a pass concluded, never hide
      // the page skeleton or anything containing the player, title,
      // header/footer/nav or this script's own UI.
      const hide=e=>{
        if(!e||!e.style||e===document.body||e===document.documentElement)return;
        if(e.matches('main,header,footer,nav'))return;
        if(e.contains(anchor))return;
        if(e.querySelector&&e.querySelector('h1,header,footer,nav,'+own))return;
        e.style.setProperty('display','none','important');
      };
      // Sign in / Create account (header, logged out) must never be
      // hidden by cleanup; logged in, the site replaces them with the
      // account menu itself. Only header-zone containers are protected
      // so a comments sign-in prompt below the video still hides.
      const hasAuth=e=>[...e.querySelectorAll('a,button')].some(x=>{
        const h=x.getAttribute&&x.getAttribute('href')||'';
        return /\/account\/(signin|signup)/i.test(h)||/^(sign in|create account)$/i.test(norm(x));});
      const anchorTop=anchorRect.top;
      const authZone=e=>hasAuth(e)&&e.getBoundingClientRect().top<anchorTop+4;
      // Only the MAIN player (not card-preview videos), the player frame,
      // the h1 title, site actions, header/footer/nav or this script's
      // own UI make a container unsafe. In 4.9.37 any <video>/<iframe>
      // descendant did, so card rows (preview videos / embedded frames)
      // and the comments block were never reached.
      const unsafe=e=>!e||e===document.body||e.matches('main,header,footer')
        ||(mainPlayer&&e.contains(mainPlayer))||(playerFrame&&e.contains(playerFrame))
        ||!!e.querySelector('h1,header,footer,nav')||!!e.querySelector(own)||hasActions(e)||authZone(e);
      // Red promo banner (header_banner / membership offer / Ultimate
      // wording): hide only the banner branch, never a container that
      // also holds sign-in, search, logo or nav.
      document.querySelectorAll('a').forEach(e=>{
        if(e.closest(own)||e.children.length>3)return;
        const href=e.getAttribute&&e.getAttribute('href')||'';
        const t=norm(e);
        const isPromo=/header_banner|\/account\/membership\/offer\//i.test(href)
          ||(t.length<=90&&/jingle your bells|give yourself the ultimate|buy (a )?year of ultimate|ultimate gift/i.test(t));
        if(!isPromo)return;
        let el=e;
        for(let i=0;i<4&&el.parentElement&&el.parentElement!==document.body;i++){
          const parent=el.parentElement;
          if(parent.matches('header,nav,footer,main')||hasAuth(parent)
            ||parent.querySelector('input,nav,h1')||hasActions(parent))break;
          if(norm(parent).length>160||parent.getBoundingClientRect().height>200)break;
          el=parent;
        }
        if(!hasAuth(el))hide(el);
      });
      const labels=[...document.querySelectorAll('h1,h2,h3,h4,h5,a,button,[role="tab"],li,div,span,p')]
        .filter(e=>isLabel(e)&&afterPlayer(e)&&belowPlayer(e)&&!e.closest('header,'+own));
      const roots=labels.filter(e=>!labels.some(o=>o!==e&&o.contains(e)));
      for(const label of roots){
        const control=label.closest('a,button,[role="tab"],li');
        // Tab panel named by the tab (aria-controls / data-* / #hash).
        const refs=[];
        [label,control].filter(Boolean).forEach(e=>{
          ['aria-controls','data-target','data-tab','data-panel'].forEach(a=>{
            const v=e.getAttribute&&e.getAttribute(a);if(v)refs.push(v.replace(/^#/,''));
          });
          const href=e.getAttribute&&e.getAttribute('href');
          if(href&&href.charAt(0)==='#'&&href.length>1)refs.push(href.slice(1));
        });
        refs.forEach(id=>{const panelEl=document.getElementById(id);
          if(panelEl&&afterPlayer(panelEl)&&!unsafe(panelEl))hide(panelEl);});
        if(control){
          hide(control);
          // Whole tab bar when every tab in it is a below-video tab.
          let bar=control.parentElement;
          for(let i=0;bar&&i<2;i++,bar=bar.parentElement){
            const texts=[...bar.querySelectorAll('a,button,[role="tab"],li')].map(labelText).filter(Boolean);
            if(texts.length>=2&&texts.every(t=>labelRe.test(t))&&!unsafe(bar)){hide(bar);break;}
          }
        }
        // Section container: climb while the ancestor is clearly a
        // below-video section (video cards, comment box, several
        // below-video labels, or just a wrapper around the label).
        let el=label;
        while(el.parentElement&&el.parentElement!==document.body){
          const parent=el.parentElement;
          if(unsafe(parent))break;
          const links=parent.querySelectorAll('a[href*="/video/"]').length;
          const kinds=new Set(roots.filter(r=>parent.contains(r))
            .map(r=>labelText(r).toLowerCase().replace(/^.+['\u2019]s /,'')));
          if(!links&&!parent.querySelector('textarea')&&kinds.size<2&&norm(parent)!==norm(label))break;
          el=parent;
        }
        if(el!==label&&!unsafe(el)){hide(el);continue;}
        // Heading and its content are siblings: hide the heading and
        // following siblings up to the next below-video section.
        hide(label);
        let next=label.nextElementSibling,guard=0;
        while(next&&guard++<16&&!next.matches('footer,header')&&!unsafe(next)){
          const sibling=next;next=next.nextElementSibling;
          hide(sibling);
        }
      }
      // Tab panels identifiable only by id/class (e.g. inactive tabs
      // whose heading is not rendered). Containers only, never the
      // player/title/actions/script UI (unsafe + own guards).
      document.querySelectorAll('[id*="recordings" i],[class*="recordings" i],[id*="recommended" i],[class*="recommended" i],[id*="clips" i],[class*="clips" i],[id*="similar" i],[class*="similar" i],[id*="comments" i],[class*="comments" i],[id*="playlist" i],[class*="playlist" i],[id*="playing" i],[class*="playing" i],[id*="related" i],[class*="related" i]')
        .forEach(e=>{
          if(e.matches('a,button,li')||e.closest('header,'+own))return;
          if(afterPlayer(e)&&belowPlayer(e)&&!unsafe(e))hide(e);
        });
      // Card rows/carousels whose heading was hidden but whose cards
      // stayed (heading and row are separate branches): hide the
      // widest safe container holding 2+ distinct video cards below
      // the player. Unsafe (player/iframe/h1/site actions/script UI)
      // and header/footer/nav descendants stop the climb, so the
      // player, title/actions and download panel are never hidden;
      // smaller safe rows inside an unsafe column still hide alone.
      const byAncestor=new Map();
      document.querySelectorAll('a[href*="/video/"]').forEach(a=>{
        if(!afterPlayer(a)||a.closest('header,footer,'+own))return;
        if(mainPlayer&&a.contains(mainPlayer))return;
        const href=a.getAttribute('href');
        for(let el=a.parentElement;el&&el!==document.body;el=el.parentElement){
          let set=byAncestor.get(el);if(!set){set=new Set();byAncestor.set(el,set);}
          set.add(href);
        }
      });
      const rows=[...byAncestor.entries()]
        .filter(([el,set])=>set.size>=2&&afterPlayer(el)&&belowPlayer(el)&&!unsafe(el)&&!el.querySelector('header,footer,nav'))
        .map(([el])=>el);
      rows.filter(el=>!rows.some(o=>o!==el&&o.contains(el))).forEach(hide);
      // Per-card fallback: even if a row container is unsafe (site
      // actions/footer inside it), hide each card's own wrapper (the
      // widest ancestor holding only this one video link), so no card
      // row can stay visible. The current video's own link is kept.
      const currentId=(location.pathname.match(/\/video\/([^/]+)/)||[])[1]||'';
      document.querySelectorAll('a[href*="/video/"],a[href*="/playlist/"]').forEach(a=>{
        if(!afterPlayer(a)||!belowPlayer(a)||a.closest('header,footer,'+own))return;
        if(mainPlayer&&a.contains(mainPlayer))return;
        if(currentId&&(a.getAttribute('href')||'').includes('/video/'+currentId)
          &&!(anchor&&a.getBoundingClientRect().top>=anchor.getBoundingClientRect().bottom-8))return;
        let el=a;
        for(let i=0;i<4&&el.parentElement&&el.parentElement!==document.body;i++){
          const parent=el.parentElement;
          if(unsafe(parent))break;
          const hrefs=new Set([...parent.querySelectorAll('a[href*="/video/"]')]
            .map(x=>x.getAttribute('href')));
          if(hrefs.size!==1)break;
          el=parent;
        }
        hide(el);
      });
      // Comments block: any comment textarea (whatever its placeholder)
      // or "no comments yet" text below the player, with its container.
      const hideCommentBlock=seed=>{
        let el=seed;
        for(let i=0;i<6&&el.parentElement&&el.parentElement!==document.body;i++){
          const parent=el.parentElement;
          if(unsafe(parent)||parent.querySelector('a[href*="/video/"]'))break;
          if(norm(parent).length>20000)break;
          el=parent;
        }
        if(!unsafe(el))hide(el);
      };
      document.querySelectorAll('textarea').forEach(e=>{
        if(afterPlayer(e)&&!e.closest(own))hideCommentBlock(e);
      });
      document.querySelectorAll('div,span,p').forEach(e=>{
        if(e.children.length>2||!afterPlayer(e)||e.closest('header,footer,'+own))return;
        const t=norm(e);
        if(t.length<=120&&/no comments|be the first to comment|leave a comment|write a comment/i.test(t))hideCommentBlock(e);
      });
      // Embedded sections below the player (comments/recommended in an
      // iframe are unreachable by selectors): hide every iframe after
      // the player that is not the player frame itself.
      if(anchor)document.querySelectorAll('iframe').forEach(f=>{
        if(f!==playerFrame&&afterPlayer(f)&&!f.closest(own))hide(f);
      });
      // Orphan "See all" / "Show more" links and carousel arrows left
      // behind by the hidden sections. Player controls (inside or
      // beside the player element) and script UI are never touched.
      document.querySelectorAll('a,button,div,span,[role="button"]').forEach(e=>{
        if(!afterPlayer(e)||!belowPlayer(e)||e.closest('header,footer,'+own))return;
        if(e.querySelector('a[href*="/video/"]'))return;
        if(mainPlayer&&e.contains(mainPlayer))return;
        const t=norm(e);
        const isSee=t.length<=30&&/^(see all|show more|view all|load more|show all|view more)\b/i.test(t)&&e.children.length<=2;
        const isArrow=(t.length<=3&&/^[\u2039\u203a\u00ab\u00bb\u2190\u2192<>\uF000-\uF8FF]+$/.test(t))
          ||(e.children.length<=2&&e.matches('[class*="arrow" i],[class*="prev" i],[class*="next" i],[aria-label*="previous" i],[aria-label*="next" i]'));
        if(!isSee&&!isArrow)return;
        let inPlayer=false;
        for(let p=e,i=0;p&&i<5;i++,p=p.parentElement){
          if(mainPlayer&&p.contains&&p.contains(mainPlayer)){inPlayer=true;break;}
          if(playerFrame&&p.contains&&p.contains(playerFrame)){inPlayer=true;break;}
        }
        if(inPlayer)return;
        hide(e);
        const w=e.parentElement;
        if(w&&!unsafe(w)&&norm(w).length<=40&&!w.querySelector('a[href*="/video/"]'))hide(w);
      });
      // Remnant sweep: live v4.9.38 hid headings/See all/comments but
      // card rows stayed as bare texts with large black gaps and two
      // carousel arrows. The card link/wrapper was hidden while its
      // title/meta siblings and the fixed-height carousel containers
      // stayed, and the arrows are icon (svg) buttons the text/class
      // pass above could not prove. Spatially-below-the-player is the
      // guard here: player overlay controls sit above the player's
      // bottom edge, so they are never touched, and title/actions,
      // footer and script UI stay protected by unsafe/own/title-zone.
      if(anchor){
        const aRect=anchor.getBoundingClientRect();
        const below=e=>{const r=e.getBoundingClientRect();
          return r.height>0&&r.top>=aRect.bottom-8
            &&getComputedStyle(e).position!=='fixed';};
        const shownCache=new Map();
        const shown=e=>{
          if(shownCache.has(e))return shownCache.get(e);
          let ok=true;
          for(let p=e;p&&p!==document.body;p=p.parentElement){
            const s=getComputedStyle(p);
            if(s.display==='none'||s.visibility==='hidden'){ok=false;break;}
          }
          shownCache.set(e,ok);return ok;
        };
        const safe=e=>afterPlayer(e)&&!e.closest('header,footer,nav,'+own)&&!unsafe(e);
        // Carousel arrows below the player (icon buttons included).
        document.querySelectorAll('a,button,div,span,[role="button"]').forEach(e=>{
          if(!below(e)||!safe(e)||!shown(e))return;
          const r=e.getBoundingClientRect();
          if(r.width>80||r.height>80)return;
          if(e.querySelector('a[href*="/video/"],textarea'))return;
          const hint=String(e.className&&e.className.baseVal!==undefined
            ?e.className.baseVal:(e.className||''))
            +' '+(e.getAttribute&&e.getAttribute('aria-label')||'');
          const t=norm(e);
          const isArrow=/arrow|chevron|carousel|swiper|slick/i.test(hint)
            ||((r.width<=64&&r.height<=64)&&/\b(prev|previous|next)\b/i.test(hint))
            ||(t.length<=3&&/^[\u2039\u203a\u00ab\u00bb\u2190\u2192<>\uF000-\uF8FF]+$/.test(t));
          if(isArrow)hide(e);
        });
        // Bare card texts (title/meta siblings of a hidden card link,
        // or duration/views/age meta lines) below the player. The
        // title/actions zone (h1 or site actions nearby, no card
        // links) is never touched.
        const metaRe=/\b\d{1,2}:\d{2}(?::\d{2})?\b|\bviews?\b|\bago\b|bookmarks?|\b\d{4}-\d{2}-\d{2}\b|playing now|playlists?/i;
        document.querySelectorAll('div,span,p,li,a,h2,h3,h4,h5,button,article,section').forEach(e=>{
          if(e.children.length>4||e.matches('a[href*="/video/"]'))return;
          if(!below(e)||!safe(e)||!shown(e))return;
          const t=norm(e);
          if(!t||t.length>200)return;
          if(/^(favorite|bookmark|share|report|add to playlist|download)$/i.test(t))return;
          let nearHiddenCard=false,titleZone=false;
          for(let p=e.parentElement,i=0;p&&i<6;i++,p=p.parentElement){
            const vids=[...p.querySelectorAll('a[href*="/video/"]')];
            if(vids.some(x=>!shown(x)))nearHiddenCard=true;
            if(!vids.length&&(p.querySelector('h1')||hasActions(p)))titleZone=true;
          }
          if(titleZone&&!nearHiddenCard)return;
          if(nearHiddenCard||(t.length<=80&&metaRe.test(t)))hide(e);
        });
        // Final sweep: anything link-bearing below the title/actions
        // row (carousels, Playing now, playlists, similar rows and
        // their arrows/name/meta remnants) hides as one root. The
        // player, title, actions, meta line (no links), header/auth
        // and script UI are above the cutoff or protected.
        let actionsBottom=aRect.bottom;
        document.querySelectorAll('a,button,h1').forEach(x=>{
          if(x.closest(own))return;
          if(/^(favorite|bookmark|share|report|add to playlist|download|cut video|subscribe)$/i.test(norm(x).replace(/^[^A-Za-z]+/,''))||x.tagName==='H1'){
            const r=x.getBoundingClientRect();
            if(r.height>0&&r.top>=aRect.top)actionsBottom=Math.max(actionsBottom,r.bottom);
          }});
        const sweepRoots=new Set();
        document.querySelectorAll('a[href*="/video/"],a[href*="/playlist/"],a[href*="/performer/"]').forEach(a=>{
          if(a.closest('header,footer,nav,'+own))return;
          const r=a.getBoundingClientRect();
          if(r.height===0||r.top<actionsBottom-4)return;
          let el=a;
          for(let i=0;i<8&&el.parentElement&&el.parentElement!==document.body;i++){
            const parent=el.parentElement;
            if(unsafe(parent)||parent.querySelector('h1,header,footer,nav'))break;
            const pr=parent.getBoundingClientRect();
            if(pr.top<actionsBottom-4||pr.height>4000)break;
            if(norm(parent).length>20000)break;
            if(parent.querySelectorAll('a[href*="/video/"],a[href*="/playlist/"],a[href*="/performer/"]').length>60)break;
            el=parent;
          }
          if(el!==a||r.top>=actionsBottom-4)sweepRoots.add(el);
        });
        [...sweepRoots].filter(el=>![...sweepRoots].some(o=>o!==el&&o.contains(el))).forEach(hide);
        document.querySelectorAll('a,button,[role="button"]').forEach(e=>{
          if(e.closest('header,footer,nav,'+own))return;
          const r=e.getBoundingClientRect();
          if(r.height===0||r.top<actionsBottom-4||r.width>90||r.height>90)return;
          const t=norm(e);
          if(t.length<=3&&/^[\u2039\u203a\u00ab\u00bb\u2190\u2192<>\uF000-\uF8FF\s]+$/.test(t))hide(e);
        });
        // Collapse the empty black gaps: containers below the player
        // with height but no visible media/link/button/field and no
        // visible text (their cards/texts/arrows are hidden above).
        // Repeated so parents left empty collapse too. Containers
        // holding the title/actions/footer/script UI are unsafe and
        // skipped; their inner gaps still collapse on their own.
        const meaningful=e=>[...e.querySelectorAll('img,video,iframe,a,button,textarea,input,select')]
          .some(x=>{if(!shown(x)||x.getBoundingClientRect().width===0
              ||x.getBoundingClientRect().height===0)return false;
            const t=norm(x);
            return !/^(see all|show more|show all|view all|view more|load more)$/i.test(t)
              &&!(t.length<=3&&/^[\u2039\u203a\u00ab\u00bb\u2190\u2192<>\uF000-\uF8FF\s]+$/.test(t));});
        const visibleText=e=>[...e.childNodes]
            .some(n=>n.nodeType===3&&n.textContent.trim())
          ||[...e.querySelectorAll('div,span,p,li,a,button,h1,h2,h3,h4,h5')]
            .some(x=>x.children.length===0&&shown(x)&&norm(x));
        for(let pass=0;pass<3;pass++){
          const gaps=[...document.querySelectorAll('div,section,ul,li,span,article,aside,form')]
            .filter(e=>below(e)&&safe(e)&&shown(e)
              &&e.getBoundingClientRect().height>=8
              &&!meaningful(e)&&!visibleText(e));
          if(!gaps.length)break;
          gaps.forEach(hide);
          shownCache.clear();
        }
      }
    };
    // Performer page: hide the "<name>'s Clips" section entirely
    // (heading, clip cards and its See all). Download panel untouched.
    const hideClips=()=>{
      if(document.readyState==='loading')return;
      document.querySelectorAll('h1,h2,h3,h4,h5,div,span,p').forEach(h=>{
        if(h.children.length>2)return;
        const t=(h.textContent||'').replace(/\s+/g,' ').trim();
        if(t.length>60||!/['\u2019]s Clips$/i.test(t))return;
        let el=h;
        while(el.parentElement&&el.parentElement!==document.body){
          const p=el.parentElement;
          if(p.matches('main,header,nav,footer'))break;
          if(p.querySelector('video,iframe,h1,header,nav,footer,input'))break;
          if(p.querySelectorAll('a[href*="/video/"]').length>8)break;
          const heads=[...p.querySelectorAll('h1,h2,h3,h4,h5')].filter(x=>!/['\u2019]s Clips$/i.test((x.textContent||'').trim()));
          if(heads.length)break;
          el=p;
        }
        const hide=e=>{if(e)e.style.setProperty('display','none','important');};
        // Orphan "See all" directly before/after the section.
        [el.previousElementSibling,el.nextElementSibling,h.previousElementSibling,h.nextElementSibling].forEach(sib=>{
          if(sib&&/^see all$/i.test((sib.textContent||'').replace(/\s+/g,' ').trim()))hide(sib);
        });
        hide(el);
        if(el===h){let n=h.nextElementSibling;let guard=0;
          while(n&&guard++<4&&!/^H[1-5]$/.test(n.tagName)&&!n.matches('footer,header,nav')){
            if(n.querySelectorAll&&n.querySelectorAll('a[href*="/video/"]').length>8)break;
            const next=n.nextElementSibling;hide(n);n=next;
          }}
      });
    };
    const tick=()=>{
      if(!document.body)return;
      // 4.9.45: no cleanup while the parser is still building the
      // page (4.9.44's immediate tick hid ancestors that later
      // contained the whole page -> black screen). Interval retries.
      if(document.readyState==='loading')return;
      hideClips();
      if(isVideo){
        const sec=sectionOf(document);
        if(sec){
          sec.dataset.rtSimilarSrc='1';addFrom(sec);followLinks(sec);
          // JS "Show more" buttons only (links are fetched, never clicked).
          const more=[...sec.querySelectorAll('button,a,div,span')].find(b=>/^\W*show more\b/i.test((b.textContent||'').trim())&&!b.children.length&&
            (!b.closest('a[href]')||/^(#|javascript:)/i.test(b.closest('a[href]').getAttribute('href'))));
          if(more&&clicks<15&&Date.now()-lastClick>1200&&getComputedStyle(more).display!=='none'){clicks++;lastClick=Date.now();more.click();}
          sec.style.setProperty('display','none','important');
        }
        clean();hideBelowVideo();if(state==='idle')loadForList();
      }else if(state==='idle'){
        loadForList(); // count on the button before the first click
      }
      render();
    };
    setInterval(tick,700);
  })();

})();
