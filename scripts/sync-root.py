"""Version the edition's scripts and styles, then generate its root entry point."""
import base64
import hashlib
from pathlib import Path
import re

repo = Path(__file__).resolve().parent.parent
site = repo / "2027"
entry = site / "index.html"
edition = entry.read_text(encoding="utf-8")
marker = '  <meta charset="UTF-8">\n'
if edition.count(marker) != 1 or "<base " in edition:
    raise SystemExit("Unexpected edition entry; review root generation.")

# Keep the authored cascade order and relative asset URLs in one first-paint request.
styles = ("style", "book-front", "book-products", "book-reader", "book-art", "book-type")
bundle = b"\n".join((site / "css" / f"{name}.css").read_bytes() for name in styles)
(site / "css/book.css").write_bytes(bundle)

# A local file cannot load cross-origin fonts in every browser. Embed the
# same two core faces for offline reading, as the full offline stylesheet does.
core = (site / "css/book-fonts-core.css").read_text(encoding="utf-8")
inline_core = core.replace('url("../assets/fonts/', 'url("assets/fonts/')
edition, count = re.subn(r'(<style id="core-fonts">).*?(</style>)',
                         lambda m: m[1] + "\n" + inline_core + "  " + m[2],
                         edition, flags=re.DOTALL)
if count != 1:
    raise SystemExit("Expected one inline core font stylesheet.")


def embed_font(match):
    font = site / "assets/fonts" / match[1]
    encoded = base64.b64encode(font.read_bytes()).decode("ascii")
    return f'url("data:font/woff2;base64,{encoded}")'


offline_core, count = re.subn(r'url\("\.\./assets/fonts/([\w-]+\.woff2)"\)', embed_font, core)
if count != 2:
    raise SystemExit("Expected two core font faces for offline reading.")
(site / "assets/fonts/offline-core.css").write_bytes(offline_core.encode("utf-8"))


def stamp(match):
    path = match["path"]
    digest = hashlib.sha256((site / path).read_bytes()).hexdigest()[:10]
    return f'{match["attribute"]}="{path}?v={digest}"'


versioned = r'(?P<attribute>href|src|data-[\w-]+)="(?P<path>(?:css|js|data)/[\w./-]+\.(?:css|js|json))\?v=[a-f0-9]+"'
edition = re.sub(versioned, stamp, edition)
entry.write_bytes(edition.encode("utf-8"))
root = edition.replace(marker, marker + '  <base href="./2027/">\n', 1)
(repo / "index.html").write_bytes(root.encode("utf-8"))
