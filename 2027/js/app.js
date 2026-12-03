/* 乐享惠 2027 新年电子画册阅读器 */
(function (global) {
  'use strict';

  var PAGE_RATIO = 825 / 604;
  var SEARCH_BATCH_SIZE = 80;

  var BRAND_MARKS = {
    '来伊份': 'lyfen-company-2026-d649f44a.webp', '三只松鼠': 'three-squirrels-official-68fa0638.webp',
    '良品铺子': 'bestore-official-518e2cb2.svg', '沃隆': 'wolong-official-bc3e45d1.webp', '洽洽': 'qiaqia-official-81a96fd1.webp',
    '袋鼠先生': 'kangaroo.webp', '姚生记': 'yaoshengji-official-7968a785.webp',
    '江中猴菇': 'jiangzhong.webp', 'Danisa皇冠': 'danisa.webp',
    '南区老大房': 'nq-laodafang.webp', '立丰': 'lifeng.webp', '法丽兹': 'franzzi.webp',
    '燕之坊': 'yanzhifang.webp',
    '金龙鱼': 'jinlongyu-official-2cd7faab.webp', '邻家饭香': 'linjiafanxiang.webp',
    '特诺娜': 'tenorio-ea513e93.webp', '鲁花': 'luhua-official-7ec42903.webp', '清美': 'tramy-d2daf335.webp',
    '皇家小虎': 'royal-tiger-official-ea3113de.webp', '威尔伯': 'wellburn-5aebe1f5.webp',
    '印象外滩': 'impression-bund.webp', 
    '品尊轩': 'pinzunxuan-supplied-3bcda8b7.webp', '拾鲜生': 'shixiansheng.webp',
    '爱森': 'aisen-official-1d21f568.webp', '巴比': 'babi-official-10bfb62d.webp', '星巴克': 'starbucks.svg',
    '神探伍伍': 'detective55.webp', '徐福记': 'xufuji-official-dc37741c.webp'
  };

  function brandMarkHtml(brand, file) {
    var filename = file || BRAND_MARKS[brand];
    if (!filename) return '';
    return '<span class="brand-mark" data-brand="' + escapeHtml(brand) + '">' +
      '<img src="assets/art/brands/' + escapeHtml(filename) + '" alt="' +
      escapeHtml(brand) + '" draggable="false"></span>';
  }

  var CATEGORY_THEME = {
    坚果礼盒: 'theme-crimson',
    零食礼包: 'theme-crimson',
    饼干糕点: 'theme-champagne',
    咖啡饮品: 'theme-champagne',
    杂粮干货: 'theme-jade',
    米油调味: 'theme-jade',
    牛肉牛排: 'theme-obsidian',
    羊肉生鲜: 'theme-obsidian',
    生鲜猪肉: 'theme-navy',
    海鲜礼盒: 'theme-navy',
    家禽生鲜: 'theme-navy',
    混合生鲜: 'theme-navy',
    预制菜: 'theme-navy',
    早餐速食: 'theme-navy'
  };

  var CATEGORY_ILLUSTRATION = {
    坚果礼盒: 'nuts', 零食礼包: 'snacks',
    饼干糕点: 'pastry', 咖啡饮品: 'tea',
    杂粮干货: 'grain', 米油调味: 'oil',
    牛肉牛排: 'pasture', 羊肉生鲜: 'sheep', 生鲜猪肉: 'farm', 家禽生鲜: 'poultry',
    海鲜礼盒: 'sea', 混合生鲜: 'harvest',
    预制菜: 'banquet', 早餐速食: 'breakfast'
  };

  var state = {
    catalog: null,
    pages: [],
    pageNodes: [],
    indexedProducts: [],
    hydrated: new Set(),
    pageFlip: null,
    currentPageIndex: 0,
    totalPages: 0,
    isMobile: false,
    zoomLevels: [1, 1.35, 1.75],
    zoomIndex: 0,
    panX: 0,
    panY: 0,
    autoTimer: null,
    tocFilter: 'all',
    searchRange: 'all',
    searchQuery: '',
    resizeTimer: null
  };

  function el(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatPriceParts(val) {
    if (val === null || val === undefined) return { text: '详询', intPart: '', decPart: '' };
    var num = Number(val);
    if (!isFinite(num) || num <= 0) return { text: '详询', intPart: '', decPart: '' };
    var fixed = Number.isInteger(num) ? num + '.0' : num.toFixed(1);
    var seg = fixed.split('.');
    return { text: Number.isInteger(num) ? String(num) : fixed, intPart: seg[0], decPart: '.' + seg[1] };
  }

  function formatTwoDigit(n) {
    return n < 10 ? '0' + n : String(n);
  }

  /* ======================== 智能出版级分页 & 明细对齐解析 ======================== */
  function chunkProductsForPrint(products) {
    var n = products.length;
    if (n === 0) return [[]];
    if (n <= 7) return [products];
    if (n === 8) return [products.slice(0, 4), products.slice(4, 8)];
    if (n === 10) return [products.slice(0, 5), products.slice(5, 10)];
    if (n === 13) return [products.slice(0, 7), products.slice(7, 13)];
    if (n === 14) return [products.slice(0, 7), products.slice(7, 14)];

    var chunks = [];
    var idx = 0;
    while (idx < n) {
      var remain = n - idx;
      if (remain === 7) {
        chunks.push(products.slice(idx, idx + 7));
        break;
      }
      if (remain === 8) {
        chunks.push(products.slice(idx, idx + 4));
        chunks.push(products.slice(idx + 4, idx + 8));
        break;
      }
      chunks.push(products.slice(idx, idx + 6));
      idx += 6;
    }
    return chunks;
  }

  function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function parseSpecPair(rawItem, brand) {
    var s = String(rawItem || '').trim();
    if (!s) return { name: '', weight: '' };

    // Remove redundant brand prefix at display time (preserve fact intact)
    if (brand) {
      var cleanBrand = brand.replace(/\s+/g, '').trim();
      var bracketRe = new RegExp('^[【\\[]?' + escapeRegex(brand.trim()) + '[】\\]~·\\s]*', 'i');
      var stripped = s.replace(bracketRe, '').trim();
      if (!stripped && cleanBrand && cleanBrand !== brand.trim()) {
        stripped = s.replace(new RegExp('^[【\\[]?' + escapeRegex(cleanBrand) + '[】\\]~·\\s]*', 'i'), '').trim();
      }
      if (stripped.length >= 2) s = stripped;
    }
    // Strip internal batch suffixes like -JX
    s = s.replace(/[-_](?:JX|jx)$/g, '').trim();

    // Split trailing weight / unit expression
    var m = s.match(/^(.*?)[\s·]*((?:约)?\d+(?:\.\d+)?\s*(?:g|kg|ml|L|克|毫升|升|袋|盒|瓶|罐|包|枚|个|片|份|支|块|只|条)(?:\s*[*×x]\s*\d+[袋盒瓶罐包枚个片份支块只条g]?)?(?:[（(][^）)]*[）)])?)$/i);
    if (m && m[1].trim().length >= 2) {
      return { name: m[1].trim(), weight: m[2].replace(/\s+/g, '') };
    }
    return { name: s, weight: '' };
  }

  function previewContents(product, limit) {
    var items = product.contentsList || [];
    var rows = [];
    for (var i = 0; i < items.length && rows.length < limit;) {
      var first = i;
      var item = items[i++];
      if (/^\s*【每袋内配明细[：:]\s*$/.test(item)) {
        var closing = i;
        while (closing < items.length && !/[【】]/.test(items[closing])) closing++;
        if (closing < items.length && /^[^【】]*】\s*$/.test(items[closing])) {
          i = closing + 1;
          continue;
        }
      }
      while (i < items.length && items[i] === item) i++;
      var quantity = i - first;
      var row = parseSpecPair(item, product.brand);
      if (quantity > 1) {
        var count = /[×*＊✕xｘ]\s*\d/i.test(item) ? '共' + quantity + '组' : '×' + quantity;
        row.weight = [row.weight, count].filter(Boolean).join(' ');
      }
      rows.push(row);
    }
    return rows;
  }

  /* ======================== 1. 构建画册页面序列 ======================== */
  function buildPagesModel(catalog) {
    var pages = [];
    var indexedProducts = [];

    pages.push({ type: 'cover', pageNum: 1 });
    pages.push({ type: 'toc', pageNum: 2, section: 'ambient', title: '目录' });
    pages.push({ type: 'toc', pageNum: 3, section: 'fresh', title: '目录' });

    var curPageNum = 4;
    var seriesList = catalog.series || [];

    var categoriesOrder = [];
    var catMap = {};
    for (var i = 0; i < seriesList.length; i++) {
      var s = seriesList[i];
      if (!catMap[s.category]) {
        catMap[s.category] = { category: s.category, section: s.section, sectionTitle: s.sectionTitle, series: [] };
        categoriesOrder.push(catMap[s.category]);
      }
      catMap[s.category].series.push(s);
    }

    for (var c = 0; c < categoriesOrder.length; c++) {
      var grp = categoriesOrder[c];
      var theme = CATEGORY_THEME[grp.category] || 'theme-crimson';

      pages.push({
        type: 'hero',
        pageNum: curPageNum,
        category: grp.category,
        section: grp.section,
        theme: theme,
        featuredSeries: grp.series[0],
        seriesCount: grp.series.length,
        productCount: grp.series.reduce(function (total, series) { return total + series.products.length; }, 0)
      });
      curPageNum++;

      for (var k = 0; k < grp.series.length; k++) {
        var ser = grp.series[k];
        var products = ser.products || [];
        ser.startPage = curPageNum;

        var chunks = chunkProductsForPrint(products);
        for (var ch = 0; ch < chunks.length; ch++) {
          var slice = chunks[ch];
          pages.push({
            type: 'products',
            pageNum: curPageNum,
            series: ser,
            theme: theme,
            partIndex: ch + 1,
            partTotal: chunks.length,
            products: slice
          });

          for (var pIdx = 0; pIdx < slice.length; pIdx++) {
            var p = slice[pIdx];
            indexedProducts.push({
              product: p,
              seriesBrand: ser.brand,
              pageNum: curPageNum,
              searchText: [
                p.brand,
                p.category,
                p.seriesName,
                p.name,
                p.spec,
                p.contents,
                p.storage,
                p.delivery
              ]
                .join(' ')
                .toLowerCase()
            });
          }
          curPageNum++;
        }
      }
    }

    if ((pages.length + 1) % 2 !== 0) {
      pages.push({ type: 'service', pageNum: curPageNum });
      curPageNum++;
    }

    pages.push({ type: 'back', pageNum: curPageNum });

    return {
      pages: pages,
      indexedProducts: indexedProducts
    };
  }

  /* ======================== 2. 商业画册页面渲染器 ======================== */
  var initialLeaf = el('firstLeaf');
  var jacketMarkup = initialLeaf ? initialLeaf.innerHTML : '';

  function renderCoverHtml() {
    if (jacketMarkup) return jacketMarkup;
    return "<div class=\"book-cover book-cover-front approved-jacket\"> <picture class=\"jacket-plate\"> <source media=\"(max-width: 600px)\" srcset=\"assets/art/jacket-a-mobile-a832a9e5.webp\"> <img src=\"assets/art/jacket-a-print-85f56e64.webp\" width=\"967\" height=\"1289\" alt=\"红金封面，一只金羊从松枝间跃过山云\" fetchpriority=\"high\" draggable=\"false\"> </picture> <div class=\"jacket-transcript\"> <p>乐享惠</p><h1 class=\"book-cover-title\">2027 新春礼册</h1> <p>甄选年礼 · 鲜味家宴</p> <p class=\"book-cover-blessing\">瑞羊迎春，万家有福</p><p>新春纳吉，岁岁皆安</p> </div> <button class=\"cover-open\" type=\"button\" aria-label=\"翻开画册\"></button> </div>";
  }

  function renderBackCoverHtml() {
    return (
      '<div class="book-cover book-cover-back">' +
      '  <div class="book-cover-imprint">' +
      '    <p>乐享惠</p> <span>2027 新年画册</span>' +
      '  </div>' +
      '</div>'
    );
  }

  function renderTocPageHtml(pageObj) {
    var isFresh = pageObj.section === 'fresh';
    var series = (state.catalog.series || []).filter(function (s) {
      return s.section === pageObj.section;
    });
    var groups = [];
    var groupMap = {};
    for (var i = 0; i < series.length; i++) {
      var s = series[i];
      if (!groupMap[s.category]) {
        groupMap[s.category] = { category: s.category, items: [] };
        groups.push(groupMap[s.category]);
      }
      groupMap[s.category].items.push(s);
    }

    var html = '<div class="book-index' + (isFresh ? ' book-index-fresh' : '') + '">';
    html += '<div class="book-index-illustration">';
    html += '  <span class="book-index-masthead">乐享惠 2027 新春礼册</span><h2 class="book-index-title">目录</h2>';
    html += '</div>';
    html += '<div class="book-index-paper">';
    html += '  <div class="book-index-section"><h3>' + (isFresh ? '下篇 · 鲜味家宴' : '上篇 · 甄选年礼') + '</h3>';
    html += '  <span>' + groups.length + ' 个品类 · ' + series.length + ' 个系列</span></div>';
    html += '  <div class="book-index-scroll"><div class="book-index-columns">';
    for (var g = 0; g < groups.length; g++) {
      var grp = groups[g];
      html += '<section class="book-index-group"><h4>' + escapeHtml(grp.category) + '</h4>';
      for (var k = 0; k < grp.items.length; k++) {
        var it = grp.items[k];
        html +=
          '<button type="button" class="toc-entry book-index-entry" data-jump-page="' + it.startPage + '"' +
          ' aria-label="' + escapeHtml(it.title) + '，第 ' + it.startPage + ' 页">' +
          '  <span>' + escapeHtml(it.title) + '</span>' +
          '  <span class="book-index-leader" aria-hidden="true"></span>' +
          '  <span class="book-index-folio">' + formatTwoDigit(it.startPage) + '</span>' +
          '</button>';
      }
      html += '</section>';
    }
    html += '</div></div>';
    html += '<div class="book-index-footer"><span>乐享惠 · 2027</span><span>' + formatTwoDigit(pageObj.pageNum) + '</span></div>';
    html += '</div></div>';
    return html;
  }

  function chapterArt(category) {
    if (category === '坚果礼盒') return 'assets/art/chapter-nuts-d.webp';
    if (category === '咖啡饮品') return 'assets/art/chapter-coffee-e.webp';
    return 'assets/art/plate-' + CATEGORY_ILLUSTRATION[category] + '.webp';
  }

  function renderHeroOpenerHtml(pageObj) {
    var series = pageObj.featuredSeries;
    var section = pageObj.section === 'fresh' ? '下篇 · 鲜味家宴' : '上篇 · 甄选年礼';
    var count = pageObj.seriesCount + ' 个系列 · ' + pageObj.productCount + ' 款年礼';
    var blessing = { '坚果礼盒': '年节好味，开盒见喜', '咖啡饮品': '一杯暖意，慢享新春' }[pageObj.category];
    var title = '<h2>' + escapeHtml(pageObj.category) + '</h2>';
    var art = '<img class="chapter-illustration" src="' + chapterArt(pageObj.category) + '" alt="" decoding="async">';
    var copy = '<div class="chapter-copy"><p>' + section + '</p>' + title +
      '<div class="chapter-range">' + count + '</div></div>';
    if (blessing) {
      art = '<div class="chapter-jacket">' + art +
        '<header class="chapter-copy"><p>乐享惠 2027 新春礼册</p>' + title + '</header>' +
        '<div class="chapter-inscription"><strong>' + blessing + '</strong>' +
        '<small>品类氛围插画，并非具体商品实物</small></div></div>';
      copy = '';
    }
    return '<section class="chapter-page chapter-' + escapeHtml(pageObj.theme) +
      (blessing ? ' chapter-approved' : '') + '">' + art + copy +
      '<div class="chapter-footer"><button type="button" class="chapter-link" data-jump-page="' + series.startPage + '">' +
      (pageObj.seriesCount === 1 ? escapeHtml(series.title) : '翻阅本章') + ' <span aria-hidden="true">→</span></button>' +
      (blessing ? '<span class="chapter-navigation-meta">' + section + ' · ' + count + '</span>' : '') +
      '<span class="chapter-folio">' + formatTwoDigit(pageObj.pageNum) + '</span></div></section>';
  }

  function placeholderGiftSvg() {
    return (
      '<div class="card-img-placeholder">' +
      '  <svg viewBox="0 0 48 48" width="36" height="36" fill="none" stroke="currentColor" stroke-width="1.6">' +
      '    <rect x="8" y="18" width="32" height="22" rx="3"/>' +
      '    <path d="M6 18h36v-5H6z"/><path d="M24 13v27"/>' +
      '    <path d="M24 13c-4-6-11-5-10 0 1 3 6 0 10 0z"/><path d="M24 13c4-6 11-5 10 0-1 3-6 0-10 0z"/>' +
      '  </svg>' +
      '  <span>实物图待补</span>' +
      '</div>'
    );
  }

  var measurePattern = /(约\s*)?(\d+(?:\.\d+)?)\s*(千克|公斤|毫升|kg|ml|克|升|g|l)(?:\s*[*×x]\s*(\d+)([袋盒瓶罐包])?)?/i;

  function measureKey(match) {
    var unit = match[3].toLowerCase();
    var volume = /^(?:ml|毫升|l|升)$/.test(unit);
    var factor = /^(?:kg|千克|公斤|l|升)$/.test(unit) ? 1000 : 1;
    return [Boolean(match[1]), volume, Number(match[2]) * factor, Number(match[4] || 1)].join('|');
  }

  function displayProduct(product, seriesBrand) {
    var name = product.name;
    if (seriesBrand && (product.brand === seriesBrand || String(product.brand).split(/[（(]/)[0].trim() === seriesBrand)) {
      var prefix = new RegExp('^[【\\[]?' + escapeRegex(seriesBrand) + '[】\\]\\s·–—-]*', 'i');
      var shortName = name.replace(prefix, '').trim();
      if (shortName.length >= 2) name = shortName;
    }
    var spec = String(product.spec || '').trim();
    var original = { name: name, spec: spec };
    if (!spec) return original;

    // A bare number gets its unit only from an unambiguous measurement in the public product name.
    if (/^\d+(?:\.\d+)?$/.test(spec)) {
      var measures = Array.from(name.matchAll(new RegExp(measurePattern.source, 'gi')));
      if (measures.length !== 1 || measures[0][2] !== spec || measures[0][4]) return original;
      spec = measures[0][0];
    }
    var specMeasure = spec.match(measurePattern);
    if (!specMeasure || specMeasure.index !== 0) return original;
    var extra = spec.slice(specMeasure[0].length).trim();
    if (extra && !/^(?:[/／][袋盒瓶罐桶]|[（(][^()（）]+[)）])$/.test(extra)) return original;
    var key = measureKey(specMeasure);
    var titleMeasure = new RegExp('([（(]?)(' + measurePattern.source + ')([)）]?)([/／][袋盒瓶罐桶])?', 'gi');
    var cleaned = name.replace(titleMeasure, function (token, open, amount, approx, value, unit, count, pack, close, per, offset) {
      if (measureKey(amount.match(measurePattern)) !== key) return token;
      if (/[+＋×*]\s*$/.test(name.slice(0, offset)) || /^\s*[+＋×*]/.test(name.slice(offset + token.length))) return token;
      if (/[a-z]/i.test(name.charAt(offset + token.length))) return token;
      if (pack && specMeasure[5] && pack !== specMeasure[5]) return token;
      if (per && extra && per !== extra) return token;
      if (pack && !specMeasure[5] || per && !extra) spec = (pack ? amount : specMeasure[0]) + (per || extra);
      if (open && close) return ' ';
      return (open || '') + ' ' + (close || '');
    });
    if (cleaned === name) return original;
    if (extra && /^[（(]/.test(extra) && cleaned.trimEnd().endsWith(extra)) cleaned = cleaned.trimEnd().slice(0, -extra.length);
    cleaned = cleaned.replace(/\s+([）)】])/g, '$1').replace(/\s+[.—–-]+(?=\S)/g, ' ');
    cleaned = cleaned.replace(/^[\s·—–-]+|[\s·—–-]+$/g, '').replace(/\s+/g, ' ');
    if (cleaned.length < 2) return original;
    return { name: cleaned, spec: spec };
  }

  // Source-image fingerprints keep an approved crop tied to the exact photograph reviewed.
  var croppedThumbnails = new Set([
    's01-01-whole-04133a18', 's01-02-whole-0db5ce55', 's01-03-whole-e6efa135',
    's01-04-whole-387f0e8c', 's01-05-whole-902cfc7c', 's01-06-whole-cbb5bf62',
    'f0016f49ae', 'c6f8db60a2', '5fb78bf9b2', '0f13a26528', '713f2cffe7', '42f54c9e76',
    'faf44fa2af', '91f2696ae1', 'a41e0ad9df', '933fa42681', 'd18e6710b4', '1ec44aa843',
    '42b88ab5c9', 'ddfac42c5f', '9003f83c23', 'a700e486a0', '17733ade7b', '02354cdb6f',
    'aafbb6baac', 'e772858a69', '52dab8edd4', '6cd2f9435b', '11340e9dad', '16d30cc991',
    'db112e5536', 'b8a52bafae', '8a58280dc5', 'bfb598b783', '2cc91011f8', '0f98c7b898'
  ]);
  var framedThumbnails = new Set([
    '1aff74b0c2', 'aa5f97272f', '095aa5d1f3', 'f4d0ef86e8', '5997112d4a', 'c20c75b417',
    '7d54f69f14', '85f048d158', '5aca1d8cfe', 'd72b8bda68', 'a8dc37bf76', 'c704706ddf',
    'b072e7e5c1', 'a30fa17ae0', '207ce26bfc'
  ]);

  function imageFingerprint(path) {
    return path.slice(path.lastIndexOf('/') + 1).replace(/\.webp$/, '');
  }

  function imagePreviews(product) {
    return global.__CARD_PREVIEWS__ && global.__CARD_PREVIEWS__[product.image];
  }

  function productThumbnail(product, largeCard) {
    if (!product || !product.image) return '';
    var previews = imagePreviews(product);
    if (previews) return (largeCard && previews[2]) || previews[0];
    var key = imageFingerprint(product.image);
    return croppedThumbnails.has(key) ? 'assets/art/product-thumbs/' + key + '.webp' : product.image;
  }

  function photoCaption(product) {
    var image = product.image || '';
    if (/-label\.webp$/.test(image)) return '包装细节';
    if (/-contents\.webp$/.test(image)) return product.id === 's25-08' ? '礼盒内配局部' : '礼盒内配';
    return '';
  }

  function productImageClass(product) {
    if (photoCaption(product)) return 'is-edited-photo is-package-detail';
    if (/^assets\/(?:editorial\/|art\/product-thumbs\/)/.test(product.image || '')) return 'is-edited-photo';
    var key = imageFingerprint(product.image || '');
    if (croppedThumbnails.has(key)) return 'is-cropped-photo';
    if (/^(清美|皇家小虎)/.test(product.brand) || framedThumbnails.has(key)) {
      return 'is-source-frame';
    }
    return product.imgMode === 'cutout' ? 'is-cutout' : 'is-photo';
  }

  function renderProductsPageHtml(pageObj, lowPriority) {
    var series = pageObj.series;
    var count = pageObj.products.length;
    var brand = series.brand || '';
    var subject = series.title || brand || series.category;
    var imprints = [series.category];
    var mark = brandMarkHtml(brand);
    if (!mark && brand && !subject.includes(brand)) imprints.push(brand);

    var html = '<div class="catalog-sheet ' + escapeHtml(pageObj.theme) + '" data-category="' + escapeHtml(series.category) + '">';
    html += '<header class="catalog-heading"><div class="catalog-heading-copy">';
    html += '<p class="catalog-imprint">' + escapeHtml(imprints.join(' · ')) + '</p>';
    if (mark) {
      var caption = subject.startsWith(brand) ? subject.slice(brand.length).trim() : subject;
      if (!caption && ['星巴克', '神探伍伍', '特诺娜'].includes(brand)) caption = brand;
      var longClass = caption.length >= 8 ? ' catalog-long-title' : '';
      html += '<h3 class="catalog-series-name catalog-brand-line' + longClass + '">' + mark +
        (caption ? '<span class="brand-caption" style="--caption-count:' + caption.length + '">' + escapeHtml(caption) + '</span>' : '') + '</h3>';
    } else {
      html += '<h3 class="catalog-series-name catalog-word-title" style="--word-count:' + subject.length + '">' + escapeHtml(subject) + '</h3>';
    }
    html += '</div>';
    if (pageObj.partTotal > 1) {
      html += '<span class="catalog-part">' + pageObj.partIndex + ' / ' + pageObj.partTotal + '</span>';
    }
    html += '</header><div class="catalog-grid layout-' + count + '">';

    pageObj.products.forEach(function (product, index) {
      var wide = count === 2 || (count === 3 && index === 0) || (count === 5 && index === 4) || (count === 7 && index === 6);
      var price = formatPriceParts(product.retailPrice);
      var thumbnail = productThumbnail(product, count <= 3 && global.devicePixelRatio >= 1.5);
      var previews = imagePreviews(product);
      var dimensions = previews ? ' width="' + (previews[5] || previews[3]) + '" height="' + (previews[6] || previews[4]) + '"' : '';
      var display = displayProduct(product, brand);
      var specs = previewContents(product, count <= 4 ? 6 : 4);

      html += '<article class="editorial-item catalog-product' + (wide ? ' is-wide' : '') + '" data-sku-id="' + escapeHtml(product.id) + '">';
      html += '<div class="catalog-image ' + productImageClass(product) + '"' +
        (photoCaption(product) ? ' data-caption="' + escapeHtml(photoCaption(product)) + '"' : '') + '>';
      html += thumbnail
        ? '<img src="' + escapeHtml(thumbnail) + '" alt="' + escapeHtml(product.name) + '"' + dimensions +
          ' decoding="async" fetchpriority="' + (lowPriority ? 'low' : 'high') + '" draggable="false">'
        : placeholderGiftSvg();
      html += '</div><div class="catalog-product-copy">';
      html += '<button type="button" class="catalog-name" title="' + escapeHtml(display.name) + '" aria-label="查看' + escapeHtml(display.name) + '详情"><span>' + escapeHtml(display.name) + '</span></button>';

      if (specs.length) {
        html += '<ul class="catalog-specs">';
        specs.forEach(function (row) {
          html += '<li title="' + escapeHtml([row.name, row.weight].filter(Boolean).join(' ')) + '"><span>' + escapeHtml(row.name) + '</span>';
          if (row.weight) html += '<span class="catalog-spec-weight">' + escapeHtml(row.weight) + '</span>';
          html += '</li>';
        });
        html += '</ul>';
      }

      html += '<div class="catalog-price-row">';
      if (display.spec) html += '<span class="catalog-net" title="' + escapeHtml(display.spec) + '">' + escapeHtml(display.spec) + '</span>';
      if (price.intPart) {
        html += '<span class="catalog-price"><span class="catalog-price-unit">¥</span>' + price.text + '</span>';
      } else {
        html += '<span class="catalog-price catalog-price-inquiry">详询客服</span>';
      }
      html += '</div></div></article>';
    });

    html += '</div><footer class="catalog-folio"><span>参考零售价 · 点商品查看完整清单</span><span>' + formatTwoDigit(pageObj.pageNum) + '</span></footer></div>';
    return html;
  }

  function renderServicePageHtml(pageObj) {
    return (
      '<div class="service-page">' +
      '  <div class="service-head">' +
      '    <h2>企采礼赠 · 选品指引</h2>' +
      '    <p>全册汇总常温年礼与冷链生鲜两大篇章，支持目录跳页、单品搜寻与预算快选</p>' +
      '  </div>' +
      '  <div class="service-cards" role="region" aria-label="选品指引正文" tabindex="0">' +
      '    <div class="service-item"><h3>一、上篇 · 甄选年礼</h3><p>从坚果礼盒、糕点和咖啡，到杂粮、食用油与调味品，可按受赠人的口味和预算挑选。</p></div>' +
      '    <div class="service-item"><h3>二、下篇 · 鲜味家宴专场</h3><p>精选原切牛排、草原羊肉、品牌猪肉、海鲜大礼包、崇明家禽与预制早餐套餐，提供冷链储存与配送指引。</p></div>' +
      '    <div class="service-item"><h3>三、点击商品看完整清单</h3><p>点开商品，可查看已提供的实物图、规格与套餐明细。底部搜索支持按关键词或预算筛选。</p></div>' +
      '    <div class="service-item"><h3>四、市场参考价与企采对接</h3><p>册内标注价格为市场参考零售价，具体企采团购方案、提货礼券与区域物流安排请联系专属客服确认。</p></div>' +
      '  </div>' +
      '  <div class="editorial-footer"><span>乐享惠 · 2027</span><span>' + formatTwoDigit(pageObj.pageNum) + '</span></div>' +
      '</div>'
    );
  }

  function renderPageContent(pageObj, lowPriority) {
    if (pageObj.type === 'cover') return renderCoverHtml();
    if (pageObj.type === 'back') return renderBackCoverHtml();
    if (pageObj.type === 'toc') return renderTocPageHtml(pageObj);
    if (pageObj.type === 'hero') return renderHeroOpenerHtml(pageObj);
    if (pageObj.type === 'service') return renderServicePageHtml(pageObj);
    return renderProductsPageHtml(pageObj, lowPriority);
  }

  var nextSpreadTicket = 0;
  var priorityPages = [];

  function visibleSpread(index) {
    // With showCover enabled, desktop pairs are [1,2], [3,4], ...
    if (state.isMobile || index === 0) return [index];
    var left = index % 2 === 0 ? index - 1 : index;
    return left + 1 < state.pages.length ? [left, left + 1] : [left];
  }

  function settleCardPhoto(event) {
    var img = event.target, box = img.parentElement;
    if (!box || !box.classList.contains('catalog-image') || img.tagName !== 'IMG') return;
    if (event.type === 'load') {
      var fallback = box.querySelector('.card-img-placeholder');
      if (fallback) fallback.remove();
      box.dataset.photoState = 'ready';
    } else if (box.dataset.photoState !== 'error') {
      box.dataset.photoState = 'error';
      box.insertAdjacentHTML('beforeend', placeholderGiftSvg());
    }
  }

  function setImagePriority(container, priority) {
    container.querySelectorAll('img').forEach(function (img) {
      img.setAttribute('fetchpriority', priority);
    });
  }

  function hydratePage(index, lowPriority) {
    var node = state.pageNodes[index];
    if (!node) return;
    var priority = lowPriority ? 'low' : 'high';
    if (!state.hydrated.has(index)) {
      // Set priorities on inert markup before inserting it and starting requests.
      var template = document.createElement('template');
      template.innerHTML = '<div class="page-surface">' + renderPageContent(state.pages[index], lowPriority) + '</div>';
      setImagePriority(template.content, priority);
      template.content.querySelectorAll('.catalog-image > img').forEach(function (img) {
        img.parentElement.dataset.photoState = 'loading';
      });
      node.replaceChildren(template.content);
      state.hydrated.add(index);
    } else if (node.dataset.imagePriority !== priority) {
      setImagePriority(node, priority);
    }
    node.dataset.imagePriority = priority;
  }

  function preparePageWindow(index) {
    var ticket = ++nextSpreadTicket;
    var current = visibleSpread(index);
    priorityPages.forEach(function (i) {
      if (!current.includes(i)) hydratePage(i, true);
    });
    current.forEach(function (i) { hydratePage(i, false); });
    priorityPages = current;
    var next = current[current.length - 1] + 1;
    // Run before the next paint, independently of image loading or open dialogs.
    Promise.resolve().then(function () {
      if (ticket !== nextSpreadTicket) return;
      hydratePage(next, true);
      hydratePage(next + 1, true);
    });
  }

  /* ======================== 3. 初始化 StPageFlip ======================== */
  function computePageDimensions() {
    var stage = el('bookStage');
    var style = getComputedStyle(stage);
    var vw = stage.clientWidth;
    var isMobile = vw < 960;
    var availableWidth = vw - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    var availableHeight = stage.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    var singleWidth = Math.min(availableWidth, 604);
    var pageRatio = isMobile ? Math.max(PAGE_RATIO, Math.min(1.7, availableHeight / singleWidth)) : PAGE_RATIO;
    var pageWidth = Math.max(120, Math.floor(Math.min(availableWidth / (isMobile ? 1 : 2), availableHeight / pageRatio, 604)));
    return { width: pageWidth, height: Math.round(pageWidth * pageRatio), isMobile: isMobile };
  }

  function initFlipbook(targetPageIndex) {
    if (state.pageFlip) {
      try {
        state.pageFlip.destroy();
      } catch (e) {}
      state.pageFlip = null;
    }

    var frame = el('bookFrame');
    var root = el('flipbookRoot');
    if (!root) {
      root = document.createElement('div');
      root.id = 'flipbookRoot';
      root.className = 'flipbook-root';
      root.setAttribute('aria-live', 'polite');
      frame.innerHTML = '';
      frame.appendChild(root);
    }

    var dims = computePageDimensions();
    state.isMobile = dims.isMobile;
    frame.style.setProperty('--leaf-half', (dims.width / 2) + 'px');
    state.hydrated.clear();
    state.pageNodes = [];
    priorityPages = [];
    root.innerHTML = '';

    var leaves = document.createDocumentFragment();
    for (var i = 0; i < state.pages.length; i++) {
      var pageObj = state.pages[i];
      var div = document.createElement('div');
      div.className = 'page';
      if (pageObj.type === 'hero' || pageObj.type === 'products') {
        var category = pageObj.type === 'hero' ? pageObj.category : pageObj.series.category;
        div.dataset.illustration = CATEGORY_ILLUSTRATION[category] || 'nuts';
      }
      if (pageObj.type === 'products') {
        var leftLeaf = pageObj.pageNum % 2 === 0;
        var facing = state.pages[i + (leftLeaf ? 1 : -1)];
        if (facing && facing.type === 'products' && facing.series === pageObj.series) {
          div.classList.add(leftLeaf ? 'series-left' : 'series-right');
        }
      }
      var isHard = pageObj.type === 'cover' || pageObj.type === 'back';
      div.setAttribute('data-density', isHard ? 'hard' : 'soft');
      div.setAttribute('data-page-num', String(pageObj.pageNum));
      div.innerHTML = '<div class="page-skeleton">第 ' + pageObj.pageNum + ' 页</div>';
      leaves.appendChild(div);
      state.pageNodes.push(div);
    }
    root.appendChild(leaves);

    var pf = new global.St.PageFlip(root, {
      startPage: targetPageIndex || 0,
      width: dims.width,
      height: dims.height,
      size: 'fixed',
      minWidth: 240,
      maxWidth: 660,
      minHeight: 330,
      maxHeight: 900,
      showCover: true,
      usePortrait: dims.isMobile,
      maxShadowOpacity: 0.45,
      flippingTime: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 150 : 560,
      mobileScrollSupport: false,
      clickEventForward: false,
      swipeDistance: 35,
      showPageCorners: true
    });

    pf.loadFromHTML(root.querySelectorAll('.page'));
    pf.on('changeState', function (e) {
      if (state.pageFlip !== pf) return;
      var spread = visibleSpread(state.currentPageIndex);
      var previous = spread[0] - 1;
      if (e.data === 'flipping') {
        var turn = pf.getFlipController().getCalculation();
        if (turn) {
          var target = turn.getDirection() === 0 ? spread[spread.length - 1] + 1 : previous;
          if (target >= 0 && target < state.totalPages) preparePageWindow(target);
        }
      } else if ((e.data === 'user_fold' || e.data === 'fold_corner') && previous >= 0) {
        // After a deep link the reverse side can be untouched when dragging starts.
        visibleSpread(previous).forEach(function (i) {
          if (!state.hydrated.has(i)) hydratePage(i, true);
        });
      }
    });
    pf.on('flip', function (e) {
      if (state.pageFlip !== pf) return;
      var changedPage = state.currentPageIndex !== e.data;
      state.currentPageIndex = e.data;
      preparePageWindow(e.data);
      syncPageControls();
      if (changedPage && global.FlipSound) global.FlipSound.playFlip();
    });

    state.pageFlip = pf;
    state.currentPageIndex = pf.getCurrentPageIndex();
    preparePageWindow(state.currentPageIndex);
    syncPageControls();
  }

  function closeAllOverlays() {
    closeProductDetail();
    el('searchModal').hidden = true;
    el('shareModal').hidden = true;
    el('tocDrawer').hidden = true;
    el('tocBackdrop').hidden = true;
  }

  function goToPageNumber(pageNum, highlightSkuId) {
    var idx = Math.max(0, Math.min(state.pages.length - 1, pageNum - 1));
    preparePageWindow(idx);
    if (state.pageFlip) {
      state.pageFlip.turnToPage(idx);
      var actual = typeof state.pageFlip.getCurrentPageIndex === 'function' ? state.pageFlip.getCurrentPageIndex() : idx;
      state.currentPageIndex = actual;
    } else {
      state.currentPageIndex = idx;
    }
    syncPageControls();
    if (highlightSkuId) {
      setTimeout(function () {
        var card = document.querySelector('.editorial-item[data-sku-id="' + highlightSkuId + '"]');
        if (card) {
          card.classList.add('is-highlighted');
          setTimeout(function () {
            card.classList.remove('is-highlighted');
          }, 2200);
        }
      }, 120);
    }
  }

  function syncPageControls() {
    var cur = state.currentPageIndex + 1;
    var total = state.totalPages;
    el('pageJumpInput').value = String(cur);
    el('pageTotalLabel').textContent = '/ ' + total;
    var slider = el('pageSlider');
    slider.max = String(total);
    slider.value = String(cur);
    slider.style.setProperty('--page-progress', (100 * (cur - 1) / Math.max(1, total - 1)) + '%');
    el('btnSidePrev').disabled = el('btnPrevPage').disabled = el('btnFirstPage').disabled = cur <= 1;
    el('btnSideNext').disabled = el('btnNextPage').disabled = el('btnLastPage').disabled = cur >= total;
    var frame = el('bookFrame');
    if (frame) {
      frame.classList.toggle('is-front-cover', !state.isMobile && cur === 1);
      frame.classList.toggle('is-back-cover', !state.isMobile && cur === total);
      frame.classList.toggle('is-spread', !state.isMobile && cur > 1 && cur < total);
    }
    if (history && history.replaceState) {
      history.replaceState(null, '', global.location.pathname + global.location.search + (cur > 1 ? '#p=' + cur : ''));
    }
    updateThumbHighlight(cur);
  }

  /* ======================== 4. 目录抽屉 & 缩略图条 ======================== */
  function renderTocDrawer() {
    var body = el('tocDrawerBody');
    var series = (state.catalog.series || []).filter(function (s) {
      return state.tocFilter === 'all' || s.section === state.tocFilter;
    });

    var groups = [];
    var gMap = {};
    for (var i = 0; i < series.length; i++) {
      var s = series[i];
      var key = s.section + '::' + s.category;
      if (!gMap[key]) {
        gMap[key] = { section: s.section, category: s.category, items: [] };
        groups.push(gMap[key]);
      }
      gMap[key].items.push(s);
    }

    var html = '';
    for (var g = 0; g < groups.length; g++) {
      var grp = groups[g];
      var isFresh = grp.section === 'fresh';
      html += '<div class="drawer-cat">';
      html += '<div class="drawer-cat-head' + (isFresh ? ' is-fresh' : '') + '">' + escapeHtml(grp.category) + '</div>';
      for (var k = 0; k < grp.items.length; k++) {
        var it = grp.items[k];
        html +=
          '<button type="button" class="drawer-series-btn" data-jump-page="' + it.startPage + '">' +
          '  <span>' + escapeHtml(it.title) + ' (' + it.products.length + '款)</span>' +
          '  <span class="drawer-series-meta">P.' + it.startPage + '</span>' +
          '</button>';
      }
      html += '</div>';
    }
    body.innerHTML = html;
  }

  function renderThumbStrip() {
    var wrap = el('thumbStripScroll');
    var html = '';
    for (var i = 0; i < state.pages.length; i++) {
      var p = state.pages[i];
      var title = '封面';
      var sub = '乐享惠 2027 新春礼册';
      var preview = 'assets/art/jacket-a-thumb-90fb54bc.webp';
      if (p.type === 'toc') {
        title = p.section === 'ambient' ? '上篇目录' : '下篇目录';
        sub = '按品类查找系列';
        preview = p.section === 'ambient' ? 'assets/art/contents-upper-thumb.webp' : 'assets/art/contents-lower-thumb.webp';
      } else if (p.type === 'hero') {
        title = p.category;
        sub = '品类扉页';
        preview = chapterArt(p.category);
      } else if (p.type === 'products') {
        title = p.series.title;
        sub = p.series.category;
        preview = productThumbnail(p.products.find(function (product) { return product.image; }));
      } else if (p.type === 'service') {
        title = '选品指引';
        sub = '企采说明';
        preview = 'assets/art/guide-reader-thumb.webp';
      } else if (p.type === 'back') {
        title = '封底';
        sub = '乐享惠';
        preview = 'assets/art/back-cover-reader-thumb.webp';
      }
      html +=
        '<button type="button" class="thumb-item" data-jump-page="' + p.pageNum + '">' +
        '  <span class="thumb-preview thumb-preview-' + p.type + '" aria-hidden="true">' +
        (preview ? '<img src="' + escapeHtml(preview) + '" alt="" loading="lazy" decoding="async">' : '') + '</span>' +
        '  <span class="thumb-item-num">P.' + p.pageNum + '</span>' +
        '  <span class="thumb-item-title">' + escapeHtml(title) + '</span>' +
        '  <span class="thumb-item-sub">' + escapeHtml(sub) + '</span>' +
        '</button>';
    }
    wrap.innerHTML = html;
    updateThumbHighlight(state.currentPageIndex + 1);
  }

  function updateThumbHighlight(curPage) {
    var items = el('thumbStripScroll').children;
    for (var i = 0; i < items.length; i++) {
      var pNum = Number(items[i].getAttribute('data-jump-page'));
      var active = pNum === curPage || (!state.isMobile && curPage > 1 && pNum === curPage + 1);
      items[i].classList.toggle('active', active);
      if (pNum === curPage) items[i].setAttribute('aria-current', 'page');
      else items[i].removeAttribute('aria-current');
    }
  }

  /* ======================== 5. 商品详情弹窗 ======================== */
  var pendingDetailPhoto = null;

  function closeProductDetail() {
    el('detailModal').hidden = true;
    if (pendingDetailPhoto) {
      pendingDetailPhoto.removeAttribute('src');
      pendingDetailPhoto = null;
    }
  }

  function upgradeDetailPhoto(preview, originalPath) {
    function showingPreview() {
      return preview.isConnected && !el('detailModal').hidden;
    }

    function loadOriginal() {
      preview.onload = preview.onerror = null;
      if (!showingPreview()) return;
      var fallback;
      if (!preview.naturalWidth) {
        preview.hidden = true;
        preview.insertAdjacentHTML('afterend', placeholderGiftSvg());
        fallback = preview.nextElementSibling;
      }
      var source = global.localBookURL ? global.localBookURL(originalPath) : new URL(originalPath, document.baseURI).href;
      if (source === preview.src) return;
      var full = new Image();
      pendingDetailPhoto = full;
      full.alt = preview.alt;
      full.decoding = 'async';
      full.fetchPriority = 'high';

      function finished() {
        if (pendingDetailPhoto === full) pendingDetailPhoto = null;
      }

      function display() {
        if (pendingDetailPhoto === full && showingPreview()) {
          preview.replaceWith(full);
          if (fallback) fallback.remove();
        }
        finished();
      }

      if (!full.decode) {
        full.onload = display;
        full.onerror = finished;
      }
      full.src = source;
      if (full.decode) full.decode().then(display, finished);
    }

    // Start the larger request once the whole-box preview has loaded or failed.
    if (preview.complete) loadOriginal();
    else preview.onload = preview.onerror = loadOriginal;
  }

  function openProductDetail(skuId, card) {
    var found = null;
    for (var i = 0; i < state.indexedProducts.length; i++) {
      if (state.indexedProducts[i].product.id === skuId) {
        found = state.indexedProducts[i];
        break;
      }
    }
    if (!found) return;
    var p = found.product;
    var display = displayProduct(p);
    var markBrand = found.seriesBrand;
    var itemMark = brandMarkHtml(markBrand);
    if (markBrand === '老蟹坊' && p.name.includes('海鲜港') &&
        /\/(1ffcb20800|5542ce1c16|eadefaf7d2)\.webp$/.test(p.image || '')) {
      markBrand = '海鲜港';
      itemMark = '<span class="detail-badge">海鲜港</span>';
    }
    var isFresh = p.section === 'fresh';
    var pr = formatPriceParts(p.retailPrice);

    var contentsHtml = '';
    if (p.contentsList && p.contentsList.length > 0) {
      contentsHtml = '<ul class="detail-contents-list">';
      for (var j = 0; j < p.contentsList.length; j++) {
        contentsHtml += '<li>' + escapeHtml(p.contentsList[j]) + '</li>';
      }
      contentsHtml += '</ul>';
    } else {
      contentsHtml = '<p class="detail-empty-note">套餐明细请参考主图或详询客服确认最新配置。</p>';
    }

    var photoNote = (found.seriesBrand === '清美' || p.id === 's08-05')
      ? '<small class="detail-image-note">图片仅供参考，商品以实际发货为准。</small>' : '';
    if (photoCaption(p)) photoNote = '<small class="detail-image-note">' + escapeHtml(photoCaption(p)) + '</small>';
    if (p.image && state.indexedProducts.some(function (other) {
      return other.product.id !== p.id && other.product.image === p.image;
    })) {
      photoNote = '<small class="detail-image-note">系列参考图，内配见本款清单。</small>';
    }
    var previews = imagePreviews(p);
    var cardImage = card && card.querySelector('.catalog-image img');
    var firstPhoto = previews ? (previews[1] || (cardImage && cardImage.getAttribute('src')) || previews[0]) : p.image;
    var dimensions = previews && previews[3] && previews[4]
      ? ' width="' + previews[3] + '" style="aspect-ratio:' + previews[3] + '/' + previews[4] + '"'
      : '';
    var imgHtml = firstPhoto
      ? '<img src="' + escapeHtml(firstPhoto) + '" alt="' + escapeHtml(p.name) + '"' + dimensions + ' fetchpriority="high">'
      : placeholderGiftSvg();

    el('detailContent').innerHTML =
      '<div class="detail-visual">' + imgHtml + photoNote + '</div>' +
      '<div class="detail-info">' +
      '  <div class="detail-badges">' +
      '    <span class="detail-badge' + (isFresh ? ' is-fresh' : '') + '">' + escapeHtml(p.category) + '</span>' +
      itemMark +
      ((!itemMark || p.brand !== markBrand) ? '<span class="detail-badge' + (isFresh ? ' is-fresh' : '') + '">' + escapeHtml(p.brand) + '</span>' : '') +
      (isFresh ? '<span class="detail-badge is-fresh">冷链生鲜</span>' : '') +
      '  </div>' +
      '  <h2 id="detailTitle" class="detail-title">' + escapeHtml(display.name) + '</h2>' +
      '  <div class="detail-price-box">' +
      '    <span>市场参考零售价</span>' +
      '    <strong class="detail-price-num">' + (pr.intPart ? '¥' + pr.text : '详询客服') + '</strong>' +
      '  </div>' +
      '  <div class="detail-specs">' +
      '    <div class="detail-spec-item"><span>规格 / 净含量</span><strong>' + escapeHtml(display.spec || '详询客服') + '</strong></div>' +
      '    <div class="detail-spec-item"><span>保质期</span><strong>' + escapeHtml(p.shelfLife || '详询客服') + '</strong></div>' +
      '    <div class="detail-spec-item"><span>储存条件</span><strong>' + escapeHtml(p.storage || '详询客服') + '</strong></div>' +
      '    <div class="detail-spec-item"><span>物流与配送</span><strong>' + escapeHtml(p.delivery || '详询客服') + '</strong></div>' +
      '  </div>' +
      '  <div class="detail-contents">' +
      '    <h3>礼盒内配清单' + (p.contentsList && p.contentsList.length ? ' · ' + p.contentsList.length + ' 项' : '') + '</h3>' +
      contentsHtml +
      '  </div>' +
      '</div>';

    closeAllOverlays();
    el('detailModal').hidden = false;
    el('detailContent').scrollTop = 0;
    if (firstPhoto && firstPhoto !== p.image) {
      upgradeDetailPhoto(el('detailContent').querySelector('.detail-visual img'), p.image);
    }
  }

  /* ======================== 6. 搜索弹窗 ======================== */
  function runSearchUi(startIndex) {
    var start = startIndex || 0;
    var results = global.CatalogSearch.searchItems(
      state.indexedProducts,
      state.searchQuery,
      state.searchRange
    );
    var meta = el('searchMeta');
    var end = Math.min(start + SEARCH_BATCH_SIZE, results.length);
    var prefix = state.searchQuery.trim() || state.searchRange !== 'all' ? '匹配' : '全册';
    meta.textContent = prefix + ' ' + results.length + ' 款 · 已显示 ' + end + ' 款';
    var slice = results.slice(start, end);
    var html = '';
    for (var i = 0; i < slice.length; i++) {
      var item = slice[i];
      var p = item.product;
      var display = displayProduct(p);
      var pr = formatPriceParts(p.retailPrice);
      html +=
        '<button type="button" class="search-result-item" data-jump-page="' + item.pageNum + '" data-sku-id="' + escapeHtml(p.id) + '">' +
        (p.image ? '<img class="search-thumb" src="' + escapeHtml(productThumbnail(p)) + '" loading="lazy" alt="">' : '<div class="search-thumb"></div>') +
        '  <div class="search-info">' +
        '    <div class="search-name">' + escapeHtml(display.name) + '</div>' +
        '    <div class="search-sub">' + escapeHtml(p.category + ' · ' + p.brand + (display.spec ? ' · ' + display.spec : '')) + '</div>' +
        '  </div>' +
        '  <div class="search-right">' +
        '    <div class="search-price">' + (pr.intPart ? '¥' + pr.text : '详询') + '</div>' +
        '    <div class="search-page">第 ' + item.pageNum + ' 页</div>' +
        '  </div>' +
        '</button>';
    }
    if (slice.length === 0) {
      html = '<div style="padding:28px;text-align:center;color:#6e5a4f;font-size:13px;">未找到符合条件的商品，可尝试更换关键词或放宽预算区间。</div>';
    }
    if (end < results.length) {
      html += '<button type="button" class="search-more" data-next-index="' + end + '">再看 ' +
        Math.min(SEARCH_BATCH_SIZE, results.length - end) + ' 款</button>';
    }
    var list = el('searchResults');
    if (start) {
      var more = list.querySelector('.search-more');
      more.insertAdjacentHTML('beforebegin', html);
      var nextItem = list.children[start];
      if (document.activeElement === more) nextItem.focus({ preventScroll: true });
      more.remove();
      nextItem.scrollIntoView({ block: 'nearest' });
    } else {
      list.innerHTML = html;
      list.scrollTop = 0;
    }
  }

  /* ======================== 7. 分享与本地 QR 码 ======================== */
  function openShareModal() {
    closeAllOverlays();
    var shareUrl = 'https://book.lexianghui.com.cn/' + global.location.hash;
    el('shareUrlInput').value = shareUrl;
    var qrBox = el('qrBox');
    qrBox.innerHTML = '';
    if (typeof global.qrcode === 'function') {
      try {
        var qr = global.qrcode(0, 'M');
        qr.addData(shareUrl);
        qr.make();
        qrBox.innerHTML = qr.createSvgTag({ scalable: true, margin: 2 });
      } catch (e) {
        qrBox.textContent = '链接过长，请使用下方复制链接';
      }
    }
    el('copyToast').hidden = true;
    el('shareModal').hidden = false;
  }

  /* ======================== 8. 缩放与平移 ======================== */
  function applyZoom() {
    var scale = state.zoomLevels[state.zoomIndex];
    var layer = el('bookZoomLayer');
    if (scale === 1) {
      state.panX = 0;
      state.panY = 0;
    }
    layer.style.transform = 'translate(' + state.panX + 'px, ' + state.panY + 'px) scale(' + scale + ')';
    layer.classList.toggle('is-zoomed', scale > 1);
    el('btnZoom').classList.toggle('active', scale > 1);
    el('zoomBadge').hidden = scale === 1;
    el('zoomBadgeText').textContent = Math.round(scale * 100) + '%（可拖拽平移）';
  }

  function setupPanZoom() {
    var layer = el('bookZoomLayer');
    var dragging = false;
    var sx = 0;
    var sy = 0;

    layer.addEventListener('pointerdown', function (e) {
      if (state.zoomIndex === 0) return;
      dragging = true;
      sx = e.clientX - state.panX;
      sy = e.clientY - state.panY;
      layer.classList.add('is-dragging');
    });

    window.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      state.panX = e.clientX - sx;
      state.panY = e.clientY - sy;
      var scale = state.zoomLevels[state.zoomIndex];
      layer.style.transform = 'translate(' + state.panX + 'px, ' + state.panY + 'px) scale(' + scale + ')';
    });

    function finishDrag() {
      if (!dragging) return;
      dragging = false;
      layer.classList.remove('is-dragging');
    }
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
  }

  /* ======================== 9. 事件绑定与启动 ======================== */
  function bindEvents() {
    var frame = el('bookFrame');
    // PageFlip may clone a leaf during a turn. Capture works on originals and clones.
    frame.addEventListener('load', settleCardPhoto, true);
    frame.addEventListener('error', settleCardPhoto, true);
    var downPt = null;
    var interactiveSelector = '.editorial-item, .book-index-scroll, .service-cards, .chapter-link, .cover-open';
    var touchStart = null;

    function markInteractiveDown(e) {
      var target = e.target.closest(interactiveSelector);
      if (target || state.zoomIndex > 0) {
        var pt = e.touches ? e.touches[0] : e;
        if (pt) downPt = { x: pt.clientX, y: pt.clientY };
        if (e.type === 'touchstart') touchStart = e.touches.length === 1 ? downPt : null;
        e.stopPropagation();
      } else {
        downPt = null;
        touchStart = null;
      }
    }
    frame.addEventListener('mousedown', markInteractiveDown, true);
    frame.addEventListener('touchstart', markInteractiveDown, true);
    frame.addEventListener('touchcancel', function () { touchStart = null; }, true);
    frame.addEventListener('touchend', function (e) {
      var origin = touchStart;
      touchStart = null;
      var point = e.changedTouches[0];
      if (!origin || !point || !state.pageFlip || state.zoomIndex > 0 || e.touches.length) return;
      var dx = point.clientX - origin.x;
      var dy = point.clientY - origin.y;
      if (Math.abs(dx) < 42 || Math.abs(dx) < Math.abs(dy) * 1.25) return;
      if (e.cancelable) e.preventDefault();
      e.stopPropagation();
      if (dx < 0) state.pageFlip.flipNext();
      else state.pageFlip.flipPrev();
    }, { capture: true, passive: false });

    frame.addEventListener(
      'click',
      function (e) {
        if (e.target.closest('.cover-open') && state.currentPageIndex === 0 && state.zoomIndex === 0) {
          if (e.detail && downPt && Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) > 8) return;
          e.stopPropagation();
          state.pageFlip.flipNext();
          return;
        }
        var jumpEl = e.target.closest('.toc-entry, .chapter-link');
        if (jumpEl) {
          if (e.detail && downPt && Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) > 8) return;
          e.stopPropagation();
          var targetP = Number(jumpEl.getAttribute('data-jump-page'));
          if (targetP) goToPageNumber(targetP);
          return;
        }
        var skuEl = e.target.closest('.editorial-item, .chapter-product');
        if (skuEl) {
          if (e.detail && downPt && Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) > 8) return;
          e.stopPropagation();
          openProductDetail(skuEl.getAttribute('data-sku-id'), skuEl);
        }
      },
      true
    );

    el('btnSidePrev').addEventListener('click', function () {
      if (state.pageFlip) state.pageFlip.flipPrev();
    });
    el('btnSideNext').addEventListener('click', function () {
      if (state.pageFlip) state.pageFlip.flipNext();
    });
    el('btnPrevPage').addEventListener('click', function () {
      if (state.pageFlip) state.pageFlip.flipPrev();
    });
    el('btnNextPage').addEventListener('click', function () {
      if (state.pageFlip) state.pageFlip.flipNext();
    });
    el('btnFirstPage').addEventListener('click', function () {
      goToPageNumber(1);
    });
    el('btnLastPage').addEventListener('click', function () {
      goToPageNumber(state.totalPages);
    });

    el('pageSlider').addEventListener('input', function (e) {
      goToPageNumber(Number(e.target.value));
    });

    el('pageJumpInput').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        var n = parseInt(e.target.value, 10);
        if (!isNaN(n)) goToPageNumber(n);
        e.target.blur();
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeAllOverlays();
        return;
      }
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (e.key === 'ArrowLeft' && state.pageFlip) state.pageFlip.flipPrev();
      if (e.key === 'ArrowRight' && state.pageFlip) state.pageFlip.flipNext();
    });

    function openToc() {
      closeAllOverlays();
      renderTocDrawer();
      el('tocBackdrop').hidden = false;
      el('tocDrawer').hidden = false;
    }
    function closeToc() {
      el('tocBackdrop').hidden = true;
      el('tocDrawer').hidden = true;
    }
    el('btnToc').addEventListener('click', openToc);
    el('btnCloseToc').addEventListener('click', closeToc);
    el('tocBackdrop').addEventListener('click', closeToc);

    document.querySelectorAll('.drawer-tab').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.drawer-tab').forEach(function (b) {
          b.classList.remove('active');
        });
        btn.classList.add('active');
        state.tocFilter = btn.getAttribute('data-section');
        renderTocDrawer();
      });
    });

    el('tocDrawerBody').addEventListener('click', function (e) {
      var btn = e.target.closest('.drawer-series-btn');
      if (!btn) return;
      closeToc();
      goToPageNumber(Number(btn.getAttribute('data-jump-page')));
    });

    el('btnThumbs').addEventListener('click', function () {
      var panel = el('thumbStripPanel');
      panel.hidden = !panel.hidden;
      if (!panel.hidden && !el('thumbStripScroll').hasChildNodes()) renderThumbStrip();
      el('btnThumbs').classList.toggle('active', !panel.hidden);
    });
    el('btnCloseThumbs').addEventListener('click', function () {
      el('thumbStripPanel').hidden = true;
      el('btnThumbs').classList.remove('active');
    });
    el('thumbStripScroll').addEventListener('click', function (e) {
      var item = e.target.closest('.thumb-item');
      if (!item) return;
      goToPageNumber(Number(item.getAttribute('data-jump-page')));
    });

    function openSearch() {
      closeAllOverlays();
      runSearchUi();
      el('searchModal').hidden = false;
      setTimeout(function () {
        el('searchInput').focus();
      }, 40);
    }
    el('btnSearch').addEventListener('click', openSearch);
    el('btnCloseSearch').addEventListener('click', function () {
      el('searchModal').hidden = true;
    });
    el('searchModal').addEventListener('click', function (e) {
      if (e.target === el('searchModal')) el('searchModal').hidden = true;
    });
    el('searchInput').addEventListener('input', function (e) {
      state.searchQuery = e.target.value;
      runSearchUi();
    });
    el('priceChips').addEventListener('click', function (e) {
      var chip = e.target.closest('.price-chip');
      if (!chip) return;
      document.querySelectorAll('.price-chip').forEach(function (c) {
        c.classList.remove('active');
      });
      chip.classList.add('active');
      state.searchRange = chip.getAttribute('data-range');
      runSearchUi();
    });
    el('searchResults').addEventListener('click', function (e) {
      var more = e.target.closest('.search-more');
      if (more) {
        runSearchUi(Number(more.getAttribute('data-next-index')));
        return;
      }
      var item = e.target.closest('.search-result-item');
      if (!item) return;
      el('searchModal').hidden = true;
      goToPageNumber(Number(item.getAttribute('data-jump-page')), item.getAttribute('data-sku-id'));
    });

    el('btnCloseDetail').addEventListener('click', closeProductDetail);
    el('detailModal').addEventListener('click', function (e) {
      if (e.target === el('detailModal')) closeProductDetail();
    });

    el('btnZoom').addEventListener('click', function () {
      state.zoomIndex = (state.zoomIndex + 1) % state.zoomLevels.length;
      applyZoom();
    });
    el('btnResetZoom').addEventListener('click', function () {
      state.zoomIndex = 0;
      applyZoom();
    });
    setupPanZoom();

    el('btnAutoFlip').addEventListener('click', function () {
      if (state.autoTimer) {
        clearInterval(state.autoTimer);
        state.autoTimer = null;
        el('btnAutoFlip').classList.remove('active');
      } else {
        el('btnAutoFlip').classList.add('active');
        state.autoTimer = setInterval(function () {
          if (!state.pageFlip) return;
          if (state.currentPageIndex >= state.totalPages - 1) {
            goToPageNumber(1);
          } else {
            state.pageFlip.flipNext();
          }
        }, 3800);
      }
    });

    var soundButton = el('btnSound');
    function syncSoundButton() {
      var available = global.FlipSound && (global.AudioContext || global.webkitAudioContext);
      var on = !!available && global.FlipSound.isEnabled();
      soundButton.disabled = !available;
      soundButton.classList.toggle('active', on);
      soundButton.setAttribute('aria-pressed', String(on));
      soundButton.setAttribute('aria-label', '翻页音效');
      soundButton.title = available ? (on ? '关闭翻页音效' : '开启翻页音效') : '此浏览器不支持翻页音效';
      soundButton.querySelector('span').textContent = on ? '有声' : '静音';
      soundButton.querySelector('svg path').setAttribute('d', on ? 'M15 8a6 6 0 0 1 0 8 M18 5a10 10 0 0 1 0 14' : 'M16 9l6 6m0-6-6 6');
    }
    syncSoundButton();
    soundButton.addEventListener('click', function () {
      var on = global.FlipSound.toggle();
      syncSoundButton();
      if (on) global.FlipSound.playFlip();
    });

    el('btnShare').addEventListener('click', openShareModal);
    el('btnCloseShare').addEventListener('click', function () {
      el('shareModal').hidden = true;
    });
    el('shareModal').addEventListener('click', function (e) {
      if (e.target === el('shareModal')) el('shareModal').hidden = true;
    });
    el('btnCopyLink').addEventListener('click', function () {
      var val = el('shareUrlInput').value;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(val).then(function () {
          el('copyToast').hidden = false;
        });
      } else {
        el('shareUrlInput').select();
        document.execCommand('copy');
        el('copyToast').hidden = false;
      }
    });

    el('btnFullscreen').addEventListener('click', function () {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(function () {});
      } else {
        document.exitFullscreen().catch(function () {});
      }
    });

    window.addEventListener('resize', function () {
      clearTimeout(state.resizeTimer);
      state.resizeTimer = setTimeout(function () {
        if (!state.pageFlip) return;
        var newDims = computePageDimensions();
        if (
          newDims.isMobile !== state.isMobile ||
          newDims.width !== state.pageFlip.getSettings().width
        ) {
          initFlipbook(state.currentPageIndex);
        }
      }, 220);
    });
  }

  function loadCatalogAndStart() {
    global.bookDataReady.then(function (catalog) {
      if (catalog) startWithCatalog(catalog);
    });
  }

  function startWithCatalog(catalog) {
    state.catalog = catalog;
    var model = buildPagesModel(catalog);
    state.pages = model.pages;
    state.indexedProducts = model.indexedProducts;
    state.totalPages = model.pages.length;

    var startIdx = 0;
    var hashMatch = (global.location.hash || '').match(/p=(\d+)/);
    if (hashMatch) {
      var pNum = parseInt(hashMatch[1], 10);
      if (pNum >= 1 && pNum <= state.totalPages) {
        startIdx = pNum - 1;
      }
    }

    initFlipbook(startIdx);
    bindEvents();
    requestAnimationFrame(function () {
      function reveal() {
        document.documentElement.classList.remove('reader-booting', 'opens-inside');
      }
      // PageFlip's first frame initializes its animation clock. An earlier tap
      // can start its normal cover turn on this frame without another frame's wait.
      if (initialLeaf && initialLeaf.dataset.openRequested && startIdx === 0) {
        reveal();
        state.pageFlip.flipNext();
      } else {
        requestAnimationFrame(reveal);
      }
    });
  }

  document.addEventListener('DOMContentLoaded', loadCatalogAndStart);
})(window);
