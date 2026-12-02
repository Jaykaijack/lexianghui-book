"""Generate the root reader while sharing the existing edition's assets."""
from pathlib import Path

repo = Path(__file__).resolve().parent.parent
edition = (repo / "2027" / "index.html").read_text(encoding="utf-8")
marker = '  <meta charset="UTF-8">\n'
if edition.count(marker) != 1 or "<base " in edition:
    raise SystemExit("Unexpected edition entry; review root generation.")
root = edition.replace(marker, marker + '  <base href="/2027/">\n', 1)
(repo / "index.html").write_text(root, encoding="utf-8")
