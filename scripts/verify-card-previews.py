"""Check every public card, whole-image placeholder, and page transfer budget."""
import gzip
import json
import subprocess
from pathlib import Path
from functools import lru_cache
from PIL import Image, ImageChops, ImageStat

SITE = Path(__file__).resolve().parents[1] / "2027"
# Use the production page builder, so page numbers and sparse spreads are the
# same as in the reader. No network or browser globals are needed during build.
PAGE_MODEL = r"""
const fs = require('node:fs'), vm = require('node:vm');
const script = fs.readFileSync('js/app.js','utf8').trimEnd();
const ending = '})(window);';
if (!script.endsWith(ending)) throw Error('Unexpected reader module ending');
const env = {window:{}, document:{getElementById:()=>null, addEventListener(){}}};
vm.runInNewContext(script.slice(0,-ending.length) +
  'global.plan=buildPagesModel;global.crops=croppedThumbnails;' + ending,env);
const doc = JSON.parse(fs.readFileSync('data/catalog.json','utf8'));
const pages = env.window.plan(doc).pages.filter(p=>p.type==='products');
console.log(JSON.stringify({crops:[...env.window.crops], pages:pages.map(p=>({
 number:p.pageNum, images:p.products.map(item=>item.image)}))}));
"""


def require(ok, message):
    if not ok:
        raise ValueError(message)


@lru_cache(maxsize=None)
def signature(relative):
    file = (SITE / relative).resolve()
    require(file.is_relative_to(SITE) and file.is_file(), relative)
    with Image.open(file) as art:
        art.load()
        size = art.size
        rgba = art.convert("RGBA")
        opacity = ImageStat.Stat(rgba.getchannel("A")).mean[0]
        # Compare colours on white at a common resolution. This catches a
        # swapped gift photo even if both originals have the same aspect ratio.
        white = Image.new("RGB", size, "white")
        white.paste(rgba, mask=rgba.getchannel("A"))
        visual = white.resize((16, 16), Image.Resampling.BOX)
    return file.stat().st_size, size, opacity, visual


def check(source, preview, cap):
    before, (w, h), alpha, pixels = signature(source)
    size, (nw, nh), new_alpha, new_pixels = signature(preview)
    require(size <= before, f"Preview larger than original: {preview}")
    require(nw <= w and nh <= h, f"Unnecessary upsample: {preview}")
    ratio = max(nw, nh) / max(w, h)
    require(abs(nw - w * ratio) <= 1.01 and abs(nh - h * ratio) <= 1.01,
            f"Aspect changed: {preview}")
    if preview != source:
        require(max(nw, nh) <= cap, f"Unexpected dimensions: {preview}")
        require(abs(new_alpha - alpha) < 3, f"Alpha coverage changed: {preview}")
        delta = ImageStat.Stat(ImageChops.difference(pixels, new_pixels))
        require(max(delta.mean) < 9, f"Photo mismatch: {source} / {preview}")


def main():
    plan = json.loads(subprocess.check_output(["node", "-e", PAGE_MODEL], cwd=SITE))
    manifest_file = SITE / "data/card-previews.js"
    js = manifest_file.read_bytes().decode("utf-8")
    prefix = "window.__CARD_PREVIEWS__="
    require(js.startswith(prefix) and js.rstrip().endswith(";"), "Invalid manifest")
    manifest = json.loads(js[len(prefix):].strip().removesuffix(";"))
    pages = plan["pages"]
    sources = {p for leaf in pages for p in leaf["images"] if p}
    require(sources == manifest.keys(), "Manifest differs from the published catalog")
    approved = set(plan["crops"])
    baseline = {}
    for source in sorted(sources):
        card, whole, wide, w, h = manifest[source]
        name = Path(source)
        approved_card = (f"assets/art/product-thumbs/{name.name}"
                         if name.stem in approved else source)
        require(signature(source)[1] == (w, h), f"Incorrect dimensions: {source}")
        require(approved_card == source or whole, f"Missing full fallback: {source}")
        baseline[source] = approved_card
        check(approved_card, card, 320)
        check(source, whole or card, 320)
        if wide:
            check(approved_card, wide, 480)

    page_bytes = {}
    for page in pages:
        images = set(i for i in page["images"] if i)
        before = sum(signature(path)[0] for path in {baseline[k] for k in images})
        after = sum(signature(path)[0] for path in {manifest[k][0] for k in images})
        require(after <= before, f"Card bytes increase on page {page['number']}")
        page_bytes[page["number"]] = [before, after]
    outputs = list((SITE / "assets/card-previews").glob("*.webp"))
    used = {path for row in manifest.values() for path in row[:3]
            if path.startswith("assets/card-previews/")}
    require(all((SITE/path).is_file() for path in used), "Missing asset")
    print(json.dumps({
        "products": sum(len(p["images"]) for p in pages), "product_pages": len(pages),
        "unique_photos": len(sources), "approved_crops": sum(baseline[s]!=s for s in sources),
        "wide_variants": sum(bool(row[2]) for row in manifest.values()),
        "active_preview_files": len(used), "active_preview_bytes": sum((SITE/p).stat().st_size for p in used),
        "available_files": len(outputs), "manifest_gzip_bytes": len(gzip.compress(manifest_file.read_bytes())),
        "pages_before_after": {n:page_bytes[n] for n in [8,23,35,37,45] if n in page_bytes},
        "median_page_before_after": [sorted(x[i] for x in page_bytes.values())[len(pages)//2] for i in (0,1)]
    }, indent=2))


if __name__ == "__main__":
    main()
