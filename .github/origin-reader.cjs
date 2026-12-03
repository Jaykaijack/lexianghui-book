const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
(async () => {
  const host = "book.lexianghui.com.cn";
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
    headless: true,
    args: ["--no-proxy-server", "--host-resolver-rules=MAP book.lexianghui.com.cn 124.222.36.80"]
  });
  try {
    const ctx = await browser.newContext({ viewport:{width:390,height:844}, deviceScaleFactor:2, isMobile:true, hasTouch:true });
    const page = await ctx.newPage();
    page.setDefaultTimeout(25000);
    const hosts = new Set(), errors = [], paths = new Set(), badStatus = [];
    page.on("request", req => {
      const u = new URL(req.url());
      if (u.protocol === "https:" || u.protocol === "http:") {
        hosts.add(u.hostname);
        paths.add(u.pathname);
      }
    });
    page.on("pageerror", e => errors.push(e.message));
    page.on("response", res => { if (res.status() >= 400) badStatus.push(res.status()+" "+new URL(res.url()).pathname); });
    const root = await page.goto("https://"+host+"/", {waitUntil:"domcontentloaded"});
    assert.match((await root.allHeaders()).server, /nginx/i);
    await page.waitForFunction(() => document.querySelectorAll("#flipbookRoot .page").length===112 && document.querySelector(".stf__block") && !document.documentElement.classList.contains("reader-booting"));
    await page.locator(".book-cover .cover-open:visible").first().click();
    let details = 0;
    for (let n=2; n<=11; ++n) {
      if(n>2) await page.locator("#btnNextPage").click();
      await page.waitForFunction(n => Number(document.getElementById("pageJumpInput").value)===n,n);
      const active = page.locator('.page[data-page-num="'+n+'"]').first();
      await active.waitFor({state:"visible"});
      const cards=active.locator(".catalog-product");
      if (!await cards.count()) continue;
      await page.waitForFunction(n=>{
        const imgs=[...document.querySelectorAll('.page[data-page-num="'+n+'"] .catalog-image img')];
        return imgs.length>0 && imgs.every(i=>i.complete&&i.naturalWidth>0);
      },n);
      if(details<3){
        await cards.first().locator(".catalog-name").click();
        await page.waitForFunction(()=>{const i=document.querySelector(".detail-visual img");return i?.complete && i.naturalWidth>0 && /\/(products|editorial)\//.test(new URL(i.currentSrc).pathname);});
        await page.locator("#btnCloseDetail").click();
        details++;
      }
    }
    await page.locator("#btnSearch").click();
    await page.locator("#searchInput").fill("星巴克");
    await page.locator(".search-result-item").first().waitFor({state:"visible"});
    assert.equal(details,3);
    assert.deepEqual([...hosts],[host]);
    assert.deepEqual(errors,[]);
    assert.deepEqual(badStatus,[]);
    console.log("Browser PASS: 10 page transitions, 3 details, 1 search; distinct paths:",paths.size,"HTTP(S) hosts:",[...hosts],"HTTP errors:",badStatus.length);
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});