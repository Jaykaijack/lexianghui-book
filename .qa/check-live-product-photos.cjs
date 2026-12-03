'use strict';
// From the checked-out production tree, with Node 20 and Playwright installed.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const { resolve, join } = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const { chromium } = require('playwright');
const repo = resolve(process.env.BOOK_CHECKOUT || '.');
const site = 'https://book.lexianghui.com.cn';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const dataPath = '/2027/data/card-previews.js';
const appPath = '/2027/js/app.js';
const scripts = [];
const entries = [['/', 'index.html'], ['/2027/', '2027/index.html']];
const properties = new Map();
for (const [remote, local] of entries) {
  const bytes = readFileSync(join(repo, local));
  properties.set(remote, { hash: digest(bytes), bytes: bytes.length });
  const html = bytes.toString('utf8');
  const listed = [...html.matchAll(/<script\b[^>]*?\bsrc=["']([^"']+)["']/gi)].map(m=>new URL(m[1],site+'/2027/'));
  for (const path of [dataPath,appPath]) {
    const url = listed.find(url => url.hostname === 'book.lexianghui.com.cn' && url.pathname === path);
    assert.ok(url, local+' missing '+path);
    const source = readFileSync(join(repo,path.slice(1)));
    const hash = digest(source);
    const version = url.searchParams.get('v');
    assert.match(version || '', /^[0-9a-f]{8,64}$/);
    assert.ok(hash.startsWith(version),local+' stale version for '+path);
    properties.set(url.pathname+url.search, {hash,bytes:source.length});
    if(!scripts.includes(url.href)) scripts.push(url.href);
  }
}
async function checkBytes() {
  for (let attempt=1; attempt<=8; attempt++) {
    try {
      const verified = await Promise.all([...properties].map(async ([path,expect]) => {
        const resp = await fetch(site+path,{signal:AbortSignal.timeout(15000),headers:{'Cache-Control':'no-cache'}});
        assert.equal(resp.status,200,path);
        const body=Buffer.from(await resp.arrayBuffer());
        const actual=digest(body);
        assert.equal(actual,expect.hash,path+' deployment content');
        return {path,bytes:body.length,hash:actual,status:resp.status};
      }));
      console.log(JSON.stringify({attempt,verified}));
      return;
    } catch (error) {
      if(attempt===8) throw error;
      console.warn('Waiting for CDN, attempt '+attempt+': '+String(error.message).slice(0,180));
      await sleep(10000);
    }
  }
}
async function visible(page, n) {
  await page.waitForFunction(no=>{
    const e=document.querySelector('.page[data-page-num="'+no+'"]');
    return e && e.getBoundingClientRect().width>0 && getComputedStyle(e).display!=='none';
  }, n, {timeout:30000});
}
async function smoke(browser, mobile, path, startingPage) {
  const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1360,height:880},isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1});
  const page=await context.newPage();
  const failed=[], unexpected=[];
  page.on('pageerror', e=>unexpected.push(e.message));
  page.on('response', r=>{if(r.url().startsWith(site+'/') && r.status()>=400)failed.push([r.status(),r.url()])});
  let allowOriginal;
  const releaseOriginal=new Promise(r=>{allowOriginal=r});
  try {
    await page.goto(site+path+'#p='+startingPage,{waitUntil:'domcontentloaded',timeout:60000});
    await page.waitForFunction(()=>document.querySelectorAll('.page').length===112 && document.querySelector('.stf__block'),null,{timeout:60000});
    await visible(page,startingPage);
    const loaded = await page.evaluate(()=>[...document.scripts].map(s=>s.src));
    for(const url of scripts)assert.ok(loaded.includes(url),'browser script version '+url);
    // On desktop 34 and 35 face each other, so advance to that spread from 32–33.
    const previous=mobile?34:32;
    await page.locator('#pageJumpInput').fill(String(previous));
    await page.locator('#pageJumpInput').press('Enter');
    await visible(page,previous);
    await page.locator('#btnNextPage').click();
    await visible(page,35);
    const cards=page.locator('.page[data-page-num="35"] .catalog-product .catalog-image img');
    await cards.first().waitFor({state:'visible'});
    const thumbs=await cards.evaluateAll(async images=>Promise.all(images.map(async i=>{
      await i.decode(); return {src:new URL(i.currentSrc).pathname,width:i.naturalWidth};
    })));
    assert.equal(thumbs.length,6);
    for(const image of thumbs){assert.match(image.src,/\/assets\/card-previews\//);assert.ok(image.width>0)}
    // Hold the real HD request until the live DOM has painted its preview, then continue to the public server.
    await page.route('**/assets/editorial/s20-05.webp',async route=>{await releaseOriginal;await route.continue()});
    const sku=page.locator('.page[data-page-num="35"] [data-sku-id="s20-05"] .catalog-name');
    await sku.click();
    const detail=page.locator('#detailModal .detail-visual img');
    const first=await detail.evaluate(async i=>{await i.decode(); await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))); return {src:i.currentSrc,width:i.naturalWidth,rect:i.getBoundingClientRect().width}});
    assert.match(first.src,/\/assets\/card-previews\//);assert.ok(first.width>0 && first.rect>0);
    const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/2027/assets/editorial/s20-05.webp',{timeout:30000});
    allowOriginal();
    assert.equal((await response).status(),200);
    await page.waitForFunction(()=>{const i=document.querySelector('#detailModal .detail-visual img');return i && i.complete && i.currentSrc.endsWith('/assets/editorial/s20-05.webp') && i.naturalWidth===659},null,{timeout:30000});
    const hd=await detail.evaluate(i=>({src:i.currentSrc,size:[i.naturalWidth,i.naturalHeight],fit:getComputedStyle(i).objectFit}));
    assert.equal(hd.fit,'contain');
    await page.locator('#btnCloseDetail').click(); await page.locator('#detailModal').waitFor({state:'hidden'});
    assert.deepEqual(failed,[]);assert.deepEqual(unexpected,[]);
    console.log(JSON.stringify({entry:path,startingPage,mobile,previous,readerPages:112,thumbs,preview:first,hd}));
  } finally {
    allowOriginal(); await context.close();
  }
}
(async()=>{
  await checkBytes();
  const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  try{
    await smoke(browser,true,'/',35);
    await smoke(browser,false,'/2027/',8);
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
