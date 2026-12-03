'use strict';

const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const profiles = {
  fast: { latency: 30, downloadThroughput: 2500000, uploadThroughput: 2500000, connectionType: 'wifi' },
  slow: { latency: 150, downloadThroughput: 187500, uploadThroughput: 187500, connectionType: 'cellular3g' },
  loopback: { latency: 0, downloadThroughput: -1, uploadThroughput: -1, connectionType: 'wifi' }
};
const mime = {
  html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript',
  json: 'application/json', webp: 'image/webp', svg: 'image/svg+xml',
  woff2: 'font/woff2', png: 'image/png', mp3: 'audio/mpeg'
};
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function staticServer(site) {
  const bodies = new Map();
  return http.createServer((req, res) => {
    let name;
    try {
      name = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }
    if (name.endsWith('/')) name += 'index.html';
    const file = path.resolve(site, '.' + name);
    const edition = path.join(site, '2027') + path.sep;
    if ((file !== path.join(site, 'index.html') && !file.startsWith(edition))
        || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404).end();
      return;
    }
    const ext = path.extname(file).slice(1);
    const gzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '')
      && /^(html|js|css|json|svg)$/.test(ext);
    const key = file + ':' + gzip;
    if (!bodies.has(key)) {
      const original = fs.readFileSync(file);
      bodies.set(key, gzip ? zlib.gzipSync(original, { level: 6 }) : original);
    }
    const body = bodies.get(key);
    res.writeHead(200, {
      'Content-Type': mime[ext] || 'application/octet-stream',
      'Content-Length': body.length,
      'Cache-Control': 'no-store',
      'Timing-Allow-Origin': '*',
      ...(gzip ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {})
    }).end(body);
  });
}

