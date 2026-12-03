# 乐享惠 2027 新年画册

[打开画册](https://book.lexianghui.com.cn/)

这里保存客户可见的公开成品。GitHub Pages 从 `main` 分支根目录发布，正式入口是根目录 `index.html`（直接显示画册），旧 `/2027/` 继续可访问，两者共用同一批资源。

## 当前版本

本版沿用 A《瑞羊迎春》批准稿。封面题字为「瑞羊迎春，万家有福」「新春纳吉，岁岁皆安」。全册 112 页，包含 56 个系列、497 款商品。93 张商品页依照 14 个品类搭配新春食材插画。左右页均展示品类、品牌或系列名称及页码。上下两页目录分别用红梅和盘长结点题，选品指引沿用红梅边饰。品牌标志来自品牌官网、企业公开文件、品牌档案或可清晰辨认的原包装。品牌标志保存在 `2027/assets/art/brands/`，映射在 `2027/js/app.js`。缺少清晰原标时显示品牌名称。

首屏 HTML 内嵌封面小图，同稿高清图下载后自动接替。翻页音效在第一次点击、滑动或按键后启用，工具栏可以关闭，浏览器会记住选择。翻页时商品卡按显示尺寸加载等比例小图。打开详情先显示该款完整预览，高清原图解码后再替换。更换素材时，用盒面款名、规格和内配核对商品。抠图须保留透明提手、瓶肩和前景商品；存在遮挡时使用完整原片。

## 更新画册

1. 从最新 `main` 开始。若在另一台电脑构建，先核对封面贺词、品牌标志及「巴比」系列名称，再比对新旧商品 ID、规格与零售价。
2. 将完整 `dist/` 同步到本仓库的 `2027/`，保留根目录的 `CNAME` 与 `.nojekyll`。内页 canonical 指向正式根地址，更新商品图片后运行 `python scripts/build-card-previews.py` 生成卡图（需要 Pillow），再运行 `python scripts/sync-root.py` 更新资源版本并同步根入口。
3. 逐款检查单页、双页和矮横屏上的缩略图、详情图片和弹窗滚动复位。网页校样确认后再发布，在 [Actions](https://github.com/Jaykaijack/lexianghui-book/actions) 核实 Pages 状态，并从正式地址复验。

## 复测手机翻页速度

准备 Node.js 20 或以上版本。以下命令在当前仓库运行，依赖与基线副本放在仓库外。

```sh
npm install --prefix ../book-bench-tools playwright@1.57.0
node ../book-bench-tools/node_modules/playwright/cli.js install chromium
git worktree add --detach ../book-baseline 4777759
```

在 PowerShell 执行 `$env:NODE_PATH=(Resolve-Path ../book-bench-tools/node_modules).Path`，在 Bash 执行 `export NODE_PATH="$(cd ../book-bench-tools/node_modules && pwd)"`。然后对两个版本运行同一份脚本。

```sh
node scripts/measure-page-loading.cjs ../book-baseline baseline fast slow
node scripts/measure-page-loading.cjs . candidate fast slow
```

脚本启动仅本机可访问的 gzip 静态服务。每组从空缓存开始，模拟 390 × 844、DPR 2 的触屏。快网为 20 Mbps、RTT 30 ms，慢网为 1.5 Mbps、RTT 150 ms。封面可点击后连续翻 5 页，每次翻页到位后等 95 ms 再点下一页。对比时使用同一浏览器版本。使用已安装的 Chrome 可设 `BOOK_BROWSER_CHANNEL=chrome`，自定义 Chromium 可通过 `BOOK_CHROMIUM_PATH` 指定可执行文件。

终端会给出报告和截图的临时目录，可用 `BOOK_BENCH_OUT` 指定目录。JSON 中的 `firstCard.at` 从导航开始计时，到首张商品图已解码、位于可见页且不透明度至少 50% 为止。`skeletonMs` 记录翻页时可见的页码骨架时长。`visiblePageImageBytes` 统计已翻到页面的商品图响应体字节，`allRequestedListImageBytes` 包含额外预取的商品图。占位样式、网络失败和页面异常也会保存在报告中。
