"""Version the edition's scripts and styles, then generate its root entry point."""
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


def stamp(match):
    path = match["path"]
    digest = hashlib.sha256((site / path).read_bytes()).hexdigest()[:10]
    return f'{match["attribute"]}="{path}?v={digest}"'


versioned = r'(?P<attribute>href|src)="(?P<path>(?:css|js|data)/[\w./-]+\.(?:css|js))\?v=[a-f0-9]+"'
edition = re.sub(versioned, stamp, edition)
entry.write_bytes(edition.encode("utf-8"))
root = edition.replace(marker, marker + '  <base href="/2027/">\n', 1)
(repo / "index.html").write_bytes(root.encode("utf-8"))