// Playwright serializes this function into the page. Keep its dependencies local.
function observePaints() {
  performance.setResourceTimingBufferSize(3000);
  const now = () => Math.round(performance.now());
  const decoded = new WeakMap();
  const report = window.__bench = {
    marks: [], skeleton: {}, photos: {}, earliest: null, intent: {}, pending: {},
    hydrated: {}, settled: {}, readyAt: null, samples: 0, frameGaps: [], cardURLs: {},
    firstPendingSample: null
  };
  document.addEventListener('click', event => {
    const button = event.target.closest?.('.cover-open,#btnNextPage');
    if (!button) return;
    const current = Number(document.querySelector('#pageJumpInput')?.value || 1);
    const target = button.matches('.cover-open') ? 2 : current + 1;
    const nodes = [...document.querySelectorAll('.page[data-page-num="' + target + '"]')];
    report.intent[target] = now();
    report.marks.push({
      target, at: now(), readyAtTap: nodes.some(node => node.querySelector('.page-surface')),
      hasTappableNamePrice: nodes.some(node => node.querySelector('.catalog-name') && node.querySelector('.catalog-price'))
    });
  }, true);

  function overPage(node, x, y) {
    return x > 0 && y > 0 && x < innerWidth && y < innerHeight
      && document.elementFromPoint(x, y)?.closest('.page') === node;
  }
  function skeletonVisible(node, box) {
    return [.15, .35, .5, .7, .85].some(fx => [.2, .5, .8].some(fy =>
      overPage(node, box.x + fx * box.width, box.y + fy * box.height)));
  }
  function placeholderStyle(box, image) {
    const pseudo = which => {
      const style = getComputedStyle(box, which);
      return [style.content, style.background, style.animationName];
    };
    return {
      className: box.className, bg: getComputedStyle(box).background,
      before: pseudo('::before'), after: pseudo('::after'), opacity: getComputedStyle(image).opacity
    };
  }
  function observeImage(image, node, page) {
    const bounds = image.getBoundingClientRect();
    if (bounds.width < 3 || bounds.height < 3
        || !overPage(node, bounds.x + bounds.width / 2, bounds.y + bounds.height / 2)) return;
    const box = image.closest('.catalog-image');
    const sku = box.closest('[data-sku-id]').dataset.skuId;
    if (!image.complete || !image.naturalWidth) {
      report.pending[page] ??= { at: now(), sku, style: placeholderStyle(box, image) };
      report.firstPendingSample ??= { at: now(), num: page, sku };
      return;
    }
    if (!decoded.has(image)) {
      decoded.set(image, false);
      image.decode().then(() => decoded.set(image, true), () => decoded.set(image, false));
    }
    if (!decoded.get(image)) return;
    const style = getComputedStyle(image);
    if (Number(style.opacity) < .5 || style.visibility !== 'visible') return;
    const seen = { at: now(), page, sku, url: image.currentSrc || image.src };
    report.photos[page] ??= seen;
    report.earliest ??= seen;
  }

  let previousFrame = 0;
  function tick(timestamp) {
    const gap = timestamp - previousFrame;
    if (previousFrame && gap > 50) report.frameGaps.push(Math.round(gap));
    previousFrame = timestamp;
    report.samples++;
    const current = Number(document.querySelector('#pageJumpInput')?.value || 1);
    if (!document.documentElement.classList.contains('reader-booting')) report.readyAt ??= now();
    if (current > 1) report.settled[current] ??= now();
    for (const node of document.querySelectorAll('#flipbookRoot .page[data-page-num]:not([data-page-num="1"])')) {
      const page = Number(node.dataset.pageNum);
      if (page > 9) continue;
      if (node.querySelector('.page-surface')) report.hydrated[page] ??= now();
      const images = node.querySelectorAll('.catalog-image img');
      for (const image of images) {
        const url = image.currentSrc || image.src;
        if (!url) continue;
        const pages = report.cardURLs[url] ??= [];
        if (!pages.includes(page)) pages.push(page);
      }
      if (page > 6 || !(page in report.intent) || !node.getClientRects().length) continue;
      const bounds = node.getBoundingClientRect();
      if (bounds.width < 1 || bounds.height < 1) continue;
      if (node.querySelector('.page-skeleton') && skeletonVisible(node, bounds)) {
        const sample = report.skeleton[page] ??= { first: now(), last: now(), frames: 0 };
        sample.last = now();
        sample.frames++;
      }
      for (const image of images) observeImage(image, node, page);
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

async function tapWhenExposed(page, selector) {
  const point = await page.waitForFunction(selector => {
    for (const node of document.querySelectorAll(selector)) {
      const rect = node.getBoundingClientRect();
      const x = rect.x + rect.width / 2;
      const y = rect.y + rect.height / 2;
      if (rect.width > 0 && rect.height > 0 && node.contains(document.elementFromPoint(x, y))) return { x, y };
    }
    return false;
  }, selector);
  const { x, y } = await point.jsonValue();
  await point.dispose();
  await page.touchscreen.tap(x, y);
}

async function measure(browser, url, label, profile, outDir) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    locale: 'zh-CN', serviceWorkers: 'block'
  });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(45000);
    await context.addInitScript(observePaints);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    const networkMode = profiles[profile];
    await cdp.send('Network.emulateNetworkConditions', { offline: false, ...networkMode });
    const failures = [], pageErrors = [];
    page.on('requestfailed', req => failures.push({ url: req.url(), error: req.failure()?.errorText }));
    page.on('response', res => {
      if (res.status() >= 400) failures.push({ url: res.url(), status: res.status() });
    });
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.goto(url, { waitUntil: 'commit' });
    await tapWhenExposed(page, '.cover-open');
    for (let number = 2; number <= 6; number++) {
      await page.waitForFunction(n => Number(document.getElementById('pageJumpInput')?.value) === n, number);
      if (number < 6) {
        await sleep(95);
        await tapWhenExposed(page, '#btnNextPage');
      }
    }
    await page.waitForFunction(() => window.__bench.earliest && document.querySelector('.page[data-page-num="6"] .catalog-image img'));
    await page.waitForFunction(() => [...document.querySelectorAll('.page[data-page-num="6"] .catalog-image img')]
      .every(img => img.complete && img.naturalWidth > 0));
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const allCardsP6 = await page.evaluate(() => Math.round(performance.now()));
    // Include the baseline's delayed prefetch and the candidate's deferred fonts.
    await sleep(3000);
    await page.waitForLoadState('networkidle', { timeout: 60000 });
    const detail = await page.evaluate(() => ({
      report: window.__bench,
      resources: performance.getEntriesByType('resource').map(r => ({
        url: r.name, time: r.startTime, end: r.responseEnd, bytes: r.encodedBodySize,
        transfer: r.transferSize, duration: r.duration
      })),
      navigation: performance.getEntriesByType('navigation').map(n => ({
        bytes: n.encodedBodySize, uncoded: n.decodedBodySize, domContentLoaded: n.domContentLoadedEventEnd
      })),
      actual: { innerWidth, innerHeight, dpr: devicePixelRatio }
    }));
    const { report, resources } = detail;
    const visible = resources.filter(r => report.cardURLs[r.url]?.some(n => n <= 6));
    const all = resources.filter(r => report.cardURLs[r.url]);
    const sumBytes = list => list.reduce((sum, item) => sum + item.bytes, 0);
    const skeletonMs = {};
    for (const n of [2, 3, 4, 5, 6]) {
      skeletonMs[n] = report.skeleton[n] ? Math.max(0, report.hydrated[n] - report.skeleton[n].first) : 0;
    }
    const summary = {
      label, profile, browser: browser.version(), actual: detail.actual, networkMode,
      readyAt: report.readyAt, firstCard: report.earliest, allCardsP6, skeletonMs,
      measuredFrames: report.samples, largestFrameGapMs: Math.max(0, ...report.frameGaps),
      atTap: report.marks, pending: report.pending, visiblePageImageBytes: sumBytes(visible),
      visiblePageImageRequestCount: visible.length, allRequestedListImageBytes: sumBytes(all),
      allRequestedListImageCount: all.length, allWebpBodyBytes: sumBytes(resources.filter(r => /\.webp(?:\?|$)/.test(r.url))),
      failures, pageErrors, gzipNavigationBytes: detail.navigation
    };
    const prefix = path.join(outDir, label + '-' + profile);
    fs.writeFileSync(prefix + '.json', JSON.stringify({ summary, detail }, null, 2));
    await page.screenshot({ path: prefix + '.png', timeout: 12000 });
    console.log(JSON.stringify({
      label, profile, ms: summary.firstCard.at, visibleBytes: summary.visiblePageImageBytes,
      allBytes: summary.allRequestedListImageBytes, skeletonMs, failures: failures.length, pageErrors: pageErrors.length
    }));
    if (failures.length || pageErrors.length) process.exitCode = 1;
  } finally {
    await context.close();
  }
}

