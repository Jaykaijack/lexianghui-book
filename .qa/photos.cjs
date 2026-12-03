const assert = require('node:assert/strict');
const fs=require('node:fs');
let chromium;
try { ({chromium}=require('playwright')); } catch { ({chromium}=require('playwright-core')); }
const site=process.argv[2]||'http://127.0.0.1:4173/';
const output=process.argv[3]||'photo-qa.json';
function scanCatalog() {
  return (async () => {
    const fail = m => { throw new Error(m); };
    const products = new Map(window.__CATALOG_DATA__.series.flatMap(s => s.products).map(p => [p.id,p]));
    const previews = window.__CARD_PREVIEWS__;
    if (products.size !== 497 || !previews) fail("Missing 497-item catalog or responsive preview map");
    const norm = src => src ? new URL(src, document.baseURI).href.split("?")[0] : "";
    const picture = () => document.querySelector("#detailModal .detail-visual img");
    const frame = () => new Promise(r=>requestAnimationFrame(r));
    const seen = new Set(), pageCount = new Set();
    const topErrors = [];
    let countCrop=0, countProgressive=0, countCards=0, countLarge=0, maxDelta=0, minFraction=1;
    const delay = ms => new Promise(r=>setTimeout(r,ms));
    async function full(src) {
      const end=performance.now()+4000;
      do {
        const img=picture();
        if (img && norm(img.currentSrc || img.src)===norm(src) && img.complete && img.naturalWidth) { await img.decode(); return img; }
        await delay(5);
      } while(performance.now()<end);
      fail("Timed out waiting for canonical detail " + src + " current=" + picture()?.src);
    }
    function measure(img,host){
      const s=getComputedStyle(img),r=img.getBoundingClientRect(), px=v=>parseFloat(v)||0;
      const L=r.left+px(s.paddingLeft)+px(s.borderLeftWidth), T=r.top+px(s.paddingTop)+px(s.borderTopWidth);
      const W=r.right-px(s.paddingRight)-px(s.borderRightWidth)-L, H=r.bottom-px(s.paddingBottom)-px(s.borderBottomWidth)-T;
      const iw=img.naturalWidth,ih=img.naturalHeight;
      if (!iw||!ih||W<=0||H<=0) return 0;
      if(s.objectFit!=="contain" && s.objectFit!=="scale-down" && Math.abs(W/H-iw/ih)>.01) return 0;
      const scale=Math.min(W/iw,H/ih,s.objectFit==="scale-down"?1:Infinity), w=iw*scale,h=ih*scale;
      const pos=s.objectPosition.split(" "),off=(p,left)=>p?.includes("%")?left*parseFloat(p)/100:parseFloat(p)||0;
      const x=L+off(pos[0],W-w),y=T+off(pos[1]||"50%",H-h);
      let x1=Math.max(x,0,L),x2=Math.min(x+w,innerWidth,L+W),y1=Math.max(y,0,T),y2=Math.min(y+h,innerHeight,T+H);
      for(let a=img.parentElement;a;a=a.parentElement){
        const ar=a.getBoundingClientRect(),as=getComputedStyle(a);
        if(as.overflowX!=="visible" || a===host) {x1=Math.max(x1,ar.left+px(as.borderLeftWidth));x2=Math.min(x2,ar.right-px(as.borderRightWidth));}
        if(as.overflowY!=="visible" || a===host) {y1=Math.max(y1,ar.top+px(as.borderTopWidth));y2=Math.min(y2,ar.bottom-px(as.borderBottomWidth));}
      }
      return Math.max(0,x2-x1)*Math.max(0,y2-y1)/(w*h);
    }
    const canvas=document.createElement("canvas");canvas.width=canvas.height=28;
    const cx=canvas.getContext("2d",{willReadFrequently:true});
    function sample(img){cx.fillStyle="#fff";cx.fillRect(0,0,28,28);cx.drawImage(img,0,0,28,28);return cx.getImageData(0,0,28,28).data;}
    const slider=document.querySelector("#pageSlider"), modal=document.querySelector("#detailModal"), content=document.querySelector("#detailContent");
    for(let num=1;num<=Number(slider.max);num++){
      slider.value=String(num);slider.dispatchEvent(new Event("input",{bubbles:true}));await frame();
      const pg=document.querySelector('.page[data-page-num="'+num+'"]');
      if(!pg || !pg.getBoundingClientRect().width || getComputedStyle(pg).display==="none")fail("Navigation did not show page "+num);
      const live=Number(document.querySelector("#pageJumpInput").value);
      if(![num,num-1].includes(live))fail("Wrong page number "+live+" when navigating to "+num);
      pageCount.add(num);
      for(const c of pg.querySelectorAll(".catalog-product")){
        const id=c.dataset.skuId,p=products.get(id),meta=p&&previews[p.image],card=c.querySelector(".catalog-image img");
        if(!p||seen.has(id)||!card)fail("Missing or duplicated "+id);
        seen.add(id);
        await card.decode();
        const cardPath=norm(card.currentSrc||card.src),fullPath=norm(p.image);
        const allowedCard=meta?[meta[0],meta[2],p.image].filter(Boolean).map(norm):[fullPath];
        if(!allowedCard.includes(cardPath))fail("Wrong card "+id+" "+cardPath);
        if(meta?.[2] && cardPath===norm(meta[2]))countLarge++;
        const cardFraction=measure(card,c.querySelector(".catalog-image"));
        if(cardFraction<.992) fail("Card clipped "+id+" "+cardFraction);
        countCards++;
        c.querySelector(".catalog-name").click();
        if(modal.hidden||!picture())fail("No open detail "+id);
        const fast=picture(),fastPath=norm(fast.getAttribute("src")||fast.currentSrc);
        const expectedPreview=norm(meta?(meta[1]||meta[0]||p.image):p.image);
        if(fastPath!==expectedPreview && fastPath!==fullPath)fail("Incorrect initial source "+id+" "+fastPath);
        if(meta?.[1]){
          countCrop++;
          if(fastPath===norm(meta[0]) && norm(meta[0])!==expectedPreview)fail("Cropped card leaked into detail "+id);
        }
        if(fastPath!==fullPath)countProgressive++;
        const original=await full(p.image);
        if(original.alt!==p.name||content.scrollTop!==0)fail("Incorrect title/photo metadata or retained detail scroll "+id);
        if(meta && +meta[3]>0 && (+meta[3]!==original.naturalWidth||+meta[4]!==original.naturalHeight))fail("Full resolution lost "+id);
        if(id==='s20-05' && (num!==35 || !fullPath.endsWith('/editorial/s20-05.webp') || original.naturalWidth!==659))fail('P35 single SKU original lost');
        const fraction=measure(original,original.closest(".detail-visual"));
        minFraction=Math.min(minFraction,fraction);
        if(fraction<.992)fail("Detail clipped "+id+" "+fraction);
        if(meta && (meta[1]||meta[0]) && fastPath!==fullPath) {
          const preview=new Image();preview.src=expectedPreview;await preview.decode();
          const ratio=preview.naturalWidth/preview.naturalHeight, canonical=original.naturalWidth/original.naturalHeight;
          if(Math.abs(1-ratio/canonical)>Math.max(.025,1.5/Math.min(preview.naturalHeight,preview.naturalWidth))) fail("Preview crops/aspect mismatch "+id);
          const a=sample(preview),b=sample(original);let n=0;
          for(let i=0;i<a.length;i+=4)n+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
          const delta=n/(28*28*3);maxDelta=Math.max(maxDelta,delta);
          if(delta>36)topErrors.push([id,Math.round(delta)]);
        }
        content.scrollTop=content.scrollHeight;
        document.querySelector("#btnCloseDetail").click();
        if(!modal.hidden)fail("Close detail failed "+id);
      }
    }
    if(seen.size!==products.size||pageCount.size!==112||countCrop<1||countProgressive<1||topErrors.length)
      fail("Incomplete or mismatched catalog QA "+JSON.stringify({seen:seen.size,pages:pageCount.size,countCrop,countProgressive,topErrors}));
    return {pages:pageCount.size,products:seen.size,cardDecode:countCards,croppedCardsKeptOutOfDetail:countCrop,showedPreview:countProgressive,largeCards:countLarge,minDetailVisibleFraction:+minFraction.toFixed(4),maxPreviewToOriginalMeanPixelDelta:+maxDelta.toFixed(1)};
  })();
}
async function runRace(browser,viewport,label,mode,openBase) {
 const assert=require("node:assert/strict");
 const context=await browser.newContext({viewport, isMobile:label==="mobile",hasTouch:label==="mobile",deviceScaleFactor:1});
 try {
  const tab=await context.newPage();
  await openBase(tab,5);
  const info=await tab.evaluate(()=>{
    const pg=document.querySelector('.page[data-page-num="5"]'), els=[...pg.querySelectorAll(".catalog-product")].slice(0,2);
    return els.map(c=>{const p=window.__CATALOG_DATA__.series.flatMap(s=>s.products).find(p=>p.id===c.dataset.skuId),m=window.__CARD_PREVIEWS__[p.image];return {id:p.id, name:p.name, full:new URL(p.image,document.baseURI).href, preview:new URL(m[1]||m[0],document.baseURI).href, card:new URL(m[0],document.baseURI).href};});
  });
  const [first,second]=info;
  assert.equal(first.id,"s01-01");
  assert.notEqual(first.preview,first.card,"P5 tests require the full-frame preview to differ from the cropped card.");
  assert.notEqual(first.full,second.full);
  let unblock,signal,intercepted=false;
  const gate=new Promise(r=>unblock=r), started=new Promise(r=>signal=r);
  await tab.route(url=>url.pathname===new URL(first.full).pathname, async route=>{
    intercepted=true; signal();
    if(mode==="failure")return route.abort('failed');
    await gate;
    await route.continue().catch(()=>{});
  });
  const open=async item=>{
    // PageFlip can retain both the turning sheet and its live copy in the DOM.
    // Resolve the button at an actual interactive point, then send native input.
    const selector='.page[data-page-num="5"] article[data-sku-id="'+item.id+'"] .catalog-name';
    const handle=await tab.waitForFunction(sel=>{
      for(const e of document.querySelectorAll(sel)){
        const r=e.getBoundingClientRect();
        if(!r.width || !r.height || getComputedStyle(e).visibility!=='visible')continue;
        for(const xf of [.5,.25,.75]){
          const x=r.left+r.width*xf, y=r.top+r.height*.5;
          if(x>0&&y>0&&x<innerWidth&&y<innerHeight&&e.contains(document.elementFromPoint(x,y))) return {x,y};
        }
      }
      return false;
    },selector,{timeout:6500,polling:'raf'});
    const {x,y}=await handle.jsonValue();await handle.dispose();
    if(label==='mobile')await tab.touchscreen.tap(x,y);else await tab.mouse.click(x,y);
  };
  const sourceReady=async url=>{
    await tab.waitForFunction(url=>{
      const i=document.querySelector('#detailModal .detail-visual img');
      return i&&!document.querySelector("#detailModal").hidden && (i.currentSrc||i.src)===url&&i.complete&&i.naturalWidth>0;
    },url,{timeout:6000});
  };
  await open(first);
  await Promise.race([started,new Promise((_,r)=>setTimeout(()=>r(new Error("Not requested: "+first.full)),4000))]);
  await sourceReady(first.preview);
  const detailName=()=>tab.locator("#detailModal .detail-visual img").getAttribute("alt");
  assert.equal(await detailName(),first.name);
  await tab.locator('#btnCloseDetail').click();
  assert.equal(await tab.locator('#detailModal').isVisible(),false);
  if(mode==="failure") {
    await open(second);
    await sourceReady(second.full);
    assert.equal(await detailName(),second.name);
  } else {
    await open(second);
    const late=tab.waitForResponse(r=>new URL(r.url()).pathname===new URL(first.full).pathname,{timeout:4000}).catch(()=>null);
    unblock();
    await sourceReady(second.full);
    const resp=await late;
    if(resp)await resp.finished().catch(()=>{});
    await tab.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    await sourceReady(second.full);
    assert.equal(await detailName(),second.name);
    await tab.locator("#btnCloseDetail").click();await open(first);await sourceReady(first.full);
    assert.equal(await detailName(),first.name);
  }
  assert(intercepted);
  return {mode,device:label,cropped:first.id,second:second.id,passed:true};
 } finally {await context.close();}
}
async function openBase(tab, n=1) {
 const target=new URL(site); target.hash='p='+n;
 await tab.goto(target.href,{waitUntil:'domcontentloaded',timeout:30000});
 await tab.waitForFunction(()=>document.querySelectorAll('.page').length===112 && !!document.querySelector('.stf__block'),null,{timeout:15000});
 await tab.evaluate(()=>document.fonts.ready);
}
async function suite(browser, label, viewport) {
 const context=await browser.newContext({viewport,isMobile:label==='mobile',hasTouch:label==='mobile',deviceScaleFactor:1});
 const page=await context.newPage();
 const jsErrors=[];page.on('pageerror',e=>jsErrors.push(e.message));
 try {
   await openBase(page,5);
   const results=await page.evaluate(scanCatalog);
   assert.deepEqual(jsErrors,[]);
   console.log(label+' all: '+JSON.stringify(results));
   return {device:label,...results};
 } finally {await context.close();}
}
(async()=>{
 const executable=process.env.CHROMIUM_PATH || process.env.CHROME_BIN;
 const browser=await chromium.launch({headless:true,...(executable?{executablePath:executable}:{}),args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const sizes=[['mobile',{width:390,height:844}],['desktop',{width:1360,height:900}]];
  const verified=await Promise.all(sizes.map(([l,s])=>suite(browser,l,s)));
  const faults=await Promise.all(sizes.map(([l,s])=>runRace(browser,s,l,'race',openBase)));
  for (const[l,s]of sizes) faults.push(await runRace(browser,s,l,'failure',openBase));
  const report={site,verified,faults};
  fs.writeFileSync(output,JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 } finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});