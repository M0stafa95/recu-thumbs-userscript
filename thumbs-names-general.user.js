// ==UserScript==
// @name         Thumbs + Names (General)
// @namespace    mostafa.thumbs-names
// @version      4.9.102
// @description  Buttons + performer cards: RecuDown panel (docks), Similar, Last Recent, Camera; performers index cards (most-viewed thumb, Female+Couple filter).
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
// @connect      camwhores.tv
// @connect      www.camwhores.tv
// @connect      mediafront.net
// @connect      mmcdn.com
// @connect      raw.githubusercontent.com
// @connect      127.0.0.1
// @connect      *
// ==/UserScript==

(function () {
  'use strict';
  const RT_VERSION='4.9.102';
  const IS_CAMGIRL = /(^|\.)camgirlfinder\.net$/i.test(location.hostname);
  const IS_RECU = /(^|\.)(recu\.me|recutrans\.me)$/i.test(location.hostname);
  const IS_CAMWH = /(^|\.)camwhores\.tv$/i.test(location.hostname);
  const sleep = ms => new Promise(r => setTimeout(r, ms)); // before CamGirl: waitFor uses it (TDZ broke upload/search)
  // Cloudflare periodic check (Mostafa 2026-12-27: collect kept
  // finishing short, 5 names lost to http 403): a blocked reply is
  // "not checked yet", never "account does not exist". Detection
  // covers block statuses and challenge pages served with a
  // success-looking status. We never solve the check ourselves;
  // collect pauses, he solves it in the site tab, then only the
  // unchecked names are retried.
  const RT_CHALLENGE_RE=/just a moment|verify you are human|checking your browser|verifying your connection|establishing a secure connection|security check|attention required|challenges\.cloudflare\.com|cf-challenge|cdn-cgi\/challenge-platform/i;
  const rtIsBlocked=(status,text)=>status===403||status===429||status===503||RT_CHALLENGE_RE.test(String(text||'').slice(0,20000));
  const RT_MAX_RESUME=3;
  if (window.__thumbsNamesGeneral) return;
  window.__thumbsNamesGeneral = true;

  // CamWhores video search (Mostafa 2026-12-27: search the
  // CamGirlFinder result names ON camwhores.tv and show the VIDEOS,
  // it is a video site, not a names site). v4.9.93 fetched cross-
  // origin through the loader bridge and the site hung those
  // requests (live test: 1/35 names in ~3 minutes, network 0), so
  // v4.9.94 uses the proven collect pattern: a background worker tab
  // on camwhores.tv itself fetches same-origin and returns videos
  // through GM storage to the CamGirlFinder panel. No button or UI
  // is added on camwhores.tv; the worker only answers jobs.
  const CW_ORIGIN='https://www.camwhores.tv';
  const CW_MAX_PAGES=3;        // model pages per name
  const CW_MAX_PER_NAME=90;    // videos per name
  const CW_MAX_TOTAL=600;      // videos shown in the panel
  const CW_FETCH_MS=12000;     // first timeout per request
  const CW_FETCH_RETRY_MS=[20000,30000]; // longer timeouts on retry
  const CW_NAME_MS=90000;      // hard budget per name incl. retries
  const CW_MAX_AUTO_RESUME=3;  // worker restarts on stalled progress
  // Resume decision (Mostafa 2026-12-29: a run stopped at 5/13 names
  // still said done): done only when nothing remains; a stalled run
  // auto-resumes the remaining names a limited number of times,
  // then stops explicitly with a resume-remaining button.
  const cwResumeDecision=(remaining,early,autoResumes)=>
    !remaining?'done':early?'early-stop':
    autoResumes<CW_MAX_AUTO_RESUME?'auto-resume':'stopped';
  const cwNorm=n=>String(n||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const cwSim=(a,b)=>{a=cwNorm(a);b=cwNorm(b);if(!a||!b)return 0;if(a===b)return 1;
    let d=0;const m=Math.min(a.length,b.length);
    for(let i=0;i<m;i++)if(a[i]!==b[i])d++;
    return 1-(d+Math.abs(a.length-b.length))/Math.max(a.length,b.length);};
  const cwClose=(a,b)=>{const x=cwNorm(a),y=cwNorm(b);if(!x||!y)return false;if(x===y)return true;
    if(Math.min(x.length,y.length)>=5&&(x.includes(y)||y.includes(x))&&Math.abs(x.length-y.length)<=2)return true;
    return cwSim(x,y)>=0.70;};
  const cwAbs=u=>{u=String(u||'').trim().replace(/&amp;/g,'&');
    if(u.startsWith('//'))return 'https:'+u;
    if(u.startsWith('/'))return CW_ORIGIN+u;
    return u;
  };
  const cwText=s=>{return String(s||'').replace(/<[^>]+>/g,' ')
    .replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#0?39;|&apos;/g,"'")
    .replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&nbsp;/g,' ')
    .replace(/\s+/g,' ').trim();
  };
  const cwParseVideos=(html,name,requireMatch,expectedSlug)=>{
    // Drop page chrome and related/recommended rails: only the
    // listing itself may contribute videos.
    const h=String(html||'')
      .replace(/<header[\s\S]*?<\/header>/gi,' ')
      .replace(/<footer[\s\S]*?<\/footer>/gi,' ')
      .replace(/<nav[\s\S]*?<\/nav>/gi,' ')
      .replace(/<aside[\s\S]*?<\/aside>/gi,' ');
    const byId=new Map();
    const anchorRe=/<a\b([^>]*href=["']([^"']*\/videos\/(\d+)\/[^"']*)["'][^>]*)>([\s\S]*?)<\/a>/gi;
    let m;
    while((m=anchorRe.exec(h))){
      const attrs=m[1],url=cwAbs(m[2]),id=m[3],inner=m[4];
      const modelM=inner.match(/\/models\/([^/?#"']+)/);
      let modelSlug='';if(modelM){try{modelSlug=decodeURIComponent(modelM[1]);}catch(e){modelSlug=modelM[1];}}
      const titleAttr=(attrs.match(/\btitle=["']([^"']+)["']/i)||[])[1]||'';
      const titleTag=(inner.match(/<(?:strong|span|div)[^>]*class=["'][^"']*title[^"']*["'][^>]*>([\s\S]*?)<\/(?:strong|span|div)>/i)||[])[1]||'';
      const alt=(inner.match(/<img[^>]+alt=["']([^"']+)["']/i)||[])[1]||'';
      const slugTitle=(url.match(/\/videos\/\d+\/([^/?#]+)/)||[])[1]||'';
      let title=cwText(titleTag)||cwText(titleAttr)||cwText(alt);
      if(!title||/^\d{1,2}:\d{2}(:\d{2})?$/.test(title))
        title=cwText(slugTitle.replace(/[-_]+/g,' '));
      // Her name in the title/slug is proof enough (Mostafa
      // 2026-12-29: ameliaisme/Amelie7 showed zero panel videos
      // while site search listed theirs; their cards link to a
      // variant model slug, and dropping on that link alone lost
      // every video). A variant model link only rejects a card
      // whose title does not carry her name either, so the promo
      // row and other models' videos stay out.
      const nn=cwNorm(name);
      const nameInTitle=nn.length>=4&&cwNorm(title+' '+slugTitle).includes(nn);
      if(modelSlug&&!cwClose(modelSlug,expectedSlug||name)&&!nameInTitle)continue; // another model's video
      if(requireMatch&&!modelSlug&&!nameInTitle)continue; // not provably hers
      const imgUrls=[];
      for(const im of inner.matchAll(/<img\b([^>]*)>/gi)){
        for(const attr of ['data-original','data-src','data-lazy','src']){
          const v=(im[1].match(new RegExp(attr+'=["\']([^"\']+)["\']','i'))||[])[1];
          if(v)imgUrls.push(v);
        }
      }
      const thumb=cwAbs(imgUrls.find(u=>!/logo|placeholder|blank|avatar|sprite|icon|no[-_]?thumb/i.test(u))||'');
      const durM=inner.match(/class=["'][^"']*duration[^"']*["'][^>]*>\s*(\d{1,3}:\d{2}(?::\d{2})?)/i)||
        cwText(inner).match(/\b(\d{1,3}:\d{2}(?::\d{2})?)\b/);
      const prev=byId.get(id)||{id,url,title:'',thumb:'',duration:''};
      if(title&&title.length>prev.title.length)prev.title=title;
      if(thumb&&!prev.thumb)prev.thumb=thumb;
      if(durM&&!prev.duration)prev.duration=durM[1];
      byId.set(id,prev);
    }
    // No incomplete cards: a video needs a real thumb and title.
    return [...byId.values()].filter(v=>v.thumb&&v.title);
  };
  const cwMergeVideos=(list,into,sourceName,cap)=>{
    let truncated=false;
    for(const v of list){
      if(into.has(v.id))continue;
      if(into.size>=cap){truncated=true;break;}
      into.set(v.id,Object.assign({},v,{sourceName}));
    }
    return truncated;
  };
  const cwParseModel=(html,expected,status)=>{
    const h=String(html||'');
    if(status===404)return {state:'missing',videos:[]};
    const canon=(h.match(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i)||
      h.match(/<meta[^>]+property=["']og:url["'][^>]*content=["']([^"']+)["']/i)||[])[1]||'';
    const cm=canon.match(/\/models\/([^/?#]+)/);
    let slug=cm?cm[1]:'';
    try{slug=decodeURIComponent(slug);}catch(e){}
    const head=((h.match(/<title[^>]*>([\s\S]*?)<\/title>/i)||[])[1]||'')+' '+
      ((h.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)||[])[1]||'').replace(/<[^>]+>/g,' ');
    const exp=cwNorm(expected);
    const identity=(slug&&cwNorm(slug)===exp)||cwNorm(head).includes(exp);
    if(!identity)return {state:'missing',videos:[]};
    slug=slug||expected;
    const videos=cwParseVideos(h,expected,false,slug);
    const pageNums=[...h.matchAll(new RegExp('/models/'+slug.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'/(\\d+)(?:[/?#"\\\']|$)','g'))]
      .map(x=>parseInt(x[1],10)).filter(n=>n>1);
    const nextPage=pageNums.length?Math.min(...pageNums):0;
    if(!videos.length)return {state:'zero',slug,videos:[],nextPage};
    return {state:'found',slug,videos,nextPage};
  };
  const cwFindModelSlug=(html,name)=>{
    const junk=/^(camwhores|camgirlfinder|chaturbate|stripchat|bongacams|myfreecams|camsoda|livejasmin|flirt4free|streamate|imlive|xlovecam|jerkmate|models|videos|video|premium|login|signup|search|tags|categories|home|new|top|popular|upload|members|channels|playlists|albums|photos|live|cams|pornstars|amateurs|verified|all|contact|english|deutsch|persons|schedule|finished|trap)$/i;
    const seen=new Map();
    for(const m of String(html||'').matchAll(/\/models\/([^/?#"']+)/g)){
      let n=m[1];try{n=decodeURIComponent(n);}catch(e){}
      if(!/^[A-Za-z0-9_.-]{2,45}$/.test(n)||!/[A-Za-z]/.test(n)||junk.test(n))continue;
      if(!cwClose(n,name))continue;
      const key=cwNorm(n);
      if(!seen.has(key))seen.set(key,{slug:n,score:cwSim(n,name)});
    }
    const best=[...seen.values()].sort((a,b)=>b.score-a.score||a.slug.localeCompare(b.slug))[0];
    return best?best.slug:'';
  };
  const cwModelVideos=async(slug,name,first,fetchFn,deadline)=>{
    const into=new Map();let truncated=false;
    let parsed=first;
    for(let page=1;page<=CW_MAX_PAGES;page++){
      if(page>1){
        if(Date.now()>deadline){truncated=true;break;}
        await sleep(600);
        const r=await fetchFn(CW_ORIGIN+'/models/'+encodeURIComponent(slug)+'/'+page+'/');
        parsed=cwParseModel(r.text,slug,r.status);
        if(parsed.state!=='found')break;
      }
      if(cwMergeVideos(parsed.videos||[],into,name,CW_MAX_PER_NAME))truncated=true;
      if(into.size>=CW_MAX_PER_NAME){if(parsed.nextPage)truncated=true;break;}
      if(!parsed.nextPage)break;
      if(page===CW_MAX_PAGES)truncated=true;
    }
    return {videos:[...into.values()],truncated};
  };
  const cwCheckName=async(name,fetchFn)=>{
    const deadline=Date.now()+CW_NAME_MS;
    const slug0=name.toLowerCase();
    let r=await fetchFn(CW_ORIGIN+'/models/'+encodeURIComponent(slug0)+'/');
    let parsed=cwParseModel(r.text,name,r.status);
    if(parsed.state==='found'){
      const got=await cwModelVideos(parsed.slug,name,parsed,fetchFn,deadline);
      return {state:'found',videos:got.videos,truncated:got.truncated};
    }
    // Exact slug missed or has no videos: site search may hold her
    // videos directly and/or resolve the slug spelling.
    if(Date.now()>deadline)return {state:parsed.state,videos:[],truncated:true};
    await sleep(600);
    r=await fetchFn(CW_ORIGIN+'/search/'+encodeURIComponent(name)+'/');
    const into=new Map();let truncated=false;
    if(cwMergeVideos(cwParseVideos(r.text,name,true),into,name,CW_MAX_PER_NAME))truncated=true;
    const slug=cwFindModelSlug(r.text,name);
    if(slug&&cwNorm(slug)!==cwNorm(slug0)&&Date.now()<=deadline){
      await sleep(600);
      const mr=await fetchFn(CW_ORIGIN+'/models/'+encodeURIComponent(slug)+'/');
      const mp=cwParseModel(mr.text,slug,mr.status);
      if(mp.state==='found'){
        const got=await cwModelVideos(mp.slug,name,mp,fetchFn,deadline);
        if(got.truncated)truncated=true;
        if(cwMergeVideos(got.videos,into,name,CW_MAX_PER_NAME))truncated=true;
      }
    }
    if(into.size)return {state:'found',videos:[...into.values()],truncated};
    return {state:parsed.state==='zero'?'zero':'missing',videos:[],truncated:false};
  };

  if(IS_CAMWH){
    // Worker only: no button, no panel, no page changes here.
    const gmSet=(k,v)=>{try{window.__rtGM&&window.__rtGM.set(k,v);}catch(e){}};
    const gmGet=k=>{try{return window.__rtGM&&window.__rtGM.get(k);}catch(e){return null;}};
    // CW-WORKER-BEGIN (lifted by tests/test-cw-reliability-panels.js)
    const cwFetchSameOrigin=async(url,onRetry)=>{
      // Timed-out / network requests retry a limited number of
      // times with a longer timeout and growing backoff (Mostafa
      // 2026-12-29: the button failed too often on one timeout).
      // Each retry reports activity so the panel does not mistake
      // a slow name for a dead worker.
      const timeouts=[CW_FETCH_MS,...CW_FETCH_RETRY_MS];
      let err;
      for(let attempt=0;attempt<timeouts.length;attempt++){
        try{
          const r=await fetch(url,{credentials:'same-origin',
            headers:{'Accept':'text/html,application/xhtml+xml'},
            signal:AbortSignal.timeout(timeouts[attempt])});
          const text=await r.text();
          if(r.status===403||r.status===429||r.status>=500){
            err=new Error('http '+r.status);
            if((r.status===429||r.status===503)&&attempt<timeouts.length-1){
              await sleep(1500*(attempt+1));if(onRetry)onRetry();continue;}
            throw err;
          }
          if(/Security Check|Verifying your connection|Establishing a secure connection/i.test(text))
            throw new Error('security');
          return {status:r.status,text};
        }catch(e){
          err=e;
          const msg=String(e&&e.message||e);
          const retryable=/timeout|timed out|abort|network|failed to fetch|load failed|http (429|503)/i.test(msg);
          if(!retryable||attempt>=timeouts.length-1)throw e;
          await sleep(1500*(attempt+1));if(onRetry)onRetry();
        }
      }
      throw err;
    };
    let cwJobSeq=0;
    const runCwJob=async job=>{
      const seq=++cwJobSeq;           // a newer job supersedes this one
      const alive=()=>seq===cwJobSeq;
      const names=(job.names||[]).slice(0,60);
      const found=new Map();
      let checked=0,failedFinal=0,lastErr='',truncated=false,stoppedEarly=false,netStreak=0;
      const queue=[...names],retryQueue=[],finalQueue=[];
      let current=null; // in-flight name still counts as remaining
      const remainingList=()=>[...(current?[current]:[]),...queue,...retryQueue,...finalQueue];
      const publish=finished=>{if(!alive())return;gmSet('rt-cw-result',JSON.stringify({
        id:job.id,done:checked,total:names.length,failed:failedFinal,
        retryPending:retryQueue.length+finalQueue.length,
        remaining:remainingList(),lastErr,truncated,
        stoppedEarly,finished:!!finished,activity:Date.now(),
        videos:[...found.values()]}));};
      publish(false);
      let started=false;
      const attemptName=async(name,isFinal)=>{
        current=name;
        if(started)await sleep(isFinal?1500:900);
        started=true;
        try{
          const got=await cwCheckName(name,url=>cwFetchSameOrigin(url,()=>publish(false)));
          netStreak=0;checked++;
          if(got.truncated)truncated=true;
          if(cwMergeVideos(got.videos||[],found,name,CW_MAX_TOTAL))truncated=true;
        }catch(e){
          lastErr=String(e&&e.message||e);
          if(/network|timeout|timed out|abort|failed to fetch|load failed/i.test(lastErr))netStreak++;
          else netStreak=0;
          // Failed names get one last pass at the end of the run;
          // a security block is final at once, never hammered.
          if(!isFinal&&!/security|http 403/i.test(lastErr))retryQueue.push(name);
          else{checked++;failedFinal++;}
        }
        current=null;
        publish(false);
      };
      while(queue.length){
        if(!alive())return;
        await attemptName(queue.shift(),false);
        // Site not answering at all (after retries): stop early
        // instead of grinding through every name, keeping whatever
        // was found; the rest stays explicitly remaining.
        if(netStreak>=3&&!found.size&&!job.hadFound){stoppedEarly=true;break;}
      }
      if(!stoppedEarly&&retryQueue.length){
        finalQueue.push(...retryQueue.splice(0));
        publish(false);
        while(finalQueue.length){
          if(!alive())return;
          await attemptName(finalQueue.shift(),true);
        }
      }
      publish(true);
    };
    // CW-WORKER-END
    let lastCwJobId='';
    setInterval(()=>{
      gmSet('rt-cw-heartbeat',String(Date.now()));
      try{
        const job=JSON.parse(gmGet('rt-cw-job')||'null');
        if(job&&job.id&&job.id!==lastCwJobId&&Date.now()-job.ts<120000){
          lastCwJobId=job.id;runCwJob(job);
        }
      }catch(e){}
    },1000);
  }
  // Camera frame must never download to device (also blocks stale duplicate script).
  document.addEventListener('click',e=>{const a=e.target&&e.target.closest&&e.target.closest('a[download]');if(a&&/^recu-frame-/i.test(a.getAttribute('download')||'')){e.preventDefault();e.stopImmediatePropagation();}},true);
  if (IS_RECU && /^\/performers(\/|$)/.test(location.pathname) && !window.__rtCardsSeparate) { window.__rtCardsSeparate = true; window.__rtCardsClaimedByMain = true; }


  // Recutrans inline (merged): select a username on CamGirlFinder
  // only (Mostafa 2026-12-25) to preview Recutrans search in a popup;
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
        const seen=new Map();let done=0,failed=0,lastErr='',missing=0,blocked=false;
        const unchecked=[];const pendingCounts=new Map();
        const paceMs=job.paceMs||1200; // slower after a block (resume jobs)
        const publish=(finished,paused)=>gmSet('rt-collect-result',JSON.stringify({
          id:job.id,done,total:names.length,failed,lastErr,missing,blocked,
          unchecked:[...unchecked],pendingCounts:[...pendingCounts.values()],
          paused:!!paused,finished:!!finished,
          rows:[...seen.values()].map(r=>({name:r.name,thumb:r.thumb,aliases:[...r.aliases],
            videoCount:r.videoCount||0,moreVideos:!!r.moreVideos,counted:!!r.counted}))
        }));
        const rtFetch=async url=>{
          const r=await fetch(url,{credentials:'same-origin',signal:AbortSignal.timeout(20000)});
          const text=await r.text();
          if(rtIsBlocked(r.status,text)){const e=new Error('http '+r.status);e.rtBlocked=true;throw e;}
          if(!r.ok)throw new Error('http '+r.status);
          return text;
        };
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
        // Count/thumb for one found account. A block (or any failure)
        // leaves it in pendingCounts for the resume job instead of
        // being swallowed silently.
        const countAccount=async rec=>{
          try{
            await new Promise(res=>setTimeout(res,Math.min(paceMs,900)));
            const ld=new DOMParser().parseFromString(
              await rtFetch(ORIGIN+'/performer/'+encodeURIComponent(rec.name)+'/likes'),'text/html');
            const vids=new Set();
            ld.querySelectorAll('a[href*="/video/"]').forEach(a=>{
              const vm=(a.getAttribute('href')||'').match(/\/video\/([^/?#]+)/);if(vm)vids.add(vm[1]);
              if(!rec.thumb)rec.thumb=thumbOf(a);
            });
            rec.videoCount=vids.size;
            rec.moreVideos=vids.size>=36&&!!ld.querySelector('a[href*="page:2"],a[href*="/page/2"],a[rel="next"]');
            rec.counted=true;pendingCounts.delete(norm(rec.name));publish(false);
          }catch(e){
            pendingCounts.set(norm(rec.name),{name:rec.name,aliases:[...rec.aliases]});
            lastErr=String(e&&e.message||e);
            if(e&&e.rtBlocked)throw e;
          }
        };
        // Resume jobs first finish counts left pending by a block.
        for(const pc of job.countNames||[]){
          let rec=seen.get(norm(pc.name));
          if(!rec){rec={name:pc.name,thumb:'',aliases:new Set(pc.aliases||[])};seen.set(norm(pc.name),rec);}
          (pc.aliases||[]).forEach(a=>rec.aliases.add(a));
          if(rec.counted)continue;
          try{await countAccount(rec);}
          catch(e){blocked=true;unchecked.push(...names);publish(false,true);return;}
        }
        for(let i=0;i<names.length;i++){
          const name=names[i];
          if(done||i)await new Promise(r=>setTimeout(r,paceMs));
          try{
            const doc=new DOMParser().parseFromString(
              await rtFetch(ORIGIN+'/performers/page/1/type:all/period:all/search:'+encodeURIComponent(name)),'text/html');
            const local=new Map();
            doc.querySelectorAll('a[href*="/performer/"]').forEach(a=>{
              const m=(a.getAttribute('href')||'').match(/\/performer\/([^/?#]+)/);if(!m)return;
              let n;try{n=decodeURIComponent(m[1]);}catch(e){n=m[1];}
              if(!/^[A-Za-z0-9_.-]{2,45}$/.test(n)||!close(n,name)||local.has(norm(n)))return;
              local.set(norm(n),{name:n,thumb:thumbOf(a)});
            });
            if(!local.size)missing++; // checked, really not there
            for(const x of [...local.values()].slice(0,4)){
              let rec=seen.get(norm(x.name));
              if(!rec){rec={name:x.name,thumb:x.thumb,aliases:new Set()};seen.set(norm(x.name),rec);}
              rec.aliases.add(name);if(x.thumb&&!rec.thumb)rec.thumb=x.thumb;
              publish(false);
              if(!rec.counted)await countAccount(rec);
            }
          }catch(e){
            lastErr=String(e&&e.message||e);
            if(e&&e.rtBlocked){
              // Pause here: this name and everything after it are
              // unchecked, not missing. Panel offers verify+resume.
              blocked=true;unchecked.push(name,...names.slice(i+1));
              publish(false,true);return;
            }
            failed++;
          }
          done++;publish(false);
        }
        // Pending counts alone also pause for a resume retry.
        publish(!pendingCounts.size,pendingCounts.size>0);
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
    } else if (IS_CAMGIRL) {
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
    }
  }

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
      // Both panels together (Mostafa 2026-12-29): collect (yellow)
      // and videos (cyan) open side by side, each works and closes
      // independently; opening one never cancels the other, and an
      // outside click never closes a panel that is still running.
      let collectPanel=null,cwPanel=null,yandexPanel=null;
      let collectActive=false,cwActive=false;
      const rtLayoutPanels=()=>{
        const both=collectPanel&&collectPanel.isConnected&&cwPanel&&cwPanel.isConnected;
        if(collectPanel&&collectPanel.isConnected){
          collectPanel.style.right='10px';collectPanel.style.left='auto';
          collectPanel.style.width=both?'calc(50vw - 15px)':'min(640px,96vw)';}
        if(cwPanel&&cwPanel.isConnected){
          if(both){cwPanel.style.left='10px';cwPanel.style.right='auto';
            cwPanel.style.width='calc(50vw - 15px)';}
          else{cwPanel.style.left='auto';cwPanel.style.right='10px';
            cwPanel.style.width='min(880px,96vw)';}}
      };
      const rtOutsidePanels=e=>{
        const t=e.target;
        if(collectPanel&&collectPanel.contains(t))return false;
        if(cwPanel&&cwPanel.contains(t))return false;
        if(yandexPanel&&yandexPanel.contains(t))return false;
        if(t&&t.closest&&t.closest('#rt-collect-all,#rt-camwhores-search,#rt-yandex-search'))return false;
        return true;
      };
      const collect=async btn=>{
        const picked=resultCandidates();
        const names=picked.names;
        if(!names.length){btn.disabled=false;btn.textContent='اجمع كل أسمائها وحساباتها';status('مفيش نتائج مطابقة للفلتر — استبعدنا '+picked.excluded+' من '+picked.total);return;}
        btn.disabled=true;btn.textContent='بيجمع… 0/'+names.length;
        if(collectPanel)collectPanel.remove();
        collectPanel=document.createElement('div');collectPanel.id='rt-panel-collect';collectActive=true;
        collectPanel.style.cssText='position:fixed;top:10px;right:10px;width:min(640px,96vw);max-height:96vh;overflow-y:auto;z-index:2147483646;background:#0d0d0d;border:1px solid #ffb300;border-radius:10px;padding:16px;box-sizing:border-box;color:#eee;font:14px system-ui;box-shadow:0 10px 35px rgba(0,0,0,.85)';
        const head=document.createElement('div');head.style.cssText='display:flex;align-items:center;gap:8px;margin-bottom:8px';
        const title=document.createElement('b');title.textContent='كل أسمائها وحساباتها v'+RT_VERSION;title.style.color='#ffb300';
        const close=document.createElement('button');close.textContent='✕';close.style.cssText='margin-inline-start:auto;background:none;border:0;color:#eee;cursor:pointer;font-size:16px';
        close.onclick=()=>{collectActive=false;collectPanel.remove();rtLayoutPanels();};head.append(title,close);collectPanel.appendChild(head);
        const prog=document.createElement('div');prog.textContent='بدوّر بكل الأسماء (القريب والبعيد): '+names.join('، ')+(picked.excluded?' — استبعدنا '+picked.excluded+' نتيجة male/trans/trap أو مخفية':'');collectPanel.appendChild(prog);
        const ph=document.createElement('h3');ph.textContent='الحسابات';ph.style.cssText='color:#ffb300;margin:14px 0 6px';collectPanel.appendChild(ph);
        const grid=document.createElement('div');collectPanel.appendChild(grid);
        const empty=document.createElement('div');empty.textContent='لسه بندوّر…';collectPanel.appendChild(empty);
        document.body.appendChild(collectPanel);rtLayoutPanels();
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
        if(!visibleCount()){empty.textContent=failed?'البحث في الموقع اتحجب، ما قدرناش نتحقق من الأسماء.':'ما لقيناش حسابات موجودة في الموقع للأسماء دي.';collectPanel.appendChild(empty);}
        collectActive=false;btn.disabled=false;btn.textContent='اجمع كل أسمائها وحساباتها';
      };

      // CamWhores videos: names go to the background worker tab on
      // camwhores.tv (same-origin fetch there); this panel only
      // renders the videos it returns. See CW block at the top.
      let expandPromise=null;
      const expandResults=()=>{
        if(expandPromise)return expandPromise; // both buttons share one expansion
        expandPromise=(async()=>{
        if(/^\/models\//.test(location.pathname)&&!location.hash){const first=[...document.querySelectorAll('a,img,div')].find(e=>e.getClientRects().length&&e.querySelector&&e.querySelector('img'));if(first)first.click();location.hash='1';await new Promise(r=>setTimeout(r,2500));}
        // Expand Show more so the search covers extra results too.
        for(let i=0;i<10;i++){
          const more=[...document.querySelectorAll('button,a,div,span')].find(e=>/^▶?\s*Show more results$/i.test((e.textContent||'').trim())&&e.getClientRects().length);
          if(!more)break;
          more.click();
          await new Promise(r=>setTimeout(r,900));
        }
        })().finally(()=>{expandPromise=null;});
        return expandPromise;
      };
      const cwSearchInPage=async btn=>{
        if(btn.disabled)return;
        btn.disabled=true;btn.textContent='بيفتح باقي النتائج…';
        await expandResults();
        const picked=resultCandidates();
        const names=picked.names;
        if(!names.length){btn.disabled=false;btn.textContent='ابحث في CamWhores';
          status('مفيش نتائج مطابقة للفلتر — استبعدنا '+picked.excluded+' من '+picked.total);return;}
        if(cwPanel)cwPanel.remove();
        cwPanel=document.createElement('div');cwPanel.id='rt-panel-cw';cwActive=true;
        cwPanel.style.cssText='position:fixed;top:10px;right:10px;width:min(880px,96vw);max-height:96vh;overflow-y:auto;z-index:2147483646;background:#0d0d0d;border:1px solid #38bdf8;border-radius:10px;padding:16px;box-sizing:border-box;color:#eee;font:14px system-ui;box-shadow:0 10px 35px rgba(0,0,0,.85)';
        const head=document.createElement('div');head.style.cssText='display:flex;align-items:center;gap:8px;margin-bottom:8px';
        const title=document.createElement('b');title.textContent='فيديوهاتها على CamWhores v'+RT_VERSION;title.style.color='#38bdf8';
        const close=document.createElement('button');close.textContent='✕';close.style.cssText='margin-inline-start:auto;background:none;border:0;color:#eee;cursor:pointer;font-size:16px';
        head.append(title,close);cwPanel.appendChild(head);
        const prog=document.createElement('div');prog.textContent='بدوّر بكل الأسماء: '+names.join('، ');cwPanel.appendChild(prog);
        const capNote=document.createElement('div');capNote.style.cssText='display:none;margin-top:6px;color:#fbbf24;font-size:12px';cwPanel.appendChild(capNote);
        const ph=document.createElement('h3');ph.textContent='الفيديوهات';ph.style.cssText='color:#38bdf8;margin:14px 0 6px';cwPanel.appendChild(ph);
        const grid=document.createElement('div');grid.style.cssText='display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px';cwPanel.appendChild(grid);
        const resumeBtn=document.createElement('button');resumeBtn.type='button';resumeBtn.textContent='كمّل الباقي';
        resumeBtn.style.cssText='display:none;margin-top:10px;background:#38bdf8;color:#082f49;border:0;border-radius:8px;padding:10px 14px;font:700 14px system-ui;cursor:pointer';
        cwPanel.appendChild(resumeBtn);
        document.body.appendChild(cwPanel);rtLayoutPanels();
        let stopped=false;
        const finishBtn=()=>{btn.disabled=false;btn.textContent='ابحث في CamWhores';};
        const closePanel=()=>{stopped=true;cwActive=false;
          try{window.__rtGM&&window.__rtGM.set('rt-cw-job',JSON.stringify({id:'cwcancel'+Date.now(),names:[],ts:Date.now()}));}catch(e){}
          cwPanel.remove();rtLayoutPanels();closeWorker();
          document.removeEventListener('mousedown',outsideClose,true);finishBtn();};
        const outsideClose=e=>{if(!cwActive&&cwPanel.isConnected&&rtOutsidePanels(e))closePanel();};
        document.addEventListener('mousedown',outsideClose,true);
        close.onclick=closePanel;
        const found=new Map();let truncated=false;
        const showCap=()=>{if(!truncated)return;capNote.style.display='block';
          capNote.textContent='اتعرض أول '+CW_MAX_PER_NAME+' فيديو لكل اسم ('+CW_MAX_PAGES+' صفحات بالكتير) وبحد أقصى '+CW_MAX_TOTAL+' فيديو في اللوحة.';};
        const renderCard=rec=>{
          if(grid.querySelector('[data-video="'+CSS.escape(rec.id)+'"]'))return;
          const a=document.createElement('a');a.dataset.video=rec.id;a.target='_blank';a.rel='noopener noreferrer';
          a.href=rec.url;
          a.style.cssText='display:flex;flex-direction:column;direction:ltr;gap:6px;padding:6px;color:#eee;text-decoration:none;border:1px solid #222;border-radius:8px;font-size:13px;background:#141414';
          a.innerHTML='<div style="position:relative;width:100%;height:104px;overflow:hidden;border-radius:5px;background:#222"><img loading="lazy" referrerpolicy="no-referrer" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block"><span class="rt-dur" style="position:absolute;right:4px;bottom:4px;background:rgba(0,0,0,.82);color:#fff;border-radius:4px;padding:1px 5px;font-size:11px;font-weight:700"></span></div><span class="rt-vtitle" style="word-break:break-word;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden"></span><span class="rt-src" style="color:#8a8a8a;font-size:11px;word-break:break-word"></span>';
          const im=a.querySelector('img');
          im.onerror=()=>{a.remove();};
          im.src=rec.thumb;
          const dur=a.querySelector('.rt-dur');
          if(rec.duration)dur.textContent=rec.duration;else dur.remove();
          a.querySelector('.rt-vtitle').textContent=rec.title;
          a.querySelector('.rt-src').textContent=rec.sourceName;
          grid.appendChild(a);
        };
        btn.textContent='بيبحث في CamWhores… 0/'+names.length;
        prog.textContent='بيفتح الموقع في تاب خلفي ويدوّر بكل الأسماء: '+names.join('، ');
        const gmSet=(k,v)=>{try{window.__rtGM&&window.__rtGM.set(k,v);}catch(e){}};
        const gmGet=k=>{try{return window.__rtGM&&window.__rtGM.get(k);}catch(e){return null;}};
        let workerViaBridge=false;
        const openWorker=()=>{
          if(Date.now()-Number(gmGet('rt-cw-heartbeat')||0)>6000){
            try{window.postMessage({__rtOpenTab:1,url:CW_ORIGIN+'/'},'*');workerViaBridge=true;}catch(e){}
          }
        };
        const closeWorker=()=>{if(workerViaBridge){try{window.postMessage({__rtCloseTab:1},'*');}catch(e){}workerViaBridge=false;}};
        // Checked + remaining always equals the total; «خلص» only
        // when nothing remains (Mostafa 2026-12-29: a run stopped
        // at 5/13 names still said done).
        let checkedBase=0,failedBase=0,lastErr='',remaining=[...names],autoResumes=0;
        const counterText=(retryPending,failedFinal)=>
          'اتفحص '+checkedBase+'/'+names.length+' اسم — لقينا '+found.size+' فيديو على CamWhores'+
          (retryPending?' — فشل هيتعاد '+retryPending:'')+
          (failedFinal?' — فشل نهائي '+failedFinal+(lastErr?' (آخر خطأ: '+lastErr+')':''):'');
        const runOnce=async jobNames=>{
          openWorker();
          const jobId='cwjob'+Date.now()+'-'+autoResumes;
          gmSet('rt-cw-result','');
          gmSet('rt-cw-job',JSON.stringify({id:jobId,names:jobNames,hadFound:found.size>0,ts:Date.now()}));
          const baseAtStart=checkedBase,failedAtStart=failedBase;
          let lastProgress=Date.now(),lastDone=-1,lastActivity=0,workerSeen=false,early=false;
          const startedAt=Date.now();
          while(!stopped){
            await sleep(700);
            if(stopped)return 'stopped';
            if(Date.now()-Number(gmGet('rt-cw-heartbeat')||0)<6000)workerSeen=true;
            let res=null;try{res=JSON.parse(gmGet('rt-cw-result')||'null');}catch(e){}
            if(res&&res.id===jobId){
              workerSeen=true;
              checkedBase=baseAtStart+(res.done||0);
              failedBase=failedAtStart+(res.failed||0);
              lastErr=res.lastErr||lastErr;
              truncated=truncated||!!res.truncated;
              early=!!res.stoppedEarly;
              remaining=Array.isArray(res.remaining)?res.remaining:
                jobNames.slice(res.done||0);
              for(const v of res.videos||[]){
                if(found.has(v.id))continue;
                if(found.size>=CW_MAX_TOTAL){truncated=true;break;}
                found.set(v.id,v);renderCard(v);
              }
              showCap();
              if((res.done||0)!==lastDone||(res.activity||0)!==lastActivity){
                lastDone=res.done||0;lastActivity=res.activity||0;lastProgress=Date.now();}
              btn.textContent='بيبحث في CamWhores… '+checkedBase+'/'+names.length;
              prog.textContent=counterText(res.retryPending||0,failedBase);
              if(res.finished)return early?'early':'finished';
            }
            // Worker never appeared, or stopped reporting: restart
            // it and resume the remaining names instead of ending
            // the run short.
            if(!workerSeen&&Date.now()-startedAt>20000){
              lastErr=lastErr||'worker tab did not start';return 'stalled';
            }
            if(workerSeen&&Date.now()-lastProgress>60000){
              lastErr=lastErr||'no progress for 60s';return 'stalled';
            }
          }
          return 'stopped';
        };
        const runFlow=async()=>{
          cwActive=true;resumeBtn.style.display='none';
          btn.disabled=true;
          while(!stopped){
            const outcome=await runOnce(remaining);
            if(stopped||outcome==='stopped')return;
            const decision=cwResumeDecision(remaining.length,outcome==='early',autoResumes);
            if(decision==='done'){
              prog.textContent='خلص: '+found.size+' فيديو على CamWhores من '+
                checkedBase+'/'+names.length+' اسم'+
                (failedBase?' — فشل نهائي '+failedBase+(lastErr?' (آخر خطأ: '+lastErr+')':''):'');
              showCap();
              if(!found.size&&!grid.querySelector('.rt-cw-empty')){
                const d=document.createElement('div');d.className='rt-cw-empty';
                d.textContent=failedBase?'البحث اتحجب، ما قدرناش نتحقق من الأسماء.':'ما لقيناش فيديوهات على CamWhores للأسماء دي.';
                grid.appendChild(d);}
              break;
            }
            if(decision==='auto-resume'){
              autoResumes++;
              prog.textContent='التقدم وقف، بنعيد تشغيل تاب الشغل ونكمّل الباقي ('+
                remaining.length+' اسم)… — '+counterText(0,failedBase);
              await sleep(1000);
              continue;
            }
            // Early stop or auto-resumes exhausted: explicit stopped
            // state with the remaining count and a resume button
            // that retries only the remaining names.
            prog.textContent='وقفنا: '+counterText(0,failedBase)+
              ' — لسه ما اتفحصش '+remaining.length+' اسم'+
              (lastErr?' (آخر خطأ: '+lastErr+')':'');
            showCap();
            resumeBtn.style.display='inline-block';
            break;
          }
          cwActive=false;closeWorker();finishBtn();
        };
        resumeBtn.onclick=()=>{autoResumes=0;runFlow();};
        runFlow();
      };

      // Yandex search (Mostafa 2026-12-30): same result names as the
      // other two buttons; panel lists each name, clicking a name opens
      // one Yandex tab for "<name> webcam porn". No tabs open by itself.
      const yandexUrl=name=>'https://yandex.com/search/?text='+encodeURIComponent(name+' webcam porn');
      const yandexSearchInPage=async btn=>{
        if(btn.disabled)return;
        btn.disabled=true;btn.textContent='بيفتح باقي النتائج…';
        await expandResults();
        const picked=resultCandidates();
        const names=picked.names;
        btn.disabled=false;btn.textContent='ابحث في ياندكس';
        if(!names.length){status('مفيش نتائج مطابقة للفلتر — استبعدنا '+picked.excluded+' من '+picked.total);return;}
        if(yandexPanel)yandexPanel.remove();
        yandexPanel=document.createElement('div');yandexPanel.id='rt-panel-yandex';
        yandexPanel.style.cssText='position:fixed;right:10px;bottom:184px;width:min(420px,96vw);max-height:70vh;overflow-y:auto;z-index:2147483646;background:#0d0d0d;border:1px solid #fc3f1d;border-radius:10px;padding:16px;box-sizing:border-box;color:#eee;font:14px system-ui;box-shadow:0 10px 35px rgba(0,0,0,.85)';
        const head=document.createElement('div');head.style.cssText='display:flex;align-items:center;gap:8px;margin-bottom:8px';
        const title=document.createElement('b');title.textContent='بحث ياندكس v'+RT_VERSION;title.style.color='#fc3f1d';
        const close=document.createElement('button');close.textContent='✕';close.style.cssText='margin-inline-start:auto;background:none;border:0;color:#eee;cursor:pointer;font-size:16px';
        close.onclick=()=>{yandexPanel.remove();yandexPanel=null;};
        head.append(title,close);yandexPanel.appendChild(head);
        const prog=document.createElement('div');prog.textContent=names.length+' اسم — دوس الاسم يفتح بحثه في ياندكس';yandexPanel.appendChild(prog);
        const list=document.createElement('div');list.style.cssText='display:flex;flex-wrap:wrap;gap:8px;margin-top:10px';
        names.forEach(name=>{
          const a=document.createElement('a');a.textContent=name;a.href=yandexUrl(name);
          a.target='_blank';a.rel='noopener noreferrer';
          a.style.cssText='direction:ltr;background:#1a1a1a;border:1px solid #fc3f1d;border-radius:8px;padding:8px 12px;color:#eee;text-decoration:none;font-size:14px';
          list.appendChild(a);
        });
        yandexPanel.appendChild(list);
        document.body.appendChild(yandexPanel);
      };
      const collectInPage=async btn=>{
        if(btn.disabled)return;
        btn.disabled=true;btn.textContent='بيفتح باقي النتائج…';
        await expandResults();
        const picked=resultCandidates();
        const names=picked.names;
        if(!names.length){collect(btn);return;}
        if(collectPanel)collectPanel.remove();
        collectPanel=document.createElement('div');collectPanel.id='rt-panel-collect';collectActive=true;
        collectPanel.style.cssText='position:fixed;top:10px;right:10px;width:min(640px,96vw);max-height:96vh;overflow-y:auto;z-index:2147483646;background:#0d0d0d;border:1px solid #ffb300;border-radius:10px;padding:16px;box-sizing:border-box;color:#eee;font:14px system-ui;box-shadow:0 10px 35px rgba(0,0,0,.85)';
        const head=document.createElement('div');head.style.cssText='display:flex;align-items:center;gap:8px;margin-bottom:8px';
        const title=document.createElement('b');title.textContent='كل أسمائها وحساباتها v'+RT_VERSION;title.style.color='#ffb300';
        const close=document.createElement('button');close.textContent='✕';close.style.cssText='margin-inline-start:auto;background:none;border:0;color:#eee;cursor:pointer;font-size:16px';
        head.append(title,close);collectPanel.appendChild(head);
        const prog=document.createElement('div');prog.textContent='بدوّر بكل الأسماء: '+names.join('، ');collectPanel.appendChild(prog);
        const note=document.createElement('div');note.style.cssText='margin-top:8px;color:#ffb300;display:none';collectPanel.appendChild(note);
        const openBtn=document.createElement('button');openBtn.type='button';openBtn.textContent='افتح تاب الموقع عشان يبحث';
        openBtn.style.cssText='display:none;margin-top:8px;background:#ffb300;color:#111;border:0;border-radius:8px;padding:10px 14px;font:700 14px system-ui;cursor:pointer';
        openBtn.onclick=()=>{window.open(ORIGIN+'/','_blank');note.textContent='سيب تاب الموقع مفتوح وارجع هنا، النتائج هتظهر في الكارت ده.';openBtn.style.display='none';};
        collectPanel.appendChild(openBtn);
        const verifyBtn=document.createElement('button');verifyBtn.type='button';verifyBtn.textContent='افتح تاب الموقع وحل التحقق';
        verifyBtn.style.cssText='display:none;margin-top:8px;margin-inline-end:8px;background:#ffb300;color:#111;border:0;border-radius:8px;padding:10px 14px;font:700 14px system-ui;cursor:pointer';
        const resumeBtn=document.createElement('button');resumeBtn.type='button';resumeBtn.textContent='كمّل';
        resumeBtn.style.cssText='display:none;margin-top:8px;background:#38bdf8;color:#082f49;border:0;border-radius:8px;padding:10px 14px;font:700 14px system-ui;cursor:pointer';
        collectPanel.append(verifyBtn,resumeBtn);
        const ph=document.createElement('h3');ph.textContent='الحسابات';ph.style.cssText='color:#ffb300;margin:14px 0 6px';collectPanel.appendChild(ph);
        const grid=document.createElement('div');grid.style.cssText='display:grid;grid-template-columns:repeat(3,1fr);gap:10px';collectPanel.appendChild(grid);
        document.body.appendChild(collectPanel);rtLayoutPanels();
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
        btn.disabled=true;btn.textContent='بيجمع…';
        let stopped=false;
        const rowsMap=new Map();
        let checkedTotal=0,missingTotal=0,attempts=0,timer=null;
        let pendingUnchecked=[],pendingCounts=[];
        const closePanel=()=>{stopped=true;collectActive=false;if(timer)clearInterval(timer);collectPanel.remove();rtLayoutPanels();document.removeEventListener('mousedown',outsideClose,true);closeWorker();btn.disabled=false;btn.textContent='اجمع كل أسمائها وحساباتها';};
        const outsideClose=e=>{if(!collectActive&&collectPanel.isConnected&&rtOutsidePanels(e))closePanel();};
        document.addEventListener('mousedown',outsideClose,true);
        close.onclick=closePanel;
        const renderRow=rec=>{
          const key=String(rec.name||'').toLowerCase().replace(/[^a-z0-9]/g,'');
          const prev=rowsMap.get(key);
          const merged=prev?Object.assign({},prev,rec,{
            thumb:rec.thumb||prev.thumb,
            aliases:[...new Set([...(prev.aliases||[]),...(rec.aliases||[])])],
            counted:!!(rec.counted||prev.counted),
            videoCount:rec.counted?rec.videoCount:prev.videoCount,
            moreVideos:rec.counted?rec.moreVideos:prev.moreVideos}):rec;
          rowsMap.set(key,merged);rec=merged;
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
        const summary=(uncheckedCount,pendingCount)=>
          'لقينا '+rowsMap.size+' حساب موجود في الموقع من '+names.length+' اسم'+
          ' — غير موجود '+missingTotal+
          (uncheckedCount?' — لسه ما اتفحصش '+uncheckedCount+' اسم بسبب التحقق':'')+
          (pendingCount?' — عدد/صورة ناقصة لـ'+pendingCount+' حساب':'');
        const startJob=(jobNames,countNames)=>{
          const jobId='job'+Date.now()+'-'+attempts;
          // Slower pacing after a block so the check is not re-triggered.
          const paceMs=attempts?2500+attempts*1500:1200;
          gmSet('rt-collect-result','');
          gmSet('rt-collect-job',JSON.stringify({id:jobId,names:jobNames,countNames:countNames||[],paceMs,ts:Date.now()}));
          btn.disabled=true;btn.textContent='بيجمع…';
          timer=setInterval(()=>{
            if(stopped){clearInterval(timer);return;}
            let res=null;try{res=JSON.parse(gmGet('rt-collect-result')||'null');}catch(e){}
            if(!res||res.id!==jobId)return;
            (res.rows||[]).forEach(renderRow);
            if(!res.finished&&!res.paused){
              const checked=checkedTotal+(res.done||0);
              prog.textContent='اتفحص '+checked+'/'+names.length+' اسم — '+summary(names.length-checked,(res.pendingCounts||[]).length);
              return;
            }
            clearInterval(timer);timer=null;
            checkedTotal+=res.done||0;missingTotal+=res.missing||0;
            pendingUnchecked=res.unchecked||[];pendingCounts=res.pendingCounts||[];
            const left=pendingUnchecked.length,pend=pendingCounts.length;
            if(res.finished&&!left&&!pend){
              prog.textContent='خلص: '+summary(0,0);
              note.style.display='none';verifyBtn.style.display='none';resumeBtn.style.display='none';
              closeWorker();collectActive=false;
              if(!rowsMap.size){const d=document.createElement('div');d.textContent='ما لقيناش حسابات موجودة في الموقع للأسماء دي.';grid.appendChild(d);}
              btn.disabled=false;btn.textContent='اجمع كل أسمائها وحساباتها';
              return;
            }
            // Paused by the site check: keep the worker tab, show
            // verify + resume, never call this finished.
            prog.textContent='وقفنا: '+summary(left,pend);
            if(attempts<RT_MAX_RESUME){
              note.textContent='الموقع طالب تحقق دلوقتي، فوقفنا البحث بدل ما نكمل ناقص. افتح تاب الموقع وحل التحقق بنفسك، وبعدين اضغط «كمّل» وهنعيد اللي لسه ما اتفحصش بس.';
              note.style.display='block';verifyBtn.style.display='inline-block';resumeBtn.style.display='inline-block';
              btn.disabled=true;btn.textContent='بيجمع… واقف للتحقق';
            }else{
              note.textContent='جرّبنا الاستكمال '+RT_MAX_RESUME+' مرات والموقع لسه بيحجب. اللي فوق ده اللي اتفحص فعلًا، والباقي لسه ما اتفحصش.';
              note.style.display='block';verifyBtn.style.display='none';resumeBtn.style.display='none';
              closeWorker();collectActive=false;
              btn.disabled=false;btn.textContent='اجمع كل أسمائها وحساباتها';
            }
          },700);
        };
        verifyBtn.onclick=()=>{
          try{window.open(ORIGIN+'/','_blank');}catch(e){}
          note.textContent='حل التحقق في تاب الموقع، وبعدين ارجع هنا واضغط «كمّل».';
        };
        resumeBtn.onclick=()=>{
          if(attempts>=RT_MAX_RESUME)return;
          attempts++;
          note.style.display='none';verifyBtn.style.display='none';resumeBtn.style.display='none';
          prog.textContent='بنكمّل اللي لسه ما اتفحصش بس…';
          startJob(pendingUnchecked,pendingCounts);
        };
        startJob(names,[]);
      };
      const mount=()=>{
        if(!(/^\/(jobs|models)\//.test(location.pathname))||!document.body)return;
        if(!document.getElementById('rt-collect-all')){
          const btn=document.createElement('button');btn.id='rt-collect-all';btn.type='button';
          btn.textContent='اجمع كل أسمائها وحساباتها';
          btn.style.cssText='position:fixed;right:16px;bottom:16px;z-index:2147483647;background:#ffb300;color:#111;border:0;border-radius:8px;padding:12px 16px;font:700 14px system-ui;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.6)';
          btn.onclick=()=>collectInPage(btn);document.body.appendChild(btn);
        }
        if(!document.getElementById('rt-camwhores-search')){
          const btn=document.createElement('button');btn.id='rt-camwhores-search';btn.type='button';
          btn.textContent='ابحث في CamWhores';
          btn.style.cssText='position:fixed;right:16px;bottom:72px;z-index:2147483647;background:#38bdf8;color:#082f49;border:0;border-radius:8px;padding:12px 16px;font:700 14px system-ui;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.6)';
          btn.onclick=()=>cwSearchInPage(btn);document.body.appendChild(btn);
        }
        if(!document.getElementById('rt-yandex-search')){
          const btn=document.createElement('button');btn.id='rt-yandex-search';btn.type='button';
          btn.textContent='ابحث في ياندكس';
          btn.style.cssText='position:fixed;right:16px;bottom:128px;z-index:2147483647;background:#fc3f1d;color:#fff;border:0;border-radius:8px;padding:12px 16px;font:700 14px system-ui;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.6)';
          btn.onclick=()=>yandexSearchInPage(btn);document.body.appendChild(btn);
        }
      };
      if(document.body)mount();else document.addEventListener('DOMContentLoaded',mount,{once:true});
      new MutationObserver(mount).observe(document.documentElement,{childList:true,subtree:true});
    })();
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const waitFor = async (fn, ms) => { const t0 = Date.now();
      while (Date.now() - t0 < (ms || 15000)) { const v = fn(); if (v) return v; await sleep(200); } return null; };
    (async () => {
      const expectFrame = /rtframe=1/.test(location.hash || '');
      const readStored = () => { try { return (window.__rtGM && window.__rtGM.get) ? window.__rtGM.get('fcf_frame', null) : (typeof GM_getValue === 'function' ? GM_getValue('fcf_frame', null) : null); } catch (e) { return null; } };
      let stored = readStored();
      if (!stored) {
        // Firefox private: GM storage written in the opener tab may not be
        // visible here yet (or at all). Wait for it AND for the opener's
        // direct postMessage handoff, whichever arrives first.
        if (expectFrame) status('مستني الصورة من تبويب الفيديو...');
        stored = await new Promise(resolve => {
          const t0 = Date.now();
          const iv = setInterval(() => { const v = readStored(); if (v) { cleanup(); resolve(v); } else if (Date.now() - t0 > 25000) { cleanup(); resolve(null); } }, 400);
          const onMsg = ev => { const d = ev.data; if (!d || d.__rtFrame !== 1 || !d.data) return;
            try { if (ev.source && ev.source.postMessage) ev.source.postMessage({ __rtFrameAck: 1 }, ev.origin || '*'); } catch (e) {}
            cleanup(); resolve({ data: d.data, type: d.type || 'image/jpeg', ts: d.ts || Date.now() }); };
          const cleanup = () => { clearInterval(iv); window.removeEventListener('message', onMsg); };
          window.addEventListener('message', onMsg);
        });
      }
      if (!stored) { if (expectFrame) status('الصورة ما وصلتش — ارجع لتبويب الفيديو وجرّب الكاميرا تاني'); return; }
      if (typeof stored==='object' && stored.ts && Date.now()-stored.ts>120000) { try { if (window.__rtGM && window.__rtGM.del) window.__rtGM.del('fcf_frame'); else GM_deleteValue('fcf_frame'); } catch(e){} return; } // stale frame never reused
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
      const exactSearchButton = () => [...document.querySelectorAll('button,input[type=submit],input[type=button],a[role=button]')]
        .map(b => ({ b, label: (b.textContent || b.value || b.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim(), r: b.getBoundingClientRect() }))
        .filter(x => /^(search|بحث)$/i.test(x.label) && !x.b.disabled && x.r.width > 0 && x.r.height > 0 && getComputedStyle(x.b).visibility !== 'hidden' && getComputedStyle(x.b).display !== 'none')
        // Exact visible Search below frame.jpg preview, never a header/nav
        // Search control: prefer submit buttons, then the lowest/largest.
        .sort((a, b) => ((b.b.type === 'submit') - (a.b.type === 'submit')) || (b.r.top - a.r.top) || ((b.r.width * b.r.height) - (a.r.width * a.r.height)))[0]?.b || null;
      const clickSearch = async () => {
        for (let attempt = 0; attempt < 4 && !done(); attempt++) {
          const btn = await waitFor(exactSearchButton, 15000);
          if (!btn) break;
          btn.scrollIntoView({ block: 'center' });
          btn.focus();
          for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup'])
            btn.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window }));
          btn.click();
          // A click alone is not success: wait for navigation/results, or
          // the exact Search button becoming disabled/gone/loading. If it
          // is still enabled and visible, submit its form with it and retry.
          const submitted = await waitFor(() => done() || !document.contains(btn) || btn.disabled ||
            /searching|loading|please wait|جاري البحث/i.test((document.body || {}).innerText || ''), 4000);
          if (submitted) return true;
          const form = btn.form || btn.closest('form') || document.querySelector('form');
          if (form) { try { form.requestSubmit ? form.requestSubmit(btn) : form.submit(); } catch (e) {} }
          if (await waitFor(() => done() || !document.contains(btn) || btn.disabled, 4000)) return true;
          await sleep(700);
        }
        return done();
      };
      const previewReady = () => {
        if (done()) return true;
        const inp0 = document.querySelector('input[type=file]');
        if (inp0 && inp0.files && inp0.files.length && inp0.files[0].size > 500) return true;
        const txt = (document.body || {}).innerText || '';
        if (/no image selected/i.test(txt)) return false;
        if (/frame\.jpg/i.test(txt)) return true;
        return [...document.querySelectorAll('img')].some(im => { const src = im.currentSrc || im.src || ''; const r = im.getBoundingClientRect();
          return (/^(blob:|data:image)/i.test(src)) && r.width > 80 && r.height > 60; });
      };
      const finishIfSearched = async () => {
        if (!(await waitFor(previewReady, 6000))) return false; // never click Search on empty upload
        return done() || await clickSearch();
      };
      // 1) File input (primary)
      const inp = await waitFor(() => document.querySelector('input[type=file]'));
      if (inp) {
        try { inp.files = mk().files; } catch (e) {}
        inp.dispatchEvent(new Event('input', { bubbles: true }));
        inp.dispatchEvent(new Event('change', { bubbles: true }));
        if (await finishIfSearched()) {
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
      if (await finishIfSearched()) {
        try { if (window.__rtGM && window.__rtGM.del) window.__rtGM.del('fcf_frame'); else GM_deleteValue('fcf_frame'); } catch (e) {}
        return status('تم — بيبحث بالصورة');
      }
      // 3) Drag & drop on the upload box
      try {
        const target = (inp && inp.closest('div,label,form')) || document.body;
        for (const t of ['dragenter', 'dragover', 'drop'])
          target.dispatchEvent(new DragEvent(t, { dataTransfer: mk(), bubbles: true, cancelable: true }));
      } catch (e) {}
      if (await finishIfSearched()) {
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
    const performer=()=>{const a=location.pathname.replace(/^\/+|\/+$/g,'').split('/');if(a[0]==='performer'&&a[1])return decodeURIComponent(a[1]);if(a[1]==='video'&&a[0])return decodeURIComponent(a[0]);if(a[0]&&/^(latest|views|likes|bookmarked|bookmarks|recent|videos)$/i.test(a[1]||'')&&!/^(performer|performers|search|login|similar)$/i.test(a[0]))return decodeURIComponent(a[0]);return'';};
    const fmt=sec=>{if(!Number.isFinite(sec)||sec<=0)return'';sec=Math.floor(sec);return[Math.floor(sec/3600),Math.floor(sec%3600/60),sec%60].map(v=>String(v).padStart(2,'0')).join(':');};
    const duration=()=>{const v=document.querySelector('video,iframe')||document.querySelector('h1');if(v&&Number.isFinite(v.duration)&&v.duration>0)return fmt(v.duration);for(const el of document.querySelectorAll('span,div,li,p,time')){if(el.children.length>2)continue;const t=(el.textContent||'').trim();const m=t.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/);if(m){const n=String(m[1]||0).padStart(2,'0')+':'+m[2].padStart(2,'0')+':'+m[3];if(n!=='00:00:00')return n;}}return'';};
    const toast=(msg,ms)=>{let t=document.getElementById('recu-actions-toast');if(!t){t=document.createElement('div');t.id='recu-actions-toast';t.style.cssText='position:fixed;right:24px;bottom:150px;z-index:2147483647;padding:8px 14px;border-radius:8px;background:#111;color:#22c55e;border:1px solid #22c55e;font:600 13px system-ui;max-width:min(440px,90vw);line-height:1.5;opacity:0;transition:opacity .16s;pointer-events:none';document.body.appendChild(t);}t.textContent=msg;t.style.opacity='1';clearTimeout(t._h);t._h=setTimeout(()=>t.style.opacity='0',ms||2500);};
    const exactTitle=()=>{const m=document.querySelector('meta[property="og:title"]');const t=(m&&m.content||'').trim();if(t)return t;const h=document.querySelector('h1');return ((h&&h.textContent)||document.title||'').trim().replace(/\s+/g,' ');};
    const parseTime=s=>{s=String(s||'').trim();if(!s)return null;const m=s.match(/^(\d{1,2}):(\d{2}):(\d{2})$/);if(!m)return null;if(+m[2]>59||+m[3]>59)return null;return (+m[1])*3600+(+m[2])*60+(+m[3]);};const maskTime=v=>{let d=String(v||'').replace(/\D/g,'').replace(/^0+(?=\d)/,'');if(!d)return '';d=d.slice(-6).padStart(6,'0');return d.slice(0,2)+':'+d.slice(2,4)+':'+d.slice(4,6);};const normalizeTime=v=>{const m=String(v||'').match(/^(\d{2}):(\d{2}):(\d{2})$/);if(!m)return v;let t=Math.min(359999,(+m[1])*3600+(+m[2])*60+(+m[3]));return[Math.floor(t/3600),Math.floor(t%3600/60),t%60].map(x=>String(x).padStart(2,'0')).join(':');};const isEndWord=v=>/^end$/i.test(String(v||'').trim());const resolveEnd=(v,dur)=>isEndWord(v)?(dur>0?Math.floor(dur):null):parseTime(v);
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
      +'<div style="color:#8FA3BF;font-size:13px;margin:6px 0 16px">Title, duration and thumbnail are detected automatically. Size appears in the app card · الحجم يظهر في كارت البرنامج.</div>'
      +'<div style="display:flex;gap:14px;background:#121826;border:1px solid #1E2534;border-radius:12px;padding:14px;align-items:center"><div id="rp-thumb" style="width:128px;height:72px;border-radius:8px;background:linear-gradient(135deg,#334155,#1E293B);flex:none;display:flex;align-items:center;justify-content:center;color:#fff;font-size:20px;overflow:hidden">▶</div><div style="min-width:0"><div id="rp-title" style="font-weight:600;line-height:1.35"></div><div id="rp-meta" style="color:#8FA3BF;font-size:13px;margin-top:6px"></div><div style="color:#4ADE80;font-size:12px;margin-top:4px">✓ Detected · v'+RT_VERSION+'</div></div></div>'
      +'<div id="rp-modes" style="display:flex;background:#121826;border:1px solid #1E2534;border-radius:10px;padding:4px;margin-top:16px"></div>'
      +'<div id="rp-body" style="margin-top:14px"></div>'
      +'<div id="rp-err" style="color:#F87171;font-size:13px;min-height:18px;margin-top:10px"></div>'
      +'<button id="rp-send" style="width:100%;background:#2563EB;color:#fff;border:0;border-radius:10px;padding:14px;font-weight:700;font-size:15px;cursor:pointer;margin-top:6px">Add to Queue</button>';
      wrap.appendChild(card);document.body.appendChild(wrap);document.querySelectorAll('.recu-down-btn').forEach(b=>b.style.visibility='hidden'); // download button never overlaps RecuDown panel
      document.getElementById('recu-panel-hide-similar')?.remove();const hideSim=document.createElement('style');hideSim.id='recu-panel-hide-similar';hideSim.textContent='#rt-similar,.recu-similar-btn{display:none!important}';document.head.appendChild(hideSim); // Similar panel+button hidden while RecuDown panel open
      card.querySelector('#rp-title').textContent=exactTitle();
      const meta=card.querySelector('#rp-meta');meta.textContent=(fmt(durSec)?fmt(durSec)+'  ·  ':'')+'Size in app card · الحجم في كارت البرنامج';
      // One real frame of this video, never the storyboard grid. The player
      // often has no decoded frame at click time (poster only), so keep
      // retrying on media events + polling, and nudge loading (muted,
      // restored afterwards) until a frame is captured.
      (function captureThumb(){
        const th=card.querySelector('#rp-thumb');let done=false,tempShown=false,tries=0;window.__rpThumbUrl='';window.__rpThumbData='';window.__rpThumbDiag=[];
        const noteThumb=reason=>{if(reason&&!window.__rpThumbDiag.includes(reason))window.__rpThumbDiag.push(reason);try{console.info('[RecuDown thumb]',reason);}catch(e){}};
        // Firefox private + Tampermonkey can return GM binary responses as
        // ArrayBuffer / typed array / binary string instead of Blob (the
        // performer-cards path already handles this; the panel did not, so
        // a thumb that Brave registered silently never registered here).
        const gmThumbBlob=url=>new Promise(resolve=>{try{const req=(typeof GM_xmlhttpRequest==='function')?GM_xmlhttpRequest:(window.__rtGM&&window.__rtGM.xhr);if(!req){noteThumb('gm-unavailable');return resolve(null);}
          req({method:'GET',url,responseType:'blob',timeout:6000,headers:{Referer:location.origin+'/',Accept:'image/avif,image/webp,image/*,*/*;q=0.8'},
            onload:r=>{try{if(!r||(r.status&&r.status!==200)){noteThumb('gm-http-'+((r&&r.status)||0));return resolve(null);}const resp=r.response;
              if(resp&&resp.size>500)return resolve(resp);
              if(resp&&resp.byteLength>500)return resolve(new Blob([resp]));
              if(resp&&ArrayBuffer.isView(resp)&&resp.byteLength>500)return resolve(new Blob([resp]));
              if(typeof resp==='string'&&resp.length>500){if(/^data:image\//i.test(resp))return resolve(resp);const bytes=new Uint8Array(resp.length);for(let i=0;i<resp.length;i++)bytes[i]=resp.charCodeAt(i)&255;return resolve(new Blob([bytes]));}
              noteThumb('gm-empty-'+(resp?typeof resp:'null'));resolve(null);}catch(e){noteThumb('gm-shape');resolve(null);}},
            onerror:()=>{noteThumb('gm-error');resolve(null);},ontimeout:()=>{noteThumb('gm-timeout');resolve(null);}});}catch(e){noteThumb('gm-throw');resolve(null);}});
        const compressThumb=img=>{try{if(!img||!img.naturalWidth||!img.naturalHeight)return '';
            for(const [w,h,q] of [[320,180,.72],[256,144,.6],[192,108,.55]]){const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');
              const sc=Math.max(w/img.naturalWidth,h/img.naturalHeight);x.drawImage(img,(w-img.naturalWidth*sc)/2,(h-img.naturalHeight*sc)/2,img.naturalWidth*sc,img.naturalHeight*sc);
              const out=c.toDataURL('image/jpeg',q);if(out.length<=240000)return out;}
            noteThumb('data-too-large');return '';}catch(e){noteThumb('canvas-tainted');return '';}};
        const rememberThumbData=(img,src)=>{if(window.__rpThumbData)return window.__rpThumbData;
          if(typeof src==='string'&&/^data:image\//i.test(src)&&src.length<=240000){window.__rpThumbData=src;return src;}
          const out=compressThumb(img);if(out)window.__rpThumbData=out;return out;};
        const show=(src,final)=>{if(done||!src||!document.body.contains(th))return false;if(/^https?:/i.test(src))window.__rpThumbUrl=src;if(final)done=true;else tempShown=true;const img=document.createElement('img');img.alt='';img.style.cssText='width:100%;height:100%;object-fit:cover;display:block';img.onload=()=>rememberThumbData(img,src);img.src=src;th.textContent='';th.appendChild(img);return true;};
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
          const viaBytes=async()=>{ // referrer/CORS-blocked or tainted: fetch bytes via GM
            const b=await gmThumbBlob(abs);if(!b)return fin(false);
            if(typeof b==='string'){const im2=new Image();im2.onload=()=>{if(im2.naturalWidth<80||im2.naturalHeight<45)return fin(false);window.__rpThumbUrl=abs;rememberThumbData(im2,b);fin(show(b,false));};im2.onerror=()=>fin(false);im2.src=b;return;}
            const fr=new FileReader();fr.onload=()=>{const im2=new Image();im2.onload=()=>{if(im2.naturalWidth<80||im2.naturalHeight<45)return fin(false);window.__rpThumbUrl=abs;const g=detectGrid(im2);const shown=g&&g!=='tainted'?cropCentre(im2,g):fr.result;rememberThumbData(im2,shown);fin(show(shown,false));};im2.onerror=()=>{noteThumb('bytes-decode');fin(false);};im2.src=fr.result;};fr.onerror=()=>{noteThumb('bytes-read');fin(false);};fr.readAsDataURL(b);};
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
          return out.sort((a,b)=>((vid&&b.includes(vid))?1:0)-((vid&&a.includes(vid))?1:0)).slice(0,16);};
        const registerCandidate=u=>new Promise(res=>{let abs;try{abs=new URL(u,location.href).href;}catch(e){return res(false);}if(/logo|recu-og|warning/i.test(abs))return res(false);const i=new Image();i.onload=()=>{if(i.naturalWidth>=80&&i.naturalHeight>=45){window.__rpThumbUrl=abs;rememberThumbData(i,abs);res(true);}else res(false);};i.onerror=async()=>{const b=await gmThumbBlob(abs);if(b){window.__rpThumbUrl=abs;res(true);}else res(false);};i.src=abs;});
        const ensureThumbData=async()=>{if(window.__rpThumbData||!window.__rpThumbUrl)return window.__rpThumbData||'';
          const b=await gmThumbBlob(window.__rpThumbUrl);if(!b)return '';
          const dataUrl=typeof b==='string'?b:await new Promise(res=>{const fr=new FileReader();fr.onload=()=>res(String(fr.result||''));fr.onerror=()=>res('');fr.readAsDataURL(b);});
          if(!dataUrl)return '';const img=await new Promise(res=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>res(null);i.src=dataUrl;});
          return img?rememberThumbData(img,dataUrl):'';};
        let fbBusy=false,fbTries=0;const fallback=async()=>{if(fbBusy)return;fbBusy=true;try{for(const u of candidates()){if(!window.__rpThumbUrl)await registerCandidate(u);if(done||tempShown){if(window.__rpThumbUrl)return;continue;}if(await showCandidate(u))return;}}finally{fbBusy=false;}
          // Poster/resources often appear only after the player wakes: keep
          // retrying while the panel is open instead of one shot at click.
          if((!window.__rpThumbUrl||!window.__rpThumbData)&&document.body.contains(th)&&++fbTries<=6)setTimeout(fallback,2000);};
        window.__rpThumbRegister=async()=>{fallback();for(let i=0;i<30&&(!window.__rpThumbUrl||!window.__rpThumbData);i++)await new Promise(r=>setTimeout(r,100));if(window.__rpThumbUrl&&!window.__rpThumbData)await ensureThumbData();return window.__rpThumbUrl||'';};
        const grab=()=>{const vv=videoEl()||v;if(!vv||done)return false;
          try{if(vv.videoWidth&&vv.readyState>=2){const c=document.createElement('canvas');c.width=320;c.height=180;const x=c.getContext('2d');const sc=Math.max(320/vv.videoWidth,180/vv.videoHeight);x.drawImage(vv,(320-vv.videoWidth*sc)/2,(180-vv.videoHeight*sc)/2,vv.videoWidth*sc,vv.videoHeight*sc);
            const d=x.getImageData(0,0,320,180).data;let sum=0;for(let i=0;i<d.length;i+=1600)sum+=d[i]+d[i+1]+d[i+2];
            if(sum>200)return show(c.toDataURL('image/jpeg',.85),true);}}catch(e){}
          return false;};
        if(grab()){fallback();return;} // frame shown; still register a sendable thumb URL
        fallback(); // immediate, in parallel with frame capture below
        const vv=videoEl()||v;if(!vv)return;
        const attempt=()=>{if(done)return;if(grab())return;
          if(++tries>12||!document.body.contains(th)){fallback();return;}setTimeout(attempt,500);};
        ['loadeddata','canplay','seeked','playing'].forEach(ev=>vv.addEventListener(ev,()=>{grab();}));
        // Never force play/pause: that can fight the site player's own
        // inactivity/heartbeat state. Poster/candidates cover paused video.
        setTimeout(attempt,500);
      })();
      let mode='full';const rows=[{s:'',e:''}];
      const modesEl=card.querySelector('#rp-modes'),body=card.querySelector('#rp-body'),err=card.querySelector('#rp-err'),sendBtn=card.querySelector('#rp-send');
      const inputCss='background:#0B0E14;border:1px solid #2E3B55;border-radius:8px;padding:9px 12px;color:#E6EDF7;width:100%;min-width:0;font:14px "Segoe UI",system-ui;text-align:center;box-sizing:border-box';
      function renderModes(){modesEl.innerHTML='';[['full','Full Video'],['clip','Clip'],['multi','Multi-Clip']].forEach(([m,label])=>{const b=document.createElement('button');b.textContent=label;b.style.cssText='flex:1;padding:9px;border:0;border-radius:8px;cursor:pointer;font:600 13px "Segoe UI",system-ui;'+(mode===m?'background:#2563EB;color:#fff':'background:none;color:#B8C4D8');b.onclick=()=>{mode=m;render();};modesEl.appendChild(b);});}
      function clipRow(i){
        const box=document.createElement('div');box.style.cssText='background:#121826;border:1px solid #1E2534;border-radius:12px;padding:14px;margin-top:10px';
        const len=()=>{const s=parseTime(rows[i].s),e=resolveEnd(rows[i].e,durSec);return s!=null&&e!=null&&e>s&&(!durSec||e<=durSec+1)?'Length '+fmt(e-s):'';};const validateRow=()=>{const s=parseTime(rows[i].s),e=resolveEnd(rows[i].e,durSec);if(s!=null&&e!=null&&e<=s)err.textContent='Clip '+(i+1)+': End must be after Start.';else if(/^Clip \d+: End must/.test(err.textContent))err.textContent='';};
        box.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center"><b>Clip '+(i+1)+'</b><span class="rp-len" style="color:#8FA3BF;font-size:13px"></span></div>';
        const line=document.createElement('div');line.style.cssText='display:grid;grid-template-columns:44px 1fr auto auto;gap:8px;margin-top:10px;align-items:center';
        const mk=(label,key)=>{const lab=document.createElement('span');lab.textContent=label;lab.style.cssText='color:#8FA3BF;font-size:13px';const inp=document.createElement('input');inp.value=rows[i][key];inp.style.cssText=inputCss;inp.autocomplete='off';inp.addEventListener('input',()=>{if(key==='e'&&isEndWord(inp.value)){rows[i][key]='end';box.querySelector('.rp-len').textContent=len();totals();validateRow();return;}const masked=maskTime(inp.value);inp.value=masked;rows[i][key]=masked;box.querySelector('.rp-len').textContent=len();totals();validateRow();});inp.addEventListener('blur',()=>{const n=normalizeTime(inp.value);inp.value=n;rows[i][key]=n;box.querySelector('.rp-len').textContent=len();totals();validateRow();});inp.addEventListener('keydown',e=>e.stopPropagation());const now=document.createElement('button');now.textContent='Now';now.title='Use current player time';now.style.cssText='background:#1E2534;color:#B8C4D8;border:0;border-radius:8px;padding:9px 10px;cursor:pointer;font-size:12px';now.onclick=()=>{let best=null;const consider=v=>{if(v&&Number.isFinite(v.currentTime)&&(!best||v.currentTime>best.currentTime))best=v;};document.querySelectorAll('video').forEach(consider);document.querySelectorAll('iframe').forEach(f=>{try{f.contentDocument&&f.contentDocument.querySelectorAll('video').forEach(consider);}catch(e){}});const t=best?best.currentTime:0;rows[i][key]=t>0?fmt(Math.min(t,359999)):'00:00:00';inp.value=rows[i][key];box.querySelector('.rp-len').textContent=len();totals();validateRow();if(!(t>0))toast('المشغل واقف — اتملت 00:00:00');};line.append(lab,inp,now);if(key==='e'){const endBtn=document.createElement('button');endBtn.textContent='End';endBtn.title='Use video end time';endBtn.style.cssText='background:#2563EB;color:#fff;border:0;border-radius:8px;padding:9px 10px;cursor:pointer;font-size:12px;font-weight:600';endBtn.onclick=()=>{const v=videoEl();const d=(v&&Number.isFinite(v.duration)&&v.duration>0)?v.duration:durSec;if(!(d>0)){err.textContent='Clip '+(i+1)+': video duration not detected yet — type an End time.';return;}rows[i][key]=fmt(Math.min(d,359999));inp.value=rows[i][key];box.querySelector('.rp-len').textContent=len();totals();validateRow();};line.appendChild(endBtn);}else line.appendChild(document.createElement('span'));};
        mk('Start','s');mk('End','e');
        if(mode==='multi'&&rows.length>1){const del=document.createElement('button');del.textContent='✕';del.style.cssText='background:none;border:0;color:#F87171;cursor:pointer;font-size:15px';del.onclick=()=>{rows.splice(i,1);render();};line.appendChild(del);}
        box.appendChild(line);box.querySelector('.rp-len').textContent=len();return box;
      }
      const totalsEl=document.createElement('div');totalsEl.style.cssText='display:flex;justify-content:space-between;color:#B8C4D8;font-size:13px;margin-top:12px';
      function totals(){if(mode!=='multi'){totalsEl.textContent='';return;}let n=0,sec=0;rows.forEach(r=>{const s=parseTime(r.s),e=resolveEnd(r.e,durSec);if(s!=null&&e!=null&&e>s&&(!durSec||e<=durSec+1)){n++;sec+=e-s;}});totalsEl.innerHTML='<span>'+n+' clips</span><span>Total clips duration '+fmt(sec)+'</span>';}
      function render(){renderModes();body.innerHTML='';err.textContent='';
        if(mode!=='full'){const list=mode==='clip'?[0]:rows.map((_,i)=>i);list.forEach(i=>body.appendChild(clipRow(i)));
          if(mode==='multi'){const add=document.createElement('button');add.textContent='+ Add clip';add.style.cssText='background:none;border:0;color:#60A5FA;font-size:14px;cursor:pointer;margin-top:14px;padding:0';add.onclick=()=>{rows.push({s:'',e:''});render();};body.appendChild(add);body.appendChild(totalsEl);totals();}}
        sendBtn.textContent=mode==='multi'?'Add clips to Queue':'Add to Queue';}
      const close=()=>{document.querySelectorAll('.recu-down-btn').forEach(b=>b.style.visibility='');document.getElementById('recu-panel-hide-similar')?.remove();wrap.remove();window.dispatchEvent(new Event('rt-similar-layout'));pushStyle.remove();document.body.style.marginRight=prevMargin;document.body.style.transition=prevTransition;document.removeEventListener('keydown',esc,true);};
      const sitePopup=()=>[...document.querySelectorAll('dialog[open],[role="dialog"],[aria-modal="true"],.modal,.popup,.popover,[class*="modal"],[class*="popup"]')].some(el=>!wrap.contains(el)&&el.offsetParent!==null&&el.getBoundingClientRect().width>80&&el.getBoundingClientRect().height>40);
      const esc=e=>{if(e.key!=='Escape')return;if(sitePopup())return;e.stopPropagation();close();};
      document.addEventListener('keydown',esc,true);
      card.querySelector('#rp-x').onclick=close;
      // No outside-click close: clicking/seeking the player must keep panel open.
      sendBtn.onclick=async()=>{
        let spec='full';
        if(mode!=='full'){const list=mode==='clip'?[rows[0]]:rows.filter(r=>r.s.trim()||(r.e.trim()&&!isEndWord(r.e)));
          if(!list.length){err.textContent='Fill at least one clip.';return;}
          const parts=[];
          for(let i=0;i<list.length;i++){const s=parseTime(list[i].s),e=resolveEnd(list[i].e,durSec);
            if(s==null||e==null){err.textContent=isEndWord(list[i].e)&&!durSec?'Clip '+(i+1)+': video duration not detected yet — press Now or type an End time.':'Clip '+(i+1)+': enter a valid Start and End.';return;}if(e<=s){err.textContent='Clip '+(i+1)+': End must be after Start.';return;}
            if(durSec&&e>durSec+1){err.textContent='Clip '+(i+1)+' ends after the video.';return;}
            const fmtT=v=>[Math.floor(v/3600),Math.floor(v%3600/60),v%60].map(x=>String(x).padStart(2,'0')).join(':');parts.push(fmtT(s)+'-'+fmtT(e));}
          spec=mode+':'+parts.join(',');}
        sendBtn.disabled=true;err.textContent='';
        try{if(window.__rpThumbRegister)await Promise.race([window.__rpThumbRegister(),new Promise(r=>setTimeout(r,3000))]);}catch(e){}
        const dup=await new Promise(res=>{try{const req=(typeof GM_xmlhttpRequest==='function')?GM_xmlhttpRequest:(window.__rtGM&&window.__rtGM.xhr);if(!req)return res(null);req({method:'GET',url:'http://127.0.0.1:50708/status?url='+encodeURIComponent(location.href)+'&spec='+encodeURIComponent(spec),headers:{'X-RecuDown-Panel':'1'},timeout:1500,onload:r=>{try{res(JSON.parse(r.responseText||'null'));}catch(e){res(null);}},onerror:()=>res(null),ontimeout:()=>res(null)});}catch(e){res(null);}});
        if(dup&&dup.duplicate){err.textContent='Already in queue — not sent again.'+(dup.reason?' ('+dup.reason+')':'');sendBtn.disabled=false;return;}
        const d=fmt(durSec);
        const a=document.createElement('a');
        const thumbUrl=(()=>{const shown=card.querySelector('#rp-thumb img');if(shown&&/^https?:/i.test(shown.src))return shown.src;if(window.__rpThumbUrl)return window.__rpThumbUrl;const vv=videoEl();if(vv&&vv.poster)return vv.poster;const m=document.querySelector('meta[property="og:image"],meta[name="twitter:image"]');if(m&&m.content)return m.content;const vid=(location.pathname.match(/\/video\/([^/]+)/)||[])[1];try{const r=performance.getEntriesByType('resource').map(e=>e.name).filter(u=>/\.(jpe?g|png|webp)(\?|$)/i.test(u)&&(!vid||u.includes(vid))&&!/logo/i.test(u));if(r.length)return r[r.length-1];}catch(e){}const im=[...document.querySelectorAll('img')].filter(i=>{const b=i.getBoundingClientRect();return b.width>80&&b.height>45&&!/logo|avatar|icon/i.test(i.src||'');}).sort((a,b)=>b.getBoundingClientRect().width-a.getBoundingClientRect().width)[0];return im?(im.currentSrc||im.src||''):'';})();
        // URL + compressed data fallback: the URL alone can be blocked
        // for the app (signed/referrer/protection) even when Firefox
        // shows it, so POST the exact panel picture to localhost first.
        // The recudown:// payload still carries the URL as before.
        let thumbReason='';
        if(window.__rpThumbData){thumbReason=await new Promise(res=>{try{const req=(typeof GM_xmlhttpRequest==='function')?GM_xmlhttpRequest:(window.__rtGM&&window.__rtGM.xhr);if(!req)return res('gm-unavailable');
          req({method:'POST',url:'http://127.0.0.1:50708/thumb',headers:{'X-RecuDown-Panel':'1','Content-Type':'application/json'},timeout:2500,
            data:JSON.stringify({url:location.href,thumb:thumbUrl||'',data:window.__rpThumbData,diag:(window.__rpThumbDiag||[]).slice(-4)}),
            onload:r=>{try{const body=JSON.parse(r.responseText||'null');res(body&&body.ok?'':('app-'+((body&&body.reason)||('http-'+r.status))));}catch(e){res('app-bad-reply');}},
            onerror:()=>res('app-unreachable'),ontimeout:()=>res('app-timeout')});}catch(e){res('gm-throw');}});}
        else thumbReason=thumbUrl?('no-data:'+((window.__rpThumbDiag||[]).slice(-2).join(',')||'unknown')):'no-thumb-found';
        if(thumbReason)try{console.info('[RecuDown thumb] send fallback failed:',thumbReason);}catch(e){}
        const addedTitle=exactTitle();
        const groupClips=(mode==='multi'&&spec.startsWith('multi:'))?spec.slice(6).split(',').filter(Boolean).length:0;
        a.href='recudown://add?url='+encodeURIComponent(location.href)+(d?'&total='+encodeURIComponent(d):'')+'&title='+encodeURIComponent(addedTitle)+(thumbUrl?'&thumb='+encodeURIComponent(thumbUrl):'')+'&spec='+encodeURIComponent(spec)+(groupClips>1?'&group=1':'');
        a.style.display='none';document.body.appendChild(a);a.click();a.remove();
        close();toast((groupClips>1?('✓ اتضافت مجموعة '+groupClips+' مقاطع: '+addedTitle):('✓ اتضاف: '+addedTitle))+(thumbReason?' · الصورة: '+thumbReason:''),4500);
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
    function selectRegion(){return new Promise(resolve=>{const ov=document.createElement('div');ov.style.cssText='position:fixed;inset:0;z-index:2147483646;cursor:crosshair;background:rgba(0,0,0,.2);pointer-events:auto';const sel=document.createElement('div');sel.style.cssText='position:fixed;border:2px solid #22c55e;display:none;pointer-events:none;box-shadow:0 0 0 9999px rgba(0,0,0,.45)';const tip=document.createElement('div');tip.textContent='ارسم مربع حوالين الوش — Esc للإلغاء';tip.style.cssText='position:fixed;left:50%;top:14px;transform:translateX(-50%);background:#111;color:#22c55e;border:1px solid #22c55e;padding:6px 14px;border-radius:6px;font:13px system-ui;pointer-events:none';ov.append(sel,tip);document.body.appendChild(ov);let sx=0,sy=0,drag=false;const kill=r=>{ov.remove();document.removeEventListener('keydown',esc,true);resolve(r);};const esc=e=>{if(e.key==='Escape'){e.stopPropagation();kill(null);}};document.addEventListener('keydown',esc,true);ov.addEventListener('pointerdown',e=>{drag=true;sx=e.clientX;sy=e.clientY;tip.remove();sel.style.display='block';e.preventDefault();e.stopPropagation();},true);ov.addEventListener('pointermove',e=>{if(!drag)return;sel.style.left=Math.min(sx,e.clientX)+'px';sel.style.top=Math.min(sy,e.clientY)+'px';sel.style.width=Math.abs(e.clientX-sx)+'px';sel.style.height=Math.abs(e.clientY-sy)+'px';},true);ov.addEventListener('pointercancel',()=>kill(null),true);ov.addEventListener('pointerup',e=>{if(!drag)return; // ignore release of camera-button click that opened overlay
drag=false;const R={L:Math.min(sx,e.clientX)+scrollX,T:Math.min(sy,e.clientY)+scrollY,R:Math.max(sx,e.clientX)+scrollX,B:Math.max(sy,e.clientY)+scrollY};if(R.R-R.L<12||R.B-R.T<12){kill(null);return;}const tab=window.open('about:blank','_blank');try{if(tab){tab.document.write('<title>CamGirlFinder</title><body style="font:16px system-ui;background:#111;color:#22c55e;padding:24px">بلقط الصورة وبجهز البحث...</body>');tab.document.close();}}catch(e){}R.tab=tab;kill(R);},true);});}
    const canvasBlob=(c,type)=>new Promise(res=>{try{c.toBlob(b=>res(b),type||'image/jpeg',0.92);}catch(e){res(null);}});
    const withTimeout=(pr,ms,fallback)=>Promise.race([Promise.resolve(pr).catch(()=>fallback),new Promise(res=>setTimeout(()=>res(fallback),ms))]);
    const gmBlob=url=>new Promise(res=>{
      const req=(window.__rtGM&&window.__rtGM.xhr)||(typeof GM_xmlhttpRequest==='function'?GM_xmlhttpRequest:null); // loader xhr: direct GM undefined in page-context eval
      if(!req)return res(null);
      setTimeout(()=>res(null),6500); // page-realm GM callbacks can fail silently: never hang capture
      try{req({method:'GET',url,responseType:'blob',timeout:6000,headers:{Accept:'image/*',Referer:location.href},onload:r=>{try{if(!r||(r.status&&r.status!==200))return res(null);const x=r.response;if(x&&x.size>500)return res(x);if(x&&x.byteLength>500)return res(new Blob([x]));if(typeof x==='string'&&x.length>500){const b=new Uint8Array(x.length);for(let i=0;i<x.length;i++)b[i]=x.charCodeAt(i)&255;return res(new Blob([b]));}res(null);}catch(e){res(null);}},onerror:()=>res(null),ontimeout:()=>res(null)});}catch(e){res(null);}
    });
    const fetchBlob=async url=>{
      if(!url)return null;
      // Locked-poster image host often blocks/hangs one path (page fetch
      // CORS/referer vs GM): race both, first real image wins.
      const viaFetch=(async()=>{try{const ctl=new AbortController();const tm=setTimeout(()=>ctl.abort(),6000);const r=await fetch(url,{credentials:'include',signal:ctl.signal});clearTimeout(tm);if(r.ok){const b=await r.blob();if(b.size>500)return b;}}catch(e){}return null;})();
      // CORS image element: poster host may allow anonymous CORS even when
      // fetch/GM bridge fail; readable canvas then crops exactly. Cache-bust
      // retry avoids a cached non-CORS response poisoning the CORS load.
      const viaImg=async()=>{for(const u of [url,url+(url.includes('?')?'&':'?')+'rtcors=1']){const b=await new Promise(res=>{const img=new Image();const tm=setTimeout(()=>res(null),6000);img.crossOrigin='anonymous';img.referrerPolicy='no-referrer';img.onload=async()=>{clearTimeout(tm);try{const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;if(!c.width||!c.height)return res(null);c.getContext('2d').drawImage(img,0,0);const bl=await canvasBlob(c);res(bl&&bl.size>500?bl:null);}catch(e){res(null);}};img.onerror=()=>{clearTimeout(tm);res(null);};img.src=u;});if(b)return b;}return null;};
      return await new Promise(res=>{let left=3,done=false;const fin=b=>{if(done)return;if(b&&b.size>500){done=true;res(b);}else if(--left===0)res(null);};viaFetch.then(fin);gmBlob(url).then(fin);viaImg().then(fin);setTimeout(()=>{if(!done){done=true;res(null);}},7000);});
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
      const cover=((x2-x1)*(y2-y1))/Math.max(1,(R.R-R.L)*(R.B-R.T));
      const centreIn=(R.L+R.R)/2>=cx&&(R.L+R.R)/2<=cx+cw&&(R.T+R.B)/2>=cy&&(R.T+R.B)/2<=cy+ch;
      // Larger box may extend beyond the locked poster/player: crop the
      // exact visible intersection. Off-centre low-cover = wrong candidate.
      if(cover<0.35||(!centreIn&&cover<0.7))return null;
      const kx=bw/cw,ky=bh/ch;
      const sw=(x2-x1)*kx,sh=(y2-y1)*ky;
      // Exact selected region: selection and element rects are CSS pixels
      // (devicePixelRatio cancels), source coords use intrinsic bw/bh via
      // kx/ky. Output keeps the SELECTION aspect, never sw/sh: object-fit
      // fill / storyboard sheets have kx!=ky and produced a wide black
      // strip (no face) instead of the green box the user drew.
      const selW=x2-x1,selH=y2-y1;
      const scale=Math.min(4,1600/Math.max(selW,selH),Math.max(1,480/Math.max(selW,selH)));
      const c=document.createElement('canvas');
      c.width=Math.max(64,Math.round(selW*scale));c.height=Math.max(64,Math.round(selH*scale));
      try{const ctx=c.getContext('2d');ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(bmp,(x1-cx)*kx,(y1-cy)*ky,sw,sh,0,0,c.width,c.height);
        // Reject black/solid before upload: paused/undecoded video frames
        // are black; returning null makes capture retry thumbnail/poster.
        const d=ctx.getImageData(0,0,c.width,c.height).data;let sum=0,sum2=0,bright=0,dark=0,n=0;
        for(let i=0;i<d.length;i+=16){const lum=(d[i]+d[i+1]+d[i+2])/3;sum+=lum;sum2+=lum*lum;if(lum>24)bright++;if(lum<12)dark++;n++;}
        const mean=sum/n,variance=sum2/n-mean*mean;
        if(mean<18||bright/n<0.08||dark/n>0.92||variance<12)return null; // mostly-black crop never uploads
      }catch(e){return null;}
      const b=await canvasBlob(c);
      if(b&&b.size>300){try{b.__rtCropRect={L:x1,T:y1,R:x2,B:y2};}catch(e){}return b;}
      return null;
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
      // Locked poster page: no decoded frame, poster/contact-sheet is the
      // only image. Try page-level poster/thumbnail candidates mapped onto
      // the player rect first (video poster, og:image, JSON-LD, embedded
      // storyboard URLs, loaded image resources for this video id).
      const posterFirst=async()=>{
        const anchor=videoEl()||anchorEl();if(!anchor)return null;
        const ar=docRect(anchor);
        if(Math.min(R.R,ar.right)-Math.max(R.L,ar.left)<=6||Math.min(R.B,ar.bottom)-Math.max(R.T,ar.top)<=6)return null;
        const urls=[],seen=new Set();
        const push=u=>{if(!u)return;try{const abs=new URL(String(u).replace(/\\\//g,'/'),location.href).href;if(!seen.has(abs)&&!/\.(mp4|webm|m3u8|mpd)(\?|$)/i.test(abs)){seen.add(abs);urls.push(abs);}}catch(e){}};
        document.querySelectorAll('video[poster]').forEach(v=>push(v.poster));
        document.querySelectorAll('meta[property="og:image"],meta[name="twitter:image"],meta[property="og:image:secure_url"]').forEach(m=>push(m.content));
        document.querySelectorAll('script[type="application/ld+json"]').forEach(sc=>{try{const j=JSON.parse(sc.textContent);(Array.isArray(j)?j:[j]).forEach(o=>{if(o&&o.thumbnailUrl)(Array.isArray(o.thumbnailUrl)?o.thumbnailUrl:[o.thumbnailUrl]).forEach(push);});}catch(e){}});
        const vid=(location.pathname.match(/\/video\/([^/]+)/)||[])[1]||'';
        try{document.querySelectorAll('script:not([src])').forEach(sc=>{const t=(sc.textContent||'').slice(0,250000);for(const m of t.matchAll(/https?:\\?\/\\?\/[^\s"'<>]+?\.(?:jpe?g|png|webp)(?:\?[^\s"'<>]*)?/gi)){const u=m[0];if((vid&&u.includes(vid))||/thumb|preview|storyboard|poster|snapshot/i.test(u))push(u);if(urls.length>=12)return;}});}catch(e){}
        try{performance.getEntriesByType('resource').map(e=>e.name).filter(u=>/\.(jpe?g|png|webp)(\?|$)/i.test(u)&&(!vid||u.includes(vid))&&!/logo|avatar|icon/i.test(u)).slice(-8).forEach(push);}catch(e){}
        const acs=getComputedStyle(anchor),afit=(anchor.tagName==='IMG'||anchor.tagName==='VIDEO')?(acs.objectFit||'fill'):'cover';
        const fetched=await Promise.all(urls.slice(0,8).map(async url=>({url,blob:await withTimeout(fetchBlob(url),7000,null)})));
        for(const {blob} of fetched){if(!blob)continue;const bmp=await bitmapOf(blob);if(!bmp)continue;const b=await cropBitmap(bmp,R,ar,afit,acs,false);if(b)return b;}
        return null;
      };
      // Direct decoded video frame first: never storyboard/poster when the
      // player frame itself is available and intersects the selection.
      const v=videoEl();
      if(v&&v.videoWidth&&v.readyState>=2){
        const vr=docRect(v);
        if(Math.min(R.R,vr.right)-Math.max(R.L,vr.left)>6&&Math.min(R.B,vr.bottom)-Math.max(R.T,vr.top)>6){
          const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;
          try{c.getContext('2d').drawImage(v,0,0);const bmp=await bitmapOf(await canvasBlob(c));const b=bmp&&await cropBitmap(bmp,R,vr,getComputedStyle(v).objectFit||'fill',getComputedStyle(v),false);if(b)return b;}catch(e){}
        }
      }
      const lockedPoster=await posterFirst();if(lockedPoster)return lockedPoster; // locked/no-frame poster/contact-sheet crop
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
        const pushCand=(url,node,isBg)=>{if(!url)return;let abs;try{abs=new URL(url,location.href).href;}catch(e){return;}if(/\.(mp4|webm|m3u8|mpd)(\?|$)/i.test(abs))return;const key=abs+'|'+(node===el?'self':(node.tagName||''));if(seenU.has(key))return;seenU.add(key);cand.push({url:abs,node,isBg:!!isBg});}; // never fetch the video file as an image candidate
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
        // Poster/thumbnail/contact-sheet candidates first; fetch in
        // parallel (sequential 4.5s timeouts blew the capture deadline on
        // locked pages) but crop strictly in priority order, so no
        // wrong source can win a race.
        const candScore=cd=>{let sc=0;if(/poster|thumb|preview|storyboard|snapshot|cover/i.test(cd.url))sc+=50;if(cd.node.tagName==='VIDEO')sc+=30;if(cd.node.tagName==='IMG')sc+=25;if(cd.isBg)sc+=10;if(/\.(jpe?g|png|webp|avif)(\?|$)/i.test(cd.url))sc+=10;return sc;};
        cand.sort((a,b)=>candScore(b)-candScore(a));
        const fetchedCand=await Promise.all(cand.slice(0,8).map(async cd=>({...cd,blob:await withTimeout(fetchBlob(cd.url),7000,null)})));
        for(const {node:nd,isBg,blob} of fetchedCand){
          if(!blob)continue;
          const bmp=await bitmapOf(blob);if(!bmp)continue;
          const nr=docRect(nd),ncs=getComputedStyle(nd);
          const nfit=nd.tagName==='IMG'||nd.tagName==='VIDEO'?(ncs.objectFit||'fill'):'fill';
          const b=await cropBitmap(bmp,R,nr.width>10?nr:r,nfit,ncs,isBg);
          if(b)return b;
        }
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
      const goSearch=()=>{try{if(tab&&!tab.closed){tab.location.href='https://camgirlfinder.net/search#rtframe=1';return tab;}}catch(e){}return window.open('https://camgirlfinder.net/search#rtframe=1','_blank');};
      try{
        try{if(window.__rtGM&&window.__rtGM.del)window.__rtGM.del('fcf_frame');else if(typeof GM_deleteValue==='function')GM_deleteValue('fcf_frame');}catch(e){} // clear stale frame before capture
        toast('بلقط الصورة...');
        let blob=await withTimeout(captureCanvas(R),20000,null); // locked poster candidates fetch in parallel, still bounded
        if(blob){try{const vb=await bitmapOf(blob),vw=vb&&(vb.width||vb.naturalWidth),vh=vb&&(vb.height||vb.naturalHeight),cr=blob.__rtCropRect||R,selA=(cr.R-cr.L)/Math.max(1,cr.B-cr.T);if(!vw||!vh||Math.abs((vw/vh)-selA)/selA>0.25)blob=null;}catch(e){blob=null;}} // aspect must match actual cropped region
        if(!blob||blob.size<300){toast('مقدرتش ألقط — جرّب مربع حوالين الوش في الملصق');try{if(tab&&!tab.closed&&tab.document&&tab.document.body)tab.document.body.textContent='مقدرتش ألقط الصورة من الملصق. ارجع لتبويب الفيديو وجرّب مربع حوالين الوش.';}catch(e){}return;} // never open CamGirlFinder empty
        let copied=false;
        try{const bmp=await bitmapOf(blob);const c=document.createElement('canvas');c.width=bmp.width||bmp.naturalWidth;c.height=bmp.height||bmp.naturalHeight;c.getContext('2d').drawImage(bmp,0,0);const png=await canvasBlob(c,'image/png');await withTimeout(navigator.clipboard.write([new ClipboardItem({'image/png':png})]),3000,null);copied=true;}catch(e){}
        let stored=false,b64='';
        try{const dataUrl=await new Promise(res=>{const fr=new FileReader();fr.onload=()=>res(String(fr.result));fr.onerror=()=>res('');fr.readAsDataURL(blob);});b64=dataUrl.split(',')[1]||'';}catch(e){}
        try{if(b64&&((window.__rtGM&&window.__rtGM.set)||typeof GM_setValue==='function')){const payload={data:b64,type:blob.type||'image/jpeg',ts:Date.now()};(window.__rtGM&&window.__rtGM.set?window.__rtGM.set:GM_setValue)('fcf_frame',payload);
          const back=(window.__rtGM&&window.__rtGM.get)?window.__rtGM.get('fcf_frame',null):(typeof GM_getValue==='function'?GM_getValue('fcf_frame',null):null);
          stored=!!(back&&back.data===b64);}}catch(e){}
        const searchTab=goSearch()||tab;
        if(b64&&searchTab){ // direct handoff: GM storage alone is unreliable cross-tab in Firefox private
          const payload={__rtFrame:1,data:b64,type:blob.type||'image/jpeg',ts:Date.now()};
          let tries=0;const iv=setInterval(()=>{tries++;
            try{if(searchTab.closed||tries>50){clearInterval(iv);window.removeEventListener('message',onAck);return;}
              searchTab.postMessage(payload,'https://camgirlfinder.net');}catch(e){}
          },500);
          const onAck=ev=>{if(ev.origin==='https://camgirlfinder.net'&&ev.data&&ev.data.__rtFrameAck===1){clearInterval(iv);window.removeEventListener('message',onAck);}};
          window.addEventListener('message',onAck);
          stored=true;
        }
        toast(stored?'بيبحث بالصورة تلقائيًا...':(copied?'اتنسخت الصورة — الصقها في البحث':'افتح البحث والصق الصورة'));
      }catch(e){toast('مقدرتش ألقط الفريم — جرّب تاني');try{if(tab&&!tab.closed&&tab.document&&tab.document.body)tab.document.body.textContent='مقدرتش ألقط الصورة. ارجع لتبويب الفيديو وجرّب الكاميرا تاني.';}catch(e2){}} // no empty search tab
    }
    const ICON={
      download:'<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v11"/><path d="m6.5 9.5 5.5 5.5 5.5-5.5"/><path d="M4 19h16"/></svg>',
      camera:'<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-2.5h6L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z"/><circle cx="12" cy="13.5" r="3.4"/></svg>',
      history:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 5.5A8.5 8.5 0 1 1 3.6 13"/><path d="M3.5 4v5h5"/><path d="M12 8v4.5l3 1.8"/></svg>',
      eye:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-3px"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg>'
    };
    function makeBtn(cls,html,title,action,iconOnly){
      const b=document.createElement('button');b.type='button';b.className=cls;b.innerHTML=html;b.title=title;b.setAttribute('aria-label',title);
      const palette={'recu-cam-btn':['#2dcdff','#00a0d2','#7ddcff'],'recu-down-btn':['#87d755','#5aaa28','#b7e986'],'recu-similar-btn':['#b45fd6','#a046c8','#d8a6ec'],'recu-last-btn':['#55b6ff','#1e96f0','#9bd7ff']}[cls]||['#2dcdff','#00a0d2','#7ddcff'];
      b.style.cssText='position:static;display:inline-flex;align-items:center;justify-content:center;gap:7px;'
        +(iconOnly?'width:44px;height:44px;padding:0;':'padding:9px 16px;')
        +'border:1px solid '+palette[2]+';border-radius:999px;background:linear-gradient(180deg,'+palette[0]+','+palette[1]+');color:#fff;font:700 13px system-ui;cursor:pointer;box-shadow:0 8px 20px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.45);pointer-events:auto;touch-action:manipulation;user-select:none;text-shadow:0 1px 2px rgba(0,0,0,.35)';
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
      box.style.cssText='position:fixed;z-index:2147483640;display:flex;flex-direction:column;align-items:flex-end;gap:8px;pointer-events:none';
      box.append(
        makeBtn('recu-down-btn',ICON.download,'Add this video to RecuDownloader',()=>openPanel(),true),
        makeBtn('recu-similar-btn','Similar '+ICON.eye,'Similar',()=>window.__rtSimilar&&window.__rtSimilar.toggle(),false),
        makeBtn('recu-last-btn',ICON.history,'Go to last page of Recent recordings',b=>goLast(b),true),
        makeBtn('recu-cam-btn',ICON.camera,'Capture face region (Alt+click = full frame), copy image, open CamGirlFinder',(b,e)=>camera(!!e.altKey),true)
      );
      (document.body||document.documentElement).appendChild(box);return box;
    }
    // Video-page background budget: the site player has its own
    // inactivity/connection watchdog. Do not scan the whole DOM or mutate
    // button styles on every player mutation. Cache the anchor, throttle
    // structural checks, ignore our own UI mutations, and disconnect the
    // observer once the buttons are stable. Scroll/resize only reposition
    // the camera button (or rebuild once if the site removed our UI).
    let cachedAnchor=null,lastEnsure=0,ensureTimer=0,stableChecks=0,actionsObserver=null;
    // Camera/download anchor INSIDE the player top corners: recomputed
    // from the player rect on every scroll/resize frame (never captured
    // once at a scrolled position, which left them at the player bottom).
    // Visible immediately at page top; hidden when the player top spot
    // leaves the viewport. Anchor re-evaluated so a late <video> wins
    // over an early poster/grid image.
    function positionCamera(){
      const top=document.getElementById('recu-actions-top');
      if(!top)return false;
      const fresh=anchorEl();
      if(fresh&&(fresh.tagName==='VIDEO'||!cachedAnchor||!cachedAnchor.isConnected||cachedAnchor.tagName!=='VIDEO'))cachedAnchor=fresh;
      if(!cachedAnchor)return false;
      const cam=top.querySelector('.recu-cam-btn'),down=top.querySelector('.recu-down-btn');
      if(!cam||!down)return false;
      const r=cachedAnchor.getBoundingClientRect();
      const btnTop=r.top+12, camLeft=r.left+12, downCx=r.right-12-22;
      cam.style.left=camLeft+'px';cam.style.top=btnTop+'px';
      down.style.left='auto';down.style.right=Math.max(8,innerWidth-r.right+12)+'px';down.style.top=btnTop+'px';
      const spotVisible=r.width>=160&&r.height>=90&&btnTop>=0&&btnTop+44<=innerHeight&&camLeft>=0&&r.right<=innerWidth+44;
      cam.style.visibility=spotVisible?'':'hidden';
      let downShow=spotVisible&&!document.getElementById('recu-panel');
      if(downShow){ // never over the Similar panel: hide, do not move
        const sim=document.getElementById('rt-similar');
        const sr=sim&&sim.style.display!=='none'&&getComputedStyle(sim).display!=='none'?sim.getBoundingClientRect():null;
        if(sr&&sr.width>0&&downCx+22>sr.left&&downCx-22<sr.right&&btnTop+44>sr.top&&btnTop<sr.bottom)downShow=false;
      }
      down.style.visibility=downShow?'':'hidden';
      return spotVisible;
    }
    function ensure(force){
      if(!document.body&&!document.documentElement)return; // place immediately even if tab hidden at load
      const now=Date.now();
      if(!force&&now-lastEnsure<2000){
        if(!ensureTimer)ensureTimer=setTimeout(()=>{ensureTimer=0;ensure(false);},2000-(now-lastEnsure));
        return;
      }
      lastEnsure=now;
      const show=isVideo()||!!performer();
      let top=document.getElementById('recu-actions-top'),bottom=document.getElementById('recu-actions-bottom');
      if(!show){top&&top.remove();bottom&&bottom.remove();cachedAnchor=null;return;}
      if(/\/video\//.test(location.pathname)){bottom&&bottom.remove();bottom=null;}
      else{
        bottom=makeStack('recu-actions-bottom');
        if(bottom.dataset.rtPlaced!=='1'){
          bottom.dataset.rtPlaced='1';bottom.style.right='24px';bottom.style.bottom='24px';bottom.style.top='auto';
          bottom.querySelector('.recu-down-btn').style.display='none';bottom.querySelector('.recu-cam-btn').style.display='none'; // camera only over video; Last Recent bottom-right fixed
        }
      }
      const a=(cachedAnchor&&cachedAnchor.isConnected)?cachedAnchor:anchorEl();
      cachedAnchor=a||null;
      if(isVideo()&&a){
        top=makeStack('recu-actions-top');
        if(top.dataset.rtPlaced!=='1'){
          top.dataset.rtPlaced='1';top.style.top='auto';top.style.bottom='24px';top.style.right='24px';top.style.display='flex';
          // Style 2 positions: camera fixed top-left over video, download
          // top-right over video; Similar + Last Recent stay bottom-right.
          const cam=top.querySelector('.recu-cam-btn');cam.style.position='fixed';
          const down=top.querySelector('.recu-down-btn');down.style.position='fixed';down.style.left='auto';
        }
        positionCamera();
        stableChecks++;
        if(stableChecks>=2&&actionsObserver){actionsObserver.disconnect();actionsObserver=null;}
      }else if(isVideo()){
        // Similar + Last Recent appear immediately, before player anchor
        // exists; camera/download stay hidden until anchored over video.
        stableChecks=0;
        top=makeStack('recu-actions-top');
        if(top.dataset.rtPlaced!=='1'){top.dataset.rtPlaced='1';top.style.top='auto';top.style.bottom='24px';top.style.right='24px';top.style.display='flex';
          const cam=top.querySelector('.recu-cam-btn');cam.style.position='fixed';cam.style.visibility='hidden';
          const down=top.querySelector('.recu-down-btn');down.style.position='fixed';down.style.left='auto';down.style.visibility='hidden';}
      }else{
        stableChecks=0;
        if(top)top.remove();
      }
    }
    let raf=0;const schedulePosition=()=>{
      if(raf)return;
      raf=requestAnimationFrame(()=>{
        raf=0;
        const top=document.getElementById('recu-actions-top');
        if(isVideo()&&(!top||!cachedAnchor||!cachedAnchor.isConnected))ensure(false);
        else positionCamera();
      });
    };
    window.addEventListener('scroll',schedulePosition,{passive:true});
    window.addEventListener('resize',schedulePosition,{passive:true});
    window.addEventListener('rt-similar-layout',schedulePosition); // re-anchor download when Similar opens/closes
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)ensure(true);});
    let mutationTimer=0;
    actionsObserver=new MutationObserver(records=>{
      // Ignore mutations caused by our buttons/panel/Similar/toast; player
      // and recommendation churn is debounced + throttled by ensure().
      const ours=records.every(r=>{
        const el=r.target&&r.target.nodeType===1?r.target:r.target&&r.target.parentElement;
        return !!(el&&el.closest&&el.closest('#recu-actions-top,#recu-actions-bottom,#recu-panel,#rt-similar,#recu-actions-toast'));
      });
      if(ours)return;
      clearTimeout(mutationTimer);
      mutationTimer=setTimeout(()=>ensure(false),1000);
    });
    actionsObserver.observe(document.documentElement,{childList:true,subtree:true});
    const bootEnsure=()=>{ensure(true);[100,300,600,1200,2500,5000].forEach(ms=>setTimeout(()=>{ensure(true);if(isVideo())positionCamera();},ms));};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bootEnsure,{once:true});else bootEnsure();
  })();

  // Similar accounts panel only. No hiding of site sections.
  // Builds its own panel; never moves the site's DOM.
  (()=>{
    if(!IS_RECU||window.top!==window.self)return;
    const isVideo=/\/video\/[^/]+/.test(location.pathname);
    const parts=location.pathname.split('/').filter(Boolean);
    // Performer videos list pages (Recent/Viewed/Liked/Bookmarked tabs,
    // e.g. /performer/<name>/likes) auto-show Similar too, same safe
    // delayed/spaced fetch as the play page. Not /similar itself, not
    // the performers index.
    const listTab=/^(latest|views|likes|bookmarked|bookmarks|recent|videos|recordings|all|clips)$/i;
    const isPerformerList=!isVideo&&((parts[0]==='performer'&&!!parts[1]&&(parts.length===2||listTab.test(parts[2]||'')))||
      (!!parts[0]&&!/^(performer|performers|search|login|similar|type|tag|tags)$/i.test(parts[0])&&(parts.length===1||listTab.test(parts[1]||''))));
    const autoShow=isVideo||isPerformerList;
    const current=(parts[0]==='performer'?parts[1]:(parts[1]==='video'||listTab.test(parts[1]||'')?parts[0]:''))||'';
    if(!current)return;
    const dec=v=>{try{return decodeURIComponent(v);}catch(e){return v;}};
    const me=dec(current).toLowerCase();
    const accounts=new Map(); // lowercase name -> {name,thumb}
    const fetched=new Set();
    let state='idle', open=autoShow, clicks=0, lastClick=0, panel=null, drawn='', lastRender=0, renderTimer=0, attempts=0, waitAttempts=0, loadingNow=false, loadTimer=0, loadStarted=0; // auto-show on video + performer list pages, fetch delayed+spaced below

    const vidName=a=>{
      let p='';try{p=new URL(a.getAttribute('href')||'',location.origin).pathname;}catch(e){return '';}
      const m=p.match(/^\/performer\/([^/]+)\/video\//)||p.match(/^\/([^/]+)\/video\//);
      return m?dec(m[1]):'';
    };
    const SIM_HEAD=/^\s*(?:Similar(?:\s+Recordings|\s+Performers|\s+Models|\s+to\s+.+)?|Performer\s+.+\s+Similar\s+Recordings)\s*$/i; // section + dedicated-page titles (karin_lover)
    const sectionOf=doc=>{
      const h=[...doc.querySelectorAll('h1,h2,h3,h4,h5,div,span,p')].find(e=>SIM_HEAD.test(e.textContent||''));
      for(let el=h&&h.parentElement,i=0;el&&i<8;i++,el=el.parentElement){
        if(el===doc.body||el.tagName==='MAIN')return null; // too broad: addAfterHeading bounds by next heading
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
    const addName=(n,a)=>{if(!n||n.toLowerCase()===me)return;const k=n.toLowerCase(),old=accounts.get(k),thumb=a?thumbIn(a):'';
      if(!old){if(accounts.size<60)accounts.set(k,{name:n,thumb});}else if(!old.thumb&&thumb)old.thumb=thumb;};
    const addFrom=root=>{
      const chrome=a=>a.closest&&a.closest('header,footer,nav,aside');
      root.querySelectorAll('a[href*="/video/"]').forEach(a=>{if(!chrome(a))addName(vidName(a),a);});
      // Similar page/section may link performer pages, not videos.
      root.querySelectorAll('a[href]').forEach(a=>{if(chrome(a))return;let p='';try{p=new URL(a.getAttribute('href')||'',location.origin).pathname;}catch(e){return;}
        const m=p.match(/^\/performer\/([^/]+)(?:\/|$)/)||p.match(/^\/([^/]+)\/(?:likes|latest|views|bookmarked|videos|recordings)(?:\/|$)/);
        if(m&&!/^(performer|performers|search|login|similar|type|tag|tags)$/i.test(m[1]))addName(dec(m[1]),a);});
    };
    const addAfterHeading=doc=>{ // section container too deep/body: links after Similar heading, before next heading
      const h=[...doc.querySelectorAll('h1,h2,h3,h4')].find(e=>SIM_HEAD.test(e.textContent||''));
      if(!h)return;
      const nextH=[...doc.querySelectorAll('h1,h2,h3,h4')].find(e=>e!==h&&(h.compareDocumentPosition(e)&Node.DOCUMENT_POSITION_FOLLOWING)&&(e.textContent||'').trim().length>2);
      const inRange=a=>(h.compareDocumentPosition(a)&Node.DOCUMENT_POSITION_FOLLOWING)&&(!nextH||(a.compareDocumentPosition(nextH)&Node.DOCUMENT_POSITION_FOLLOWING));
      doc.querySelectorAll('a[href]').forEach(a=>{if(!inRange(a)||(a.closest&&a.closest('header,footer,nav,aside')))return;const n=vidName(a);if(n){addName(n,a);return;}
        let p='';try{p=new URL(a.getAttribute('href')||'',location.origin).pathname;}catch(e){return;}
        const m=p.match(/^\/performer\/([^/]+)(?:\/|$)/);if(m)addName(dec(m[1]),a);});
    };
    // Similar accounts come ONLY from the Similar section or the dedicated
    // /similar page. Never whole-page body, Recommended, her own recordings
    // (likes) or embedded page data: anny_jones_ Similar is hanna_gh1 only,
    // whole-page scraping filled the panel to the 60 cap with strangers.
    const addSimilarDoc=(doc,url)=>{
      const before=accounts.size;
      const sec=sectionOf(doc);if(sec)addFrom(sec);
      if(accounts.size===before)addAfterHeading(doc);
      if(accounts.size!==before)return true;
      let path='';try{path=new URL(url,location.origin).pathname;}catch(e){}
      const head=[...doc.querySelectorAll('h1,h2,h3')].some(e=>SIM_HEAD.test(e.textContent||''));
      if(/\/similar\/?$/.test(path)&&head){addFrom(doc.querySelector('main')||doc.body);return accounts.size!==before;}
      return false;
    };
    const similarUrls=()=>{ // exact Similar link first; generic See-all of other sections excluded
      const urls=[],seen=new Set();const push=u=>{try{const abs=new URL(u,location.origin).href;if(!seen.has(abs)){seen.add(abs);urls.push(abs);}}catch(e){}};
      document.querySelectorAll('a[href]').forEach(a=>{const href=a.getAttribute('href')||'',txt=(a.textContent||'').trim();
        let path='';try{path=new URL(href,location.origin).pathname;}catch(e){return;}
        if(/\/similar\/?$/.test(path)||/^\W*similar\b/i.test(txt))push(href);});
      push(location.origin+'/performer/'+encodeURIComponent(current)+'/similar'); // canonical only; /<name>/similar is a 404 Trending page
      return urls.slice(0,6);
    };
    const getDoc=async url=>{ // hard 8s timeout incl. body, older Firefox too
      const ctl=new AbortController();const tm=setTimeout(()=>ctl.abort(),8000);
      const work=(async()=>{const r=await fetch(url,{credentials:'same-origin',signal:ctl.signal});if(!r.ok)throw new Error('HTTP '+r.status);return new DOMParser().parseFromString(await r.text(),'text/html');})();
      const gmDoc=()=>new Promise((res,rej)=>{const req=(typeof GM_xmlhttpRequest==='function')?GM_xmlhttpRequest:(window.__rtGM&&window.__rtGM.xhr); // loader xhr + postMessage bridge: direct GM undefined in page-context eval (sneakypear Similar root)
        const bridge=()=>{const id='sim'+Date.now()+Math.random();const onMsg=ev=>{const d=ev.data;if(d&&d.__rtRes===1&&d.id===id){window.removeEventListener('message',onMsg);if(d.ok&&d.text)res(new DOMParser().parseFromString(d.text,'text/html'));else rej(new Error('bridge HTTP '+d.status));}};window.addEventListener('message',onMsg);window.postMessage({__rtReq:1,id,url,timeout:8000},'*');setTimeout(()=>{window.removeEventListener('message',onMsg);rej(new Error('bridge timeout'));},9000);};
        if(!req)return bridge();
        try{req({method:'GET',url,timeout:8000,headers:{Accept:'text/html'},onload:r=>{if(r&&r.status>=200&&r.status<300&&r.responseText)res(new DOMParser().parseFromString(r.responseText,'text/html'));else bridge();},onerror:()=>bridge(),ontimeout:()=>bridge()});}catch(e2){bridge();}});
      const docBlocked=doc=>{const txt=(doc.body&&doc.body.innerText||'').slice(0,4000);
        return /cloudflare|attention required|refresh the page|sign in to continue|log in to continue/i.test(txt)||!doc.querySelector('a[href*="/video/"],a[href*="/performer/"]');};
      try{const doc=await Promise.race([work,new Promise((_,rej)=>setTimeout(()=>rej(new Error('timeout')),8500))]);
        if(docBlocked(doc)){try{return await gmDoc();}catch(e){return doc;}} // 200 protection/login page parses empty: GM path
        return doc;}
      catch(e){return await gmDoc();} // page fetch blocked (sneakypear retry kept failing): GM path
      finally{clearTimeout(tm);}
    };
    const btns=()=>document.querySelectorAll('.recu-similar-btn');
    const label=()=>{
      const suffix=(state==='loading'||(autoShow&&state==='idle'))?' …':state==='ready'&&accounts.size?' '+accounts.size:'';
      const t='Similar <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="vertical-align:-3px"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg>'+suffix;
      btns().forEach(b=>{if(b.innerHTML!==t)b.innerHTML=t;});
    };
    const place=()=>{
      const stack=document.getElementById(isVideo?'recu-actions-top':'recu-actions-bottom');
      if(false){}else{
        const h=stack?stack.getBoundingClientRect().height:120;
        panel.style.right='24px';panel.style.bottom=h+34+'px';panel.style.width='min(210px,calc(100vw - 48px))';
        panel.style.maxHeight=Math.max(150,innerHeight-h-60)+'px';
      }
    };
    const render=()=>{
      label();
      if(!open){if(panel)panel.style.display='none';window.dispatchEvent(new Event('rt-similar-layout'));return;}
      if(!panel){
        panel=document.createElement('div');panel.id='rt-similar';
        panel.style.cssText='position:fixed;overflow-y:auto;overscroll-behavior:contain;z-index:2147483646;background:#000;border:1px solid #333;border-radius:10px;padding:8px;box-sizing:border-box;color:#eee;font:14px system-ui';
      }
      if(!panel.isConnected)(document.body||document.documentElement).appendChild(panel);
      const show=open; // Similar panel appears immediately; fetch stays delayed/spaced
      panel.style.display=show?'block':'none';
      if(!show){window.dispatchEvent(new Event('rt-similar-layout'));return;}
      place();window.dispatchEvent(new Event('rt-similar-layout'));
      const sig=state+'|'+[...accounts.values()].map(x=>x.name+x.thumb).join();
      if(sig===drawn)return;drawn=sig;
      panel.textContent='';
      if(!accounts.size){
        if(state==='loading'||state==='idle'){panel.textContent='بيحمّل…';return;}
        panel.textContent=state==='error'?'المشابه ما اتحمّلش.':'ما لقيتش قسم Similar.';
        const rb=document.createElement('button');rb.type='button';rb.textContent='إعادة المحاولة';
        rb.style.cssText='display:block;margin:8px auto 2px;padding:7px 14px;border:1px solid #d8a6ec;border-radius:999px;background:#a046c8;color:#fff;font:700 13px system-ui;cursor:pointer';
        rb.onclick=()=>{attempts=0;waitAttempts=0;fetched.clear();state='idle';drawn='';loadForList();}; // manual retry is a fresh attempt
        panel.appendChild(rb);return;}
      const grid=document.createElement('div');
      grid.style.cssText='display:grid;grid-template-columns:1fr;gap:8px'; // one Similar card per row
      panel.appendChild(grid);
      for(const {name,thumb} of accounts.values()){
        const a=document.createElement('a');a.href=location.origin+'/performer/'+encodeURIComponent(name)+'/likes';a.title=name;
        a.style.cssText='display:block;min-width:0;color:#ff8c00;text-align:center;text-decoration:none';
        if(thumb){
          const w=document.createElement('div');w.style.cssText='position:relative;aspect-ratio:16/9;overflow:hidden;border-radius:6px;background:#111';
          const im=document.createElement('img');im.alt=name;im.loading='lazy';
          im.style.cssText='position:absolute;left:0;top:0;width:400%;height:400%;max-width:none;object-fit:cover;object-position:0 0';
          im.onload=()=>{if(im.naturalWidth<640){im.style.width=im.style.height='100%';}};
          im.onerror=()=>w.remove();im.src=thumb;w.appendChild(im);a.appendChild(w);
        }
        const s=document.createElement('span');s.textContent=name;
        s.style.cssText='display:block;font-size:12px;font-weight:600;line-height:1.35;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
        a.appendChild(s);grid.appendChild(a);
      }
    };
    const dialogVisible=()=>[...document.querySelectorAll('[role=dialog],dialog')].some(el=>el.offsetParent!==null&&/refresh the page|inactiv/i.test(el.textContent||''));
    const waitSafe=async ms=>{ // pause hidden, stop on site refresh dialog
      let left=ms;
      while(left>0){
        if(dialogVisible())return false;
        if(document.hidden){await new Promise(r=>setTimeout(r,1000));continue;}
        const step=Math.min(left,250);await new Promise(r=>setTimeout(r,step));left-=step;
      }
      return !dialogVisible();
    };
    const renderThrottled=()=>{ // incremental render, at most once per 1200ms
      const now=Date.now();
      if(now-lastRender>=1200){lastRender=now;render();return;}
      if(!renderTimer)renderTimer=setTimeout(()=>{renderTimer=0;lastRender=Date.now();render();},1200-(now-lastRender));
    };
    const cacheKey='rt-similar3:'+me; // v4.9.89: old cache may hold preview-only/stranger lists
    const cacheLoad=()=>{try{const c=JSON.parse(sessionStorage.getItem(cacheKey)||'null');
      if(c&&Date.now()-c.t<600000&&Array.isArray(c.items)){c.items.slice(0,60).forEach(x=>accounts.set(x.name.toLowerCase(),x));return accounts.size>0;}}catch(e){}return false;};
    const cacheSave=()=>{try{sessionStorage.setItem(cacheKey,JSON.stringify({t:Date.now(),items:[...accounts.values()].slice(0,60)}));}catch(e){}};
    const scheduleLoad=ms=>{clearTimeout(loadTimer);loadTimer=setTimeout(()=>{if(open&&state!=='ready')loadForList();},ms);}; // retry never dropped by loading state; loadingNow guard reschedules
    const loadForList=async()=>{
      if(state==='ready')return;
      if(loadingNow){scheduleLoad(3000);return;} // watchdog/manual retry never races the in-flight load
      if((document.hidden||dialogVisible())&&waitAttempts<2){waitAttempts++;scheduleLoad(3000);render();return;} // bounded hidden/dialog wait, does not burn fetch attempts
      attempts++;loadStarted=Date.now();loadingNow=true;
      state='loading';drawn='';render();
      const gen=loadStarted;const watchdog=setTimeout(()=>{if(state==='loading'&&loadStarted===gen){state=accounts.size?'ready':'error';drawn='';render();if(state==='error'&&attempts<3)scheduleLoad(5000);}},15000); // hard deadline, never بيحمّل forever
      try{const sec=sectionOf(document);if(sec)addFrom(sec);if(!accounts.size)addAfterHeading(document);if(accounts.size){renderThrottled();cacheSave();}}catch(e){}
      try{
        for(const startUrl of similarUrls()){
          if(accounts.size>=25)break;
          let url=startUrl;
          for(let page=0;page<10&&url;page++){
            if(page>0){
              // Space same-origin page fetches so Similar cannot compete with
              // the player connection/heartbeat; pause while tab is hidden.
              if(!await waitSafe(900))break; // 900ms+ between pages, hidden pauses, dialog stops
            }
            if(dialogVisible())break;
            const before=accounts.size;
            const doc=await getDoc(url);addSimilarDoc(doc,url); // Similar section/dedicated page only, never whole body
            renderThrottled();cacheSave();
            if(accounts.size>=60)break;
            if(page===0&&accounts.size===before)break; // wrong/blocked route: try next Similar URL
            const next=[...doc.querySelectorAll('a[href]')].find(a=>/^\W*(next|›|»)/i.test((a.textContent||'').trim()));
            url=next?new URL(next.getAttribute('href'),location.origin).href:'';
            if(fetched.has(url))break;fetched.add(url);
          }
        }
        state=accounts.size?'ready':'error';
      }catch(e){state=accounts.size?'ready':'error';}
      clearTimeout(watchdog);loadingNow=false;
      if(state==='ready'){attempts=0;waitAttempts=0;}
      if(state==='error'&&attempts<3)scheduleLoad(attempts*5000); // auto-retry backoff, then retry button
      drawn='';render();
    };
    document.addEventListener('wheel',e=>{if(panel&&panel.contains(e.target))e.stopPropagation();},{passive:true,capture:true});
    // Outside click hides Similar; button toggles it, panel clicks stay open.
    document.addEventListener('pointerdown',e=>{
      if(!open||!panel||!panel.isConnected)return;
      const t=e.target;
      if(panel.contains(t)||(t&&t.closest&&t.closest('.recu-similar-btn')))return;
      open=false;render();
    },true);
    window.__rtSimilar={toggle(){
      open=!open;
      if(open&&(state==='idle'||state==='error'))return loadForList();
      render();
    }};
    if(autoShow){ // auto-show as before: panel now, fetch after page settles
      if(cacheLoad())state='ready';
      render();document.addEventListener('DOMContentLoaded',render);[50,150,300,600,1200,2500,5000].forEach(ms=>setTimeout(render,ms)); // immediate panel, fetch below stays delayed
      if(state!=='ready')scheduleLoad(2500); // delayed first fetch, retries if hidden/dialog
    }
    window.addEventListener('resize',()=>{if(open)render();},{passive:true});
  })();


  // ===== Performer cards module (point 4, integrated v4.9.54) =====
  // Runs ONLY on performers index pages; video page code above untouched.
  (function rtCardsModule() {
    if (!IS_RECU || !/^\/performers(\/|$)/.test(location.pathname)) return;
    if (window.__rtCardsMain) return;
    // Old separate cards script already built its grid: do not double-run.
    // (Mostafa: disable the old separate script; main now carries cards.)
    if (!window.__rtCardsClaimedByMain && document.querySelector('.rt-grid:not([data-rt-main])')) return;
    window.__rtCardsMain = true;

  function likedRedirect() { return false; }

  const CACHE_KEY = 'performer-info-cache-v11' // v11: drop false empty/solid thumbs; most-viewed source; // v10: drop v9 false noRecordings/failed thumbs (black cards with videos)
  const CACHE_TTL = 7 * 24 * 3600 * 1000;
  const IS_FIREFOX = /Firefox\//.test(navigator.userAgent || '');
  // Firefox private = cold cache + no warm cookies: 8 card workers plus a
  // 16-wide filter queue stormed the site (rate-limit/protection), fetches
  // timed out and cards stuck on loading/solid placeholders (2026-12-24).
  const CONCURRENCY = IS_FIREFOX ? 2 : 8;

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
    if (/logo|icon|sprite|placeholder|favicon|recu-og|og-image|og_image|generic|chaturbate|rcoin|r_coins/.test(u)) return -999;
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

  function chooseThumbPages(pages){ // most-viewed first, then main, then likes
    const rank={views:0,main:1,likes:2};
    return pages.filter(p=>p.ok&&p.an.hasRecordings&&p.an.thumbs.length)
      .sort((a,b)=>(rank[a.kind]??3)-(rank[b.kind]??3));
  }
  function isConfirmedEmpty(pages,name){
    if(pages.some(p=>p.ok&&p.an.noRecText)) return true;
    const fetched=pages.filter(p=>p.ok);
    const kinds=new Set(fetched.map(p=>p.kind));
    if(!(kinds.has('views')&&kinds.has('likes'))) return false;
    if(fetched.some(p=>p.an.hasRecordings)) return false;
    const n=String(name||'').toLowerCase();
    return fetched.every(p=>!n||String(p.text||'').toLowerCase().includes(n));
  }
  function filterKeep(sex){ return sex==='female'||sex==='couple'||sex==='unknown'||!sex; }
  function isSolidImage(stddev){ return stddev<8; }
  function concurrencyFor(ua){ return /Firefox\//.test(String(ua||'')) ? {cards:2,filter:3} : {cards:8,filter:16}; }
  function filterBadgeText(enabled,shown,hidden,version){
    return 'Female+Couple: '+(enabled?'ON':'OFF')+' \u2022 shown '+shown+' \u2022 hidden '+hidden+' \u2022 v'+version;
  }
  function cacheBustUrl(url,token){
    const u=String(url||''); if(!u||!token) return u;
    return u+(u.includes('?')?'&':'?')+'rt_retry='+encodeURIComponent(token);
  }
  // Canvas verdict. tainted (cross-origin, no CORS) means solid/black
  // placeholders CANNOT be detected: never accept blindly (Firefox private
  // showed solid red-brown cards this way); caller retries alternate thumb
  // via GM blob fetch, whose canvas is readable.
  // Site red-gradient placeholder (Firefox screenshot 2026-12-24): grayscale
  // stddev of a smooth red gradient exceeds the solid threshold, so it was
  // ACCEPTED. Detect by colour: almost every pixel red-dominant, mean red
  // at least ~2x green/blue, and smooth (low grayscale spread).
  function isRedPlaceholder(st){
    if(!st) return false;
    return (st.redFrac||0)>=0.85 && (st.rMean||0)>=70 &&
      st.rMean>=2.0*(st.gMean||0) && st.rMean>=2.0*(st.bMean||0) &&
      (st.grayStd==null || st.grayStd<38);
  }
  function thumbFailureReason(status,st){
    if(st && isRedPlaceholder(st)) return 'red-placeholder';
    if(st && st.solid) return 'solid';
    if(st && st.black) return 'black';
    if(st && st.logoWhite) return 'logo';
    if(status==='unverified' || (st && st.tainted)) return 'tainted';
    if(status==='err') return 'img-load-fail';
    if(status==='gm-fail') return 'gm-fail';
    if(status==='reject') return 'tiny-or-reject';
    return status||'unknown';
  }
  function diagText(counts){
    const parts=Object.entries(counts||{}).filter(([,v])=>v>0)
      .sort((a,b)=>b[1]-a[1]).slice(0,4).map(([k,v])=>k+':'+v);
    return parts.length?' \u00b7 diag '+parts.join(' '):'';
  }
  // Host + first path segment only: pattern evidence without signed query.
  function urlPatternCategory(url){
    try{const u=new URL(String(url||''));return u.hostname+'/'+(u.pathname.split('/').filter(Boolean)[0]||'');}
    catch(e){return 'bad-url';}
  }
  function thumbVerdict(st){
    if(!st || st.tainted) return 'unverified';
    if(st.logoWhite || st.solid || st.black || isRedPlaceholder(st)) return 'reject';
    if(st.width>=80 && st.height>=45) return 'accept';
    return 'reject';
  }
  function cardOutcome(attempts){ // hard timeout path: empty only if confirmed
    if(attempts && attempts.confirmedEmpty) return 'empty';
    if(attempts && attempts.loaded) return 'thumb';
    return 'no-thumb';
  }

  // Step4 batch data: opportunistic embedded JSON (Next/ld+json/inline)
  // on the index page itself. No site API endpoint is known in code/live
  // evidence, so this never invents one: if embedded records exist for a
  // performer, use thumb/type/empty from that one page payload and skip
  // per-account fetches; missing fields fall back to existing getInfo.
  function embeddedRecordInfo(rec){
    if(!rec||typeof rec!=='object')return null;
    const name=rec.name||rec.username||rec.slug||rec.performer||rec.model||rec.id;
    if(!name||typeof name!=='string')return null;
    const thumb=rec.thumb||rec.thumbnail||rec.thumbnailUrl||rec.image||rec.imageUrl||rec.poster||rec.avatar||rec.preview||'';
    const sex=normalizeSexValue(rec.gender||rec.sex||rec.type||rec.category||rec.performerType||'');
    let count=null;
    for(const k of ['recordings','recordingsCount','videos','videosCount','count','total']){
      if(typeof rec[k]==='number'){count=rec[k];break;}
      if(Array.isArray(rec[k])){count=rec[k].length;break;}
    }
    const empty=rec.empty===true||rec.noRecordings===true||count===0;
    if(!thumb&&sex==='unknown'&&!empty&&count==null)return null;
    return {name:String(name),thumb:typeof thumb==='string'?thumb:'',sex,
      hasRecordings:count!=null?count>0:!!thumb,noRecordings:empty,
      complete:!!((thumb||empty)&&sex!=='unknown')};
  }
  function parseEmbeddedPerformerData(texts,wanted){
    const want=new Map((wanted||[]).map(n=>[String(n).toLowerCase(),n]));
    const out={};
    const visit=(v,depth)=>{
      if(!v||depth>8)return;
      if(Array.isArray(v)){v.forEach(x=>visit(x,depth+1));return;}
      if(typeof v!=='object')return;
      const info=embeddedRecordInfo(v);
      if(info&&want.has(info.name.toLowerCase())){
        const key=want.get(info.name.toLowerCase());
        const prev=out[key]||{};
        out[key]={thumb:prev.thumb||info.thumb,sex:prev.sex&&prev.sex!=='unknown'?prev.sex:info.sex,
          hasRecordings:prev.hasRecordings||info.hasRecordings,
          noRecordings:prev.noRecordings||info.noRecordings,
          complete:prev.complete||info.complete};
      }
      Object.values(v).forEach(x=>visit(x,depth+1));
    };
    for(const t of texts||[]){
      let txt=String(t||'').trim(); if(!txt)continue;
      try{visit(JSON.parse(txt),0);continue;}catch(e){}
      const m=txt.match(/=\s*(\{[\s\S]*\}|\[[\s\S]*\])\s*;?\s*$/);
      if(m){try{visit(JSON.parse(m[1]),0);}catch(e){}}
    }
    return out;
  }
  // === PURE END ===

  // Storage fallback: Firefox private / strict settings can throw on
  // localStorage; keep cache + filter flag in memory for the session.
  const memoryStore = new Map();
  function storeGet(k){ try { const v=localStorage.getItem(k); return v==null?(memoryStore.get(k)??null):v; } catch(e){ return memoryStore.get(k)??null; } }
  function storeSet(k,v){ try { localStorage.setItem(k,v); memoryStore.delete(k); } catch(e){ memoryStore.set(k,v); } }
  let cacheObj = (() => {
    try { return JSON.parse(storeGet(CACHE_KEY) || '{}'); }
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
        storeSet(CACHE_KEY, JSON.stringify(cacheObj));
      } catch (e) {}
    }, 400);
  }

  // Seed sex values cached by the old separate filter script (v1 cache).
  try {
    const oldSex = Object.assign({}, JSON.parse(storeGet('performer-info-cache-v1') || '{}'), JSON.parse(storeGet('performer-info-cache-v3') || '{}'), JSON.parse(storeGet('performer-info-cache-v5') || '{}'), JSON.parse(storeGet('performer-info-cache-v6') || '{}'));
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
  const cardDiag = {}; // failure reason -> count, shown in filter badge
  function noteDiag(reason, name, url){
    cardDiag[reason]=(cardDiag[reason]||0)+1;
    try{console.info('[RecuCards]',reason,name||'',url?urlPatternCategory(url):'');}catch(e){}
    if(window.__rtScheduleCounter)window.__rtScheduleCounter();
  }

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
    const uniq=[...new Set(ranked)];
    const alt=uniq.filter(u=>/mmcdn\.com/.test(u)).slice(0,2);
    return [...new Set([...uniq.slice(0,10),...alt])].slice(0,12);
  }

  function analyzePage(doc, html, name) {
    const text = (doc.body ? doc.body.textContent : html) || '';
    const recLinks = doc.querySelectorAll('a[href*="/video"],a[href*="/recording"],a[href*="/watch"],a[href*="/play/"],a[href*="/clip"]');
    const noRec = /no recordings available|no recordings found/i.test(text);
    return { thumbs: collectThumbs(doc, html, name), hasRecordings: recLinks.length > 0 && !noRec, noRecText: noRec, text: text.slice(0,4000) };
  }
  async function fetchDoc(url) {
    let lastErr;
    const maxAttempts = IS_FIREFOX ? 2 : 3;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const ctrl = new AbortController();
        const to = setTimeout(() => ctrl.abort(), IS_FIREFOX ? 8000 : 12000);
        const res = await fetch(url, { credentials: 'same-origin', signal: ctrl.signal });
        clearTimeout(to);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const html = await res.text();
        if (html.length <= 500) throw new Error('short html');
        return { html, doc: new DOMParser().parseFromString(html, 'text/html') };
      } catch (e) {
        lastErr = e;
        if (attempt < maxAttempts - 1) await sleep(700 * 2 ** attempt + Math.random() * 400);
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


  let embeddedBatch=null;
  function seedEmbeddedBatch(names){
    if(embeddedBatch)return embeddedBatch;
    const texts=[...document.querySelectorAll('script[type="application/json"],script[type="application/ld+json"],script#__NEXT_DATA__')].map(x=>x.textContent||'');
    // Inline assignment scripts only if they mention a wanted name (cheap).
    const wanted=new Set(names.map(n=>String(n).toLowerCase()));
    for(const sc of document.querySelectorAll('script:not([src])')){
      const t=sc.textContent||'';
      if(t.length>2000000)continue;
      const low=t.toLowerCase();
      if([...wanted].some(n=>low.includes(n))&&(t.includes('{')||t.includes('[')))texts.push(t);
    }
    embeddedBatch=parseEmbeddedPerformerData(texts,names);
    for(const [name,info] of Object.entries(embeddedBatch)){
      if(!info.complete)continue;
      cacheObj[name]={sex:info.sex,sexTs:Date.now(),thumb:info.thumb||'',
        thumbs:info.thumb?[info.thumb]:[],hasRecordings:!!info.hasRecordings,
        noRecordings:!!info.noRecordings,ts:Date.now(),source:'embedded-batch'};
    }
    if(Object.keys(embeddedBatch).length)writeCache(cacheObj);
    try{console.info('[RecuCards] embedded-batch',Object.keys(embeddedBatch).length,'of',names.length);}catch(e){}
    return embeddedBatch;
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
        // MOST VIEWED first: /views is the source of the card thumb.
        // Old code fetched /views only when main had <3 thumbs, so most
        // cards silently used main-page (recent/liked) thumbs.
        const pages = [];
        const fetchKind = async (kind, url) => {
          try { const d = await fetchDoc(force ? cacheBustUrl(url, Date.now()) : url); const an = analyzePage(d.doc, d.html, name);
            pages.push({ kind, ok: true, an, text: an.text, html: d.html }); return d; }
          catch (e) { pages.push({ kind, ok: false, an: { thumbs: [], hasRecordings: false, noRecText: false, text: '' }, text: '' }); return null; }
        };
        await fetchKind('views', base + '/views');
        const main = await fetchKind('main', /block=performers/.test(href||'') ? base : href);
        // Sex from profile HTML only here; the slow 4-request type-index
        // lookup runs in background so it cannot stall the card queue.
        let sex = main ? parseSex(main.html) : 'unknown';
        if (!chooseThumbPages(pages).length) await fetchKind('likes', base + '/likes');
        if (!chooseThumbPages(pages).length && !isConfirmedEmpty(pages, name)) {
          for (const v of nameVariants(name, href).slice(0, IS_FIREFOX ? 2 : 99)) {
            const vbase = location.origin + '/performer/' + encodeURIComponent(v);
            if (vbase === base) continue;
            await fetchKind('views', vbase + '/views');
            if (chooseThumbPages(pages).length) break;
          }
        }
        const chosen = chooseThumbPages(pages);
        const hasRecordings = pages.some((p) => p.ok && p.an.hasRecordings);
        let thumbs = [...new Set(chosen.flatMap((p) => p.an.thumbs))].slice(0, 16);
        // Empty ONLY when confirmed; a failed/uncertain fetch retries and
        // ends as 'no thumb', never as الحساب فاضي.
        const noRecordings = !hasRecordings && isConfirmedEmpty(pages, name);
        if (!hasRecordings && !noRecordings) throw new Error('unconfirmed empty/failed fetch');
        if (noRecordings) thumbs = [];
        if (sex === 'unknown') {
          lookupSexByTypeIndex(name).then((sx) => {
            if (sx && sx !== 'unknown' && cacheObj[name]) {
              cacheObj[name] = Object.assign({}, cacheObj[name], { sex: sx, sexTs: Date.now() });
              writeCache(cacheObj);
              document.dispatchEvent(new CustomEvent('performer-info', { detail: { name, sex: sx } }));
            }
          }).catch(() => {});
        }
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
    // Video pages: similar-performer links must stay in place with
    // their names under Similar Recordings, no grid on top.
    if (/\/video\//.test(location.pathname)) return false;
    if (listBuilt && builtGrid && builtGrid.isConnected && builtUrl === location.href) return true;
    if (listBuilt) { listBuilt = false; builtGrid = null; } // pagination replaced DOM/URL
    const links = profileLinkGroup();
    if (!links) return false;
    try{seedEmbeddedBatch(links.map(l=>l.name));}catch(e){}
    const container = listContainer(links);
    if (!container || !container.parentElement) return false;
    listBuilt = true;
    injectStyle();

    document.getElementById('rt-thumbs-counter')?.remove();
    document.getElementById('rt-thumbs-toggle')?.remove();

    const grid = document.createElement('div');
    grid.className = 'rt-grid'; grid.dataset.rtMain = '1';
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
    // Rounds: failed cards retry ONCE (force refetch, cache-busted thumbs,
    // lower concurrency), then resolve 'no thumb'; الحساب فاضي only when
    // empty is confirmed in getInfo, never on timeout/failure.

    // Thumb candidate loader. Cross-origin <img> taints the canvas, so
    // solid/black placeholder detection silently failed and solid cards
    // were accepted (Firefox private, 2026-12-24). Fetch via
    // GM_xmlhttpRequest blob first: blob canvas is readable, verdict real.
    function analyzeThumb(img){
      try{
        const c=document.createElement('canvas'); c.width=32; c.height=18;
        const ctx=c.getContext('2d');
        const grid=img.naturalWidth>=640;
        ctx.drawImage(img,0,0,grid?img.naturalWidth/4:img.naturalWidth,grid?img.naturalHeight/4:img.naturalHeight,0,0,32,18);
        const d=ctx.getImageData(0,0,32,18).data;
        let sum=0,dark=0,white=0,mean=0,cnt=0,rS=0,gS=0,bS=0,red=0;
        for(let i=0;i<d.length;i+=16){const g=(d[i]+d[i+1]+d[i+2])/3;sum+=d[i]+d[i+1]+d[i+2];mean+=g;cnt++;
          rS+=d[i];gS+=d[i+1];bS+=d[i+2];
          if(d[i]>70&&d[i]>1.7*d[i+1]&&d[i]>1.7*d[i+2])red++;
          if(d[i]<25&&d[i+1]<25&&d[i+2]<25)dark++; if(d[i]>240&&d[i+1]>240&&d[i+2]>240)white++;}
        mean/=cnt; let varr=0;
        for(let i=0;i<d.length;i+=16){const g=(d[i]+d[i+1]+d[i+2])/3;varr+=(g-mean)*(g-mean);}
        const avgSum=sum/cnt;
        const grayStd=Math.sqrt(varr/cnt);
        return {tainted:false,width:img.naturalWidth,height:img.naturalHeight,avgSum,
          black:avgSum<24||dark/cnt>0.55,logoWhite:white/cnt>0.82,
          solid:isSolidImage(grayStd),grayStd,
          rMean:rS/cnt,gMean:gS/cnt,bMean:bS/cnt,redFrac:red/cnt};
      }catch(e){ return {tainted:true,width:img.naturalWidth,height:img.naturalHeight}; }
    }
    function loadImgEl(src,opts){
      return new Promise((resolve)=>{
        const img=document.createElement('img');
        if(opts&&opts.crossOrigin)img.crossOrigin='anonymous';
        if(opts&&opts.referrerPolicy)img.referrerPolicy=opts.referrerPolicy;
        const to=setTimeout(()=>resolve(null),IS_FIREFOX?3500:6000);
        img.onload=()=>{clearTimeout(to);resolve(img);};
        img.onerror=()=>{clearTimeout(to);resolve(null);};
        img.src=src;
      });
    }
    async function tryThumbCandidate(src,name){
      const gm=(typeof GM_xmlhttpRequest==='function')?GM_xmlhttpRequest:(window.__rtGM&&window.__rtGM.xhr);
      if(gm){
        // Firefox private + Tampermonkey: responseType 'blob' can come back
        // as ArrayBuffer/string or fail on partitioned cookies; accept any
        // binary shape, send site referer, require HTTP 200.
        const blob=await new Promise((resolve)=>{
          const done=r=>{
            try{
              if(!r||(r.status&&r.status!==200))return resolve(null);
              const resp=r.response;
              if(resp&&resp.size>500)return resolve(resp);
              if(resp&&resp.byteLength>500)return resolve(new Blob([resp]));
              if(typeof resp==='string'&&resp.length>500){
                const bytes=new Uint8Array(resp.length);
                for(let i=0;i<resp.length;i++)bytes[i]=resp.charCodeAt(i)&255;
                return resolve(new Blob([bytes]));
              }
            }catch(e){}
            resolve(null);
          };
          try{gm({method:'GET',url:src,responseType:'blob',timeout:IS_FIREFOX?6000:6000,
            headers:{Referer:location.origin+'/',Accept:'image/avif,image/webp,image/*,*/*;q=0.8'},
            onload:done,onerror:()=>resolve(null),ontimeout:()=>resolve(null)});}catch(e){resolve(null);}
        });
        if(!blob)noteDiag('gm-fail',name,src);
        if(blob){
          const objUrl=URL.createObjectURL(blob);
          const img=await loadImgEl(objUrl,{});
          if(img){img.alt=displayName(name);const st=analyzeThumb(img);
            const verdict=thumbVerdict(st);
            if(verdict!=='accept'&&!(st.avgSum>=12&&!st.solid&&!st.logoWhite&&!st.black))URL.revokeObjectURL(objUrl);
            return {status:verdict,img,stats:st};}
          URL.revokeObjectURL(objUrl);
        }
      }
      // Direct fallback: CORS-clean load gives a readable canvas; a tainted
      // load is 'unverified' and never shown (solid placeholder risk).
      let img=await loadImgEl(src,{crossOrigin:true,referrerPolicy:'strict-origin-when-cross-origin'});
      if(!img)img=await loadImgEl(src,{referrerPolicy:'no-referrer'});
      if(!img)return {status:'err',img:null,stats:null};
      img.alt=displayName(name);
      const st=analyzeThumb(img);
      return {status:thumbVerdict(st),img,stats:st};
    }
    async function processRound(items, round) {
      const retry = [];
      const queue = [...items];
      const conc = round === 0 ? CONCURRENCY : 2;
      async function worker() {
        while (queue.length) {
          if (gen !== generation) return; // AJAX moved on; abandon stale page
          const { name, href } = queue.shift();
          const card = cards.get(name);
          const box = card.querySelector('.rt-thumb');
          const deadline = Date.now() + (round === 0 ? 30000 : 20000); // hard: loading always resolves
          try {
            const info = await Promise.race([getInfo(name, href, round > 0), sleep(Math.max(1000, deadline - Date.now())).then(() => { throw new Error('card timeout'); })]);
            if (gen !== generation) return;
            card.dataset.sex = info.sex || 'unknown';
            if (info.noRecordings) { box.textContent = 'الحساب فاضي'; box.style.background='#000'; box.style.color='#fff'; card.dataset.thumb='done'; card.classList.remove('fc-checking'); ok++; update(); continue; }
            const candidates = (info.thumbs && info.thumbs.length ? info.thumbs : [info.thumb]).filter(Boolean).slice(0, IS_FIREFOX ? 6 : 16);
            let loaded = false;
            let lastResort = null; // dark-but-real: better than no thumb when videos exist
            for (const src of candidates) {
              if (Date.now() > deadline) break; // hard timeout -> retry once / no thumb
              const res = await tryThumbCandidate(round > 0 ? cacheBustUrl(src, Date.now()) : src, name);
              if (res.status === 'accept') {
                if (res.img.naturalWidth < 640) res.img.classList.add('rt-single');
                box.textContent = ''; box.appendChild(res.img); loaded = true; break;
              }
              // solid/black/logo/unverified: retry alternate thumb, never show it
              if (res.status !== 'accept') noteDiag(thumbFailureReason(res.status,res.stats), name, src);
              if (res.status === 'reject' && !lastResort && res.stats && !res.stats.logoWhite && !res.stats.solid && !res.stats.black && !isRedPlaceholder(res.stats) && res.stats.avgSum >= 12 && res.img.naturalWidth >= 40 && res.img.naturalHeight >= 22) lastResort = res.img;
            }
            if (!loaded && lastResort) { if (lastResort.naturalWidth < 640) lastResort.classList.add('rt-single'); box.textContent=''; box.appendChild(lastResort); loaded = true; }
            if (!loaded) throw new Error('all thumb candidates failed');
            card.dataset.thumb='done'; card.classList.remove('fc-checking'); ok++;
          } catch (e) {
            if (gen !== generation) return;
            if (cacheObj[name] && !cacheObj[name].noRecordings) { cacheObj[name].thumb=''; cacheObj[name].thumbs=[]; cacheObj[name].ts=Date.now()-CACHE_TTL; } writeCache(cacheObj);
            if (window.__thumbsInfoPromises) delete window.__thumbsInfoPromises[name];
            if (round < 1) { box.textContent = 'retry…'; retry.push({ name, href }); }
            else { box.textContent = 'no thumb'; card.title=name+' \u00b7 '+Object.keys(cardDiag).slice(-1)[0]; card.dataset.thumb='done'; card.classList.remove('fc-checking'); fail++; }
          }
          update();
        }
      }
      await Promise.all(Array.from({ length: conc }, worker));
      return retry;
    }
    (async () => {
      let items = links;
      for (let round = 0; round < 2 && items.length; round++) {
        if (round) await sleep(2000);
        if (gen !== generation) return;
        items = await processRound(items, round);
      }
      update();
    })();
    // Finalize any card stuck checking (hung fetch/image): backstop after both rounds.
    setTimeout(()=>{ if(gen!==generation)return; for(const card of cards.values()){
      if(card.dataset.thumb==='loading'){ card.dataset.thumb='done'; card.classList.remove('fc-checking');
        if(card.dataset.sex==='pending')card.dataset.sex='unknown';
        const b=card.querySelector('.rt-thumb'); if(b&&/loading|retry/.test(b.textContent))b.textContent='no thumb'; } }
      if(window.__rtScheduleCounter)window.__rtScheduleCounter(); },60000);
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
  const FILTER_CONCURRENCY = IS_FIREFOX ? 4 : 16;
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
  try { enabled = storeGet('fc-filter-enabled-v2') !== '0'; } catch (e) {}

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
      storeSet('fc-filter-enabled-v2', enabled ? '1' : '0');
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
    ensureButton().textContent = filterBadgeText(enabled, shown, hidden, RT_VERSION) + diagText(cardDiag);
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

  window.__rtResetFilter=()=>{ currentList=[]; queue.length=0; queued.clear(); if(button)button.textContent=filterBadgeText(true,0,0,RT_VERSION); };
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


  run();

  })();
})();
