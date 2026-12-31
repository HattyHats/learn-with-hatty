"""Regenerate the static release list from hatty-sites.json (no dependencies).
Run from the repository root after editing project release metadata.
"""
import html
import json
import re
from datetime import date
from pathlib import Path

projects = json.loads(Path("hatty-sites.json").read_text(encoding="utf-8"))
projects.sort(key=lambda p: (p["release"]["date"], p["id"] == "cyber"), reverse=True)

def row(project):
    r = project["release"]
    day = date.fromisoformat(r["date"]).strftime("%b %d, %Y").replace(" 0", " ")
    return (f'<li data-release-id="{html.escape(project["id"], quote=True)}">'
            f'<time datetime="{r["date"]}">{day}</time>'
            f'<a href="{html.escape(project["url"], quote=True)}">{html.escape(project["name"]+" · "+r["version"])} &rarr;</a>'
            f'<p>{html.escape(r["summary"])}</p></li>')

path = Path("index.html")
text = path.read_bytes().decode("utf-8")
for name, group in (("hub-release-latest", projects[:4]), ("hub-release-rest", projects[4:])):
    text, count = re.subn(f'(<ul class="hub-update-list" id="{name}">).*?(</ul>)',
                          lambda m: m[1] + "".join(map(row, group)) + m[2], text, count=1, flags=re.S)
    assert count == 1, f"Missing release list: {name}"
path.write_bytes(text.encode("utf-8"))