async function main() {
  const [dir, label, ...selected] = process.argv.slice(2);
  const usage = '用法：node scripts/measure-page-loading.cjs <站点仓库目录> <报告名> fast slow';
  if (dir === '--help') { console.log(usage); return; }
  if (!dir || !/^[a-z\d_-]+$/i.test(label || '') || !selected.length
      || selected.some(name => !Object.hasOwn(profiles, name))) throw Error(usage);
  const site = path.resolve(dir);
  if (!fs.existsSync(path.join(site, '2027/index.html'))) throw Error('站点目录缺少 2027/index.html');

  const { chromium } = require('playwright');
  const out = process.env.BOOK_BENCH_OUT
    ? path.resolve(process.env.BOOK_BENCH_OUT)
    : fs.mkdtempSync(path.join(os.tmpdir(), 'book-bench-'));
  fs.mkdirSync(out, { recursive: true });
  console.log('报告目录：' + out);
  const server = staticServer(site);
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  try {
    const browser = await chromium.launch({
      headless: true, channel: process.env.BOOK_BROWSER_CHANNEL || undefined,
      executablePath: process.env.BOOK_CHROMIUM_PATH || undefined
    });
    try {
      const url = 'http://127.0.0.1:' + server.address().port + '/';
      for (const profile of selected) await measure(browser, url, label, profile, out);
    } finally {
      await browser.close();
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
