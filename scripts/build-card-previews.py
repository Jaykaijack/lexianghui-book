"""Build content-addressed WebP previews and matching online/offline manifests.

Run with Python 3 and Pillow. Only published images are read. All new images
are installed before either manifest changes. Cached generations are left on
disk and can be pruned separately after checking their references.
"""
from __future__ import annotations

import hashlib
import io
import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import NamedTemporaryFile

from PIL import Image

SITE = Path(__file__).resolve().parents[1] / "2027"
DEST = SITE / "assets" / "card-previews"
LONG_EDGE = 440
MAX_BYTES = 15_000


def atomic_write(path: Path, data: bytes) -> None:
    if path.is_file() and path.read_bytes() == data:
        return
    tmp = NamedTemporaryFile(dir=path.parent, delete=False)
    staged = Path(tmp.name)
    try:
        with tmp:
            tmp.write(data)
        staged.replace(path)
    finally:
        staged.unlink(missing_ok=True)


def approved_crops() -> set[str]:
    # Unapproved historical crops can still be present in product-thumbs.
    reader = (SITE / "js/app.js").read_text(encoding="utf-8")
    match = re.search(r"var croppedThumbnails = new Set\(\[(.*?)\]\);", reader, re.S)
    if not match:
        raise ValueError("Could not locate the reader's approved crop list.")
    return set(re.findall(r"'([^']+)'", match[1]))


def encode_preview(image: Image.Image) -> bytes:
    def encode(quality: int) -> bytes:
        output = io.BytesIO()
        image.save(output, format="WEBP", method=5, quality=quality, alpha_quality=70)
        return output.getvalue()

    maximum_quality = 86
    payload = encode(maximum_quality)
    if len(payload) <= MAX_BYTES:
        return payload
    best = None
    low, high = 0, maximum_quality - 1
    while low <= high:
        quality = (low + high) // 2
        candidate = encode(quality)
        if len(candidate) <= MAX_BYTES:
            best = candidate
            low = quality + 1
        else:
            high = quality - 1
    if best is None:
        raise ValueError(f"Cannot meet {MAX_BYTES}-byte budget at {image.size}.")
    return best


def build_preview(path: Path) -> tuple[str, int, int]:
    with Image.open(path) as photo:
        if photo.format == "WEBP" and max(photo.size) <= LONG_EDGE and path.stat().st_size <= MAX_BYTES:
            payload = path.read_bytes()
        else:
            photo.thumbnail((LONG_EDGE, LONG_EDGE), Image.Resampling.LANCZOS)
            payload = encode_preview(photo)
        width, height = photo.size
    # Different catalog sources can contain identical pixels; keep each
    # independently replaceable without changing the other source's URL.
    source_key = path.relative_to(SITE).as_posix().encode("utf-8")
    digest = hashlib.sha256(source_key + b"\0" + payload).hexdigest()[:20]
    target = DEST / (digest + ".webp")
    atomic_write(target, payload)
    return target.relative_to(SITE).as_posix(), width, height


def main() -> None:
    catalog = json.loads((SITE / "data/catalog.json").read_bytes())
    originals = sorted({p["image"] for s in catalog["series"] for p in s["products"] if p["image"]})
    crops = approved_crops()
    DEST.mkdir(parents=True, exist_ok=True)

    def make_row(original: str) -> tuple[str, list]:
        source = SITE / original
        card_source = SITE / "assets/art/product-thumbs" / source.name if source.stem in crops else source
        with Image.open(source) as full:
            width, height = full.size
        card, card_width, card_height = build_preview(card_source)
        whole = build_preview(source)[0] if card_source != source else ""
        # Keep the legacy wide variant slot. The standard preview now serves
        # large cards too. Use the original dimensions for the detail view.
        return original, [card, whole, "", width, height, card_width, card_height]

    with ThreadPoolExecutor(max_workers=5) as workers:
        manifest = dict(workers.map(make_row, originals))
    body = json.dumps(manifest, ensure_ascii=False, separators=(",", ":"))
    atomic_write(SITE / "data/card-previews.json", (body + "\n").encode("utf-8"))
    atomic_write(SITE / "data/card-previews.js", ("window.__CARD_PREVIEWS__=" + body + ";\n").encode("utf-8"))
    print(f"{len(manifest)} catalog image sources, {sum(bool(row[1]) for row in manifest.values())} whole-photo variants.")


if __name__ == "__main__":
    main()
