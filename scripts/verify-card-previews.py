"""校验公开商品清单、在线及离线预览表，并将每份预览与对应原片比较。"""
from functools import lru_cache
import json
from pathlib import Path
import re
import subprocess

from PIL import Image, ImageChops, ImageStat


SITE = Path(__file__).resolve().parents[1] / "2027"
PREVIEWS = SITE / "assets/card-previews"
BYTE_LIMIT = 15_000


def require(condition, message):
    if not condition:
        raise ValueError(message)


@lru_cache(maxsize=None)
def inspect_photo(path):
    with Image.open(path) as image:
        image.load()
        rgba = image.convert("RGBA")
        alpha = rgba.getchannel("A")
        flat = Image.new("RGB", image.size, "white")
        flat.paste(rgba, mask=alpha)
        return (image.format, image.size, flat.resize((20, 20), Image.Resampling.BOX),
                alpha.resize((20, 20), Image.Resampling.BOX))


def check_photo(source, relative):
    preview = (SITE / relative).resolve()
    require(preview.parent == PREVIEWS and preview.suffix == ".webp" and preview.is_file(),
            f"缺少独立预览文件：{relative}")
    size = preview.stat().st_size
    require(0 < size <= BYTE_LIMIT, f"预览体积超出范围：{relative}，{size} 字节")
    fmt, (pw, ph), colors, alpha = inspect_photo(preview)
    _, (sw, sh), original_colors, original_alpha = inspect_photo(source)
    require(fmt == "WEBP", f"预览格式错误：{relative}")
    edge = max(pw, ph)
    require(min(440, max(sw, sh)) <= edge <= min(480, max(sw, sh)),
            f"预览长边异常：{relative}，{edge} 像素")
    scale = edge / max(sw, sh)
    require(abs(pw - sw * scale) <= 1 and abs(ph - sh * scale) <= 1,
            f"预览改变了商品比例：{relative}")
    # 同尺寸礼盒仍可能被映射到其他款式，同时检查低频颜色与透明轮廓。
    for a, b, tolerance in [(colors, original_colors, 9), (alpha, original_alpha, 3)]:
        distance = max(ImageStat.Stat(ImageChops.difference(a, b)).mean)
        require(distance < tolerance, f"预览与对应商品图不符：{relative}")
    return pw, ph


def main():
    catalog = json.loads((SITE / "data/catalog.json").read_bytes())
    products = [p for s in catalog["series"] for p in s["products"]]
    require(len(products) == catalog["meta"]["productCount"] == len({p["id"] for p in products}),
            "商品数量或唯一编号与目录不符")
    require(all(p["image"] for p in products), "存在缺少目录图的商品")
    sources = {p["image"] for p in products}

    manifest = json.loads((SITE / "data/card-previews.json").read_bytes())
    offline = subprocess.check_output(
        ["node", "-e", "global.window={};require('./data/card-previews.js');"
         "process.stdout.write(JSON.stringify(window.__CARD_PREVIEWS__));"], cwd=SITE)
    require(manifest == json.loads(offline), "在线及离线预览清单不一致")
    require(sources == manifest.keys(), "目录图与清单键不一致")
    require(len({row[0] for row in manifest.values()}) == len(sources),
            "不同图源未各自生成独立卡图")
    script = (SITE / "js/app.js").read_text(encoding="utf-8")
    approved = re.search(r"var croppedThumbnails = new Set\(\[(.*?)\]\);", script, re.S)
    require(approved, "无法识别阅读器中的审核裁版清单")
    crop_ids = set(re.findall(r"'([^']+)'", approved[1]))

    referenced = set()
    whole_count = 0
    for source, row in manifest.items():
        card, whole, wide, ow, oh, cw, ch = row
        original = (SITE / source).resolve()
        require(original.is_relative_to(SITE / "assets") and original.is_file(),
                f"目录原图缺失：{source}")
        require(inspect_photo(original)[1] == (ow, oh), f"原图尺寸与清单不符：{source}")
        card_source = (SITE / "assets/art/product-thumbs" / original.name
                       if original.stem in crop_ids else original)
        require(check_photo(card_source, card) == (cw, ch), f"卡图尺寸与清单不符：{card}")
        if card_source != original:
            require(whole and card != whole, f"裁版卡片缺少完整预览：{source}")
            whole_count += 1
        if whole:
            check_photo(original, whole)
        if wide:
            check_photo(card_source, wide)
        referenced.update(path for path in [card, whole, wide] if path)

    files = {p.relative_to(SITE).as_posix() for p in PREVIEWS.rglob("*") if p.is_file()}
    unused = sorted(files - referenced)
    require(not unused, f"预览目录有 {len(unused)} 个闲置文件，例如：{unused[:3]}")
    largest = max((SITE / path).stat().st_size for path in referenced)
    print(f"{len(products)} 款商品，{len(sources)} 个不同图源，{len(referenced)} 份独立预览；"
          f"{whole_count} 张审核裁版均配完整预览，最大 {largest} 字节。原图自引用、遗漏及闲置文件均为 0。")


if __name__ == "__main__":
    main()
