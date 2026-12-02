/* 全册关键词与预算价格带搜索引擎 */
(function (global) {
  'use strict';

  function parseRange(rangeStr) {
    if (!rangeStr || rangeStr === 'all') return null;
    var parts = rangeStr.split('-');
    return {
      min: Number(parts[0]) || 0,
      max: Number(parts[1]) || 999999
    };
  }

  function matchPrice(price, range) {
    if (!range) return true;
    if (price === null || price === undefined) return false;
    if (range.min === 0 && range.max === 100) return price < 100;
    if (range.min === 100 && range.max === 200) return price >= 100 && price < 200;
    if (range.min === 200 && range.max === 400) return price >= 200 && price < 400;
    return price >= range.min && price <= range.max;
  }

  function searchItems(indexedProducts, query, rangeStr) {
    var q = (query || '').trim().toLowerCase();
    var tokens = q ? q.split(/\s+/).filter(Boolean) : [];
    var range = parseRange(rangeStr);

    var matches = [];
    for (var i = 0; i < indexedProducts.length; i++) {
      var item = indexedProducts[i];
      if (!matchPrice(item.product.retailPrice, range)) continue;
      if (tokens.length > 0) {
        var hay = item.searchText;
        var ok = true;
        for (var j = 0; j < tokens.length; j++) {
          if (hay.indexOf(tokens[j]) === -1) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
      }
      matches.push(item);
    }
    return matches;
  }

  global.CatalogSearch = {
    searchItems: searchItems
  };
})(window);
