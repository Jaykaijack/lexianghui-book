'use strict';
// Run with Node, Playwright and its installed Chromium. Both roots contain the site index and 2027/.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');
const [baseDir, candidateDir, outputDir] = process.argv.slice(2);
if (!baseDir || !candidateDir || !outputDir) throw Error('Usage: node verify-product-speed.cjs BASELINE_ROOT CANDIDATE_ROOT REPORT_DIR');
const output=path.resolve(outputDir);
fs.mkdirSync(output,{recursive:true});
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff'};
async function serve(dir) {
 const root=path.resolve(dir);
 if (!fs.statSync(path.join(root,'2027/js/app.js')).isFile()) throw Error('No published edition in '+root);
 const server=http.createServer((req,res)=>{
   try {
     let pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
     if(pathname.endsWith('/')) pathname+='index.html';
     const file=path.resolve(root,'.'+pathname); if(!file.startsWith(root+path.sep)) throw Error('invalid');
     const stat=fs.statSync(file); if(!stat.isFile())throw Error('missing');
     res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Content-Length':stat.size,'Cache-Control':'public, max-age=600'});
     const stream=fs.createReadStream(file);stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
   } catch {res.writeHead(404).end();}
 });
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok)});
 return {server,root,url:'http://127.0.0.1:'+server.address().port+'/'};
}
const targets=[[8,'s02-01'],[35,'s20-05'],[5,'s01-01']];
const devices={viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:true,hasTouch:true};
async function start(browser,site,limit=true) {
 const ctx=await browser.newContext(devices),page=await ctx.newPage();
 const cdp=await ctx.newCDPSession(page);
 await cdp.send('Network.enable');
 if(limit) await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:200000,uploadThroughput:95000,connectionType:'cellular4g'});
 page.setDefaultTimeout(60000);page.setDefaultNavigationTimeout(60000);
 await page.goto(site.url,{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelectorAll('.page').length===112 && !!document.querySelector('.stf__block') && !document.documentElement.classList.contains('reader-booting'));
 await page.evaluate(async()=>{await document.querySelector('.jacket-plate img').decode();performance.setResourceTimingBufferSize(8000)});
 return {ctx,page};
}
async function heavyPages(browser,site){
 // Enumerate the shipped reader's own card URLs in a disposable, separate fast browser context.
 const {ctx,page}=await start(browser,site,false);
 await page.route('**/*.webp',r=>r.abort());
 const groups=await page.evaluate(()=>{
   const slider=document.querySelector('#pageSlider'), result=[];
   for(let n=4;n<=110;n++){
     slider.value=String(n);slider.dispatchEvent(new Event('input',{bubbles:true}));
     const s=document.querySelector('.page[data-page-num="'+n+'"]');
     const imgs=[...s.querySelectorAll('.catalog-image img')].map(i=>new URL(i.getAttribute('src'),document.baseURI).pathname);
     if(imgs.length)result.push({p:n,paths:[...new Set(imgs)]});
   } return result;
 });
 await ctx.close();
 const ranked=groups.map(g=>({p:g.p,bytes:g.paths.reduce((a,b)=>a+fs.statSync(path.join(site.root,decodeURIComponent(b))).size,0)})).sort((a,b)=>b.bytes-a.bytes);
 const selected=[];
 for(const g of ranked){if([...targets.map(x=>x[0]),94,...selected.map(x=>x.p)].every(n=>Math.abs(n-g.p)>2))selected.push(g);if(selected.length===2)break;}
 return selected;
}
async function performancePass(browser,site,additional,label,rep) {
 const {ctx,page}=await start(browser,site);
 const diagnostics=[];page.on('pageerror',e=>diagnostics.push(String(e)));
 try {
  const result=await page.evaluate(async ({targets,additional})=>{
   const now=()=>performance.now(),frame=()=>new Promise(r=>requestAnimationFrame(r)),wait=ms=>new Promise(r=>setTimeout(r,ms)),round=Math.round;
   const sourceURL=s=>new URL(s,document.baseURI).href, rel=s=>s?new URL(s,location.href).pathname:null;
   const products=new Map(window.__CATALOG_DATA__.series.flatMap(s=>s.products.map(p=>[p.id,p])));
   async function until(fn){const end=now()+45000;while(!fn()){if(now()>end)throw Error('timed out '+fn);await frame()}}
   function jump(p){const s=document.querySelector('#pageSlider');s.value=String(p);s.dispatchEvent(new Event('input',{bubbles:true}))}
   function stats(url,t){return performance.getEntriesByName(url).filter(e=>e.entryType==='resource').map(e=>({start:round(e.startTime-t),end:round(e.responseEnd-t),encoded:e.encodedBodySize,wire:e.transferSize}));}
   function visible(i) {const box=i.getBoundingClientRect(),cs=getComputedStyle(i);return box.width>0&&box.height>0&&cs.visibility!=='hidden'&&cs.display!=='none'&&+cs.opacity>0.01;}
   async function measure(p,preferred){
     const t=now();jump(p);const leaf=document.querySelector('.page[data-page-num="'+p+'"]');
     await until(()=>+document.querySelector('#pageJumpInput').value===p && leaf.querySelectorAll('.catalog-product').length);
     const cards=[...leaf.querySelectorAll('.catalog-product')];
     const images=await Promise.all(cards.map(async c=>{
        const i=c.querySelector('.catalog-image img'),sku=c.dataset.skuId;if(!i)throw Error('missing '+sku);
        const hot=i.complete&&i.naturalWidth>0;
        await i.decode();await frame();await frame();
        const url=i.currentSrc||i.src;
        if(!visible(i))throw Error('Invisible list image '+sku);
        return {sku,path:rel(url),width:i.naturalWidth,seen:round(now()-t),hot,net:stats(url,t)};
     }));
     const selected=preferred?cards.find(c=>c.dataset.skuId===preferred):cards[0];
     if(!selected)throw Error('missing expected SKU '+preferred);
     const sku=selected.dataset.skuId,full=sourceURL(products.get(sku).image),thumb=selected.querySelector('.catalog-image img').currentSrc;
     const opened=now();selected.querySelector('.catalog-name').click();
     const visual=document.querySelector('#detailModal .detail-visual'),seen=[];const urls=new Set();
     let fullImage;await until(()=>{
       for(const i of visual.querySelectorAll('img')){
         if(!i.complete||!i.naturalWidth||!visible(i))continue;
         const url=i.currentSrc||i.src;
         if(!urls.has(url)){seen.push({path:rel(url),at:round(now()-opened),width:i.naturalWidth,height:i.naturalHeight,fit:getComputedStyle(i).objectFit,kind:url===full?'original':url===thumb?'list-preview':'other'});urls.add(url);}
         if(url===full)fullImage=i;
       }return Boolean(fullImage);
     });
     await fullImage.decode();await frame();await frame();
     const originalPaint=round(now()-opened);
     if(document.querySelector('#detailModal').hidden)throw Error('hidden detail: '+sku);
     document.querySelector('#btnCloseDetail').click();
     const unique=new Map(images.map(i=>[i.path,i]));
     const listBytes=[...unique.values()].reduce((a,i)=>a+(i.net.at(-1)?.encoded||0),0);
     return {page:p,sku,count:images.length,first:Math.min(...images.map(i=>i.seen)),all:Math.max(...images.map(i=>i.seen)),listBytes,images,detail:{original:rel(full),seen,originalPaint,network:stats(full,opened)}};
   }
   const rows=[];
   for(const [p,sku] of [...targets,...additional.map(e=>[e.p,null])])rows.push(await measure(p,sku));
   const burstStart=now(),visits=[];
   for(const p of [19,28,66,92]){
     jump(p);visits.push({page:p,at:round(now()-burstStart)});await wait(65);
   }
   const burst=await measure(94,null);
   return {rows,burst,visits,finalPage:document.querySelector('#pageJumpInput').value,version:rel([...document.scripts].find(s=>s.src.includes('/js/app.js')).src),readerCount:document.querySelectorAll('.page').length};
  },{targets,additional});
  result.diagnostics=diagnostics;
  await page.screenshot({path:path.join(output,label+'-'+rep+'-rapid-p94.png'),timeout:25000});
  return result;
 } finally {await ctx.close();}
}
async function captureProgression(browser,site){
 // Deliberately hold only the selected full-size image in this proof, outside all timed runs.
 const {ctx,page}=await start(browser,site,false);
 try {
  const sku='s20-05';
  await page.evaluate(()=>{const s=document.querySelector('#pageSlider');s.value='35';s.dispatchEvent(new Event('input',{bubbles:true}))});
  const markActualCard = sku => {
    for(const c of document.querySelectorAll('.page[data-page-num="35"] article[data-sku-id="'+sku+'"]')){
      const button=c.querySelector('.catalog-name');
      const r=button.getBoundingClientRect();
      if(!r.width||!r.height)continue;
      const x=(r.left+r.right)/2,y=(r.top+r.bottom)/2;
      if(x<0||y<0||x>=innerWidth||y>=innerHeight)continue;
      const hit=document.elementFromPoint(x,y);
      if(hit && c.contains(hit)) { c.dataset.probeVisibleCard='true';return true; }
    }return false;
  };
  await page.waitForFunction(markActualCard,sku,{timeout:6000});
  const card=page.locator('[data-probe-visible-card="true"]').first();
  await card.locator('.catalog-image img').evaluate(async i=>{await i.decode()});
  const urls=await card.evaluate((c,sku)=>({thumb:c.querySelector('.catalog-image img').currentSrc,full:new URL(window.__CATALOG_DATA__.series.flatMap(s=>s.products).find(p=>p.id===sku).image,document.baseURI).href}),sku);
  if(urls.thumb===urls.full)throw Error('P35 still uses its original as a thumbnail');
  let release;const gate=new Promise(r=>release=r);
  await page.route(urls.full,async route=>{await gate;await route.continue().catch(()=>{})});
  await card.locator('.catalog-name').click({force:true});
  const onScreen=url=>[...document.querySelectorAll('#detailModal .detail-visual img')].some(i=>i.complete&&i.naturalWidth&&i.currentSrc===url&&getComputedStyle(i).objectFit==='contain'&&i.getBoundingClientRect().width>0&&+getComputedStyle(i).opacity>0.01);
  try {await page.waitForFunction(onScreen,urls.thumb,{timeout:10000});await page.screenshot({path:path.join(output,'candidate-p35-preview.png'),timeout:10000});}
  finally {release();}
  await page.waitForFunction(onScreen,urls.full,{timeout:20000});
  await page.screenshot({path:path.join(output,'candidate-p35-original.png'),timeout:10000});
  return {sku,thumb:new URL(urls.thumb).pathname,original:new URL(urls.full).pathname,previewAndOriginalContain:true};
 } finally {await ctx.close();}
}
(async()=>{
 const base=await serve(baseDir),candidate=await serve(candidateDir);
 const browser=await chromium.launch({headless:true});
 const report={condition:{viewport:'390x844',downBytesPerSecond:200000,latencyMs:150,reps:2,cache:'fresh context per pass; normal reuse within a pass',measurement:'card decode + 2 animation frames; detail preview sampled every frame; full image matched to published catalogue URL'},runs:[]};
 const write=()=>fs.writeFileSync(path.join(output,'results.json'),JSON.stringify(report,null,2));
 try {
  const additional=await heavyPages(browser,base);report.additional=additional;
  for(const [label,site,rep] of [['baseline',base,1],['candidate',candidate,1],['candidate',candidate,2],['baseline',base,2]]){
    const result=await performancePass(browser,site,additional,label,rep);
    report.runs.push({label,rep,...result});write();
    console.log(label,rep,JSON.stringify(result.rows.map(r=>[r.page,r.first,r.all,r.listBytes,r.detail.seen[0].at,r.detail.originalPaint])));
  }
  report.progression=await captureProgression(browser,candidate);
  report.summary=[];
  for(const [p] of [...targets,...additional.map(g=>[g.p]),[94]]){
   const a=label=>report.runs.filter(r=>r.label===label).map(r=>p===94?r.burst:r.rows.find(e=>e.page===p));
   const mean=(arr,fn)=>Math.round(arr.reduce((s,x)=>s+fn(x),0)/arr.length);
   const get=label=>{const v=a(label);return {first:mean(v,x=>x.first),all:mean(v,x=>x.all),listBytes:mean(v,x=>x.listBytes),detailFirst:mean(v,x=>x.detail.seen[0].at),detailOriginal:mean(v,x=>x.detail.originalPaint)};};
   report.summary.push({page:p,baseline:get('baseline'),candidate:get('candidate')});
  }
  const p35=report.summary.find(x=>x.page===35);
  if(report.runs.some(r=>r.finalPage!=='94'||r.readerCount!==112||r.diagnostics.length))throw Error('Functional regression; see results');
  if(p35.candidate.listBytes>=p35.baseline.listBytes||p35.candidate.all>=p35.baseline.all)throw Error('No repeatable P35 improvement in bytes + time');
  console.log('SUMMARY',JSON.stringify(report.summary));write();
 }catch(e){report.failure=String(e);write();throw e}
 finally {await browser.close();base.server.close();candidate.server.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
