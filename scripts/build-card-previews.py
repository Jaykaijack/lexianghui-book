"""Build browser and file:// card previews from the published photographs.

Run from any directory with Python 3 and Pillow. No workbook, network, or
private assets are required. Content-addressed files are written before the
manifest so readers always see a complete generation.
"""
from __future__ import annotations

import hashlib
import io
import json
import re
from pathlib import Path
from tempfile import NamedTemporaryFile

from PIL import Image

SITE = Path(__file__).resolve().parents[1] / "2027"
DEST = SITE / "assets" / "card-previews"
MANIFEST = SITE / "data" / "card-previews.js"


def atomic_write(path: Path, data: bytes) -> None:
    if path.is_file() and path.read_bytes() == data:
        return
    with NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        tmp.write(data)
        staged = Path(tmp.name)
    staged.replace(path)


def approved_crops() -> set[str]:
    # A number of old cropped assets remain on disk. Only this reviewed list
    # is safe to display in a card. A file's presence alone is insufficient.
    reader = (SITE / "js/app.js").read_text(encoding="utf-8")
    approved = re.search(r"var croppedThumbnails = new Set\(\[(.*?)\]\);", reader, re.S)
    if not approved:
        raise ValueError("Could not locate the reader's approved crop list.")
    return set(re.findall(r"'([^']+)'", approved[1]))


def sparse_card_images(series: list[dict]) -> set[str]:
    # The reader paginates in groups of six and balances runs ending in
    # seven, eight, ten, thirteen, or fourteen. Only a short series or
    # the last three of a 6n+3 series can occupy a one-, two-, or three-item page.
    leaves = set()
    for group in series:
        products = group["products"]
        if len(products) <= 3:
            leaves.update(p["image"] for p in products)
        elif len(products) > 7 and len(products) % 6 == 3:
            leaves.update(p["image"] for p in products[-3:])
    return leaves


def small_image(source: str, long_edge: int) -> str:
    path = SITE / source
    previous_bytes = path.stat().st_size
    if previous_bytes <= 14 * 1024:
        return source
    with Image.open(path) as original:
        preview = original.copy()
    preview.thumbnail((long_edge, long_edge), Image.Resampling.LANCZOS)
    encoded = io.BytesIO()
    preview.save(encoded, format="WEBP", quality=83, method=4, exact=True)
    payload = encoded.getvalue()
    # Skip a second encoding when the transfer saving is negligible.
    if len(payload) >= previous_bytes - max(1024, previous_bytes // 10):
        return source
    digest = hashlib.sha256(payload).hexdigest()[:20]
    target = DEST / (digest + ".webp")
    atomic_write(target, payload)
    return target.relative_to(SITE).as_posix()


def main() -> None:
    catalog = json.loads((SITE / "data/catalog.json").read_bytes())
    wide_images = sparse_card_images(catalog["series"])
    ordered_images = sorted({p["image"] for s in catalog["series"]
                             for p in s["products"] if p["image"]})
    crops = approved_crops()
    DEST.mkdir(parents=True, exist_ok=True)
    manifest = {}
    for original in ordered_images:
        source = Path(original)
        card_source = original
        if source.stem in crops:
            card_source = (Path("assets/art/product-thumbs") / source.name).as_posix()
        with Image.open(SITE / original) as photo:
            width, height = photo.size
        card = small_image(card_source, 320)
        whole = small_image(original, 320) if card_source != original else ""
        wide = ""
        if original in wide_images and card != card_source:
            candidate = small_image(card_source, 480)
            if candidate != card:
                wide = candidate
        manifest[original] = [card, whole, wide, width, height]

    rows = [json.dumps(k, ensure_ascii=False) + ":" +
            json.dumps(row, ensure_ascii=False, separators=(",", ":"))
            for k, row in manifest.items()]
    result = "window.__CARD_PREVIEWS__={\n" + ",\n".join(rows) + "\n};\n"
    atomic_write(MANIFEST, result.encode("utf-8"))
    print(f"{len(manifest)} unique product images, {sum(bool(row[2]) for row in manifest.values())} larger card variants")


if __name__ == "__main__":
    main()
