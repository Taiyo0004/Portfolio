"""Content-hash cache buster for static HTML/CSS/JS portfolios.

Run `python cache_bust.py` whenever you edit CSS or JS files.
It computes an 8-character SHA-256 hash of each CSS/JS file's contents
and updates all HTML references to `?v=<hash>`, so browsers fetch
updated files immediately while caching unchanged ones for 1 year.
"""

import hashlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ASSET_PATTERN = re.compile(
    r'((?:href|src)=")((?:css|js)/[A-Za-z0-9._-]+\.(?:css|js))(?:\?v=[a-f0-9]+)?(")'
)


def file_hash(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()[:8]


def main() -> None:
    hashes: dict[str, str] = {}
    for folder in ("css", "js"):
        d = ROOT / folder
        if not d.is_dir():
            continue
        for asset in sorted(d.iterdir()):
            if asset.is_file() and asset.suffix in {".css", ".js"}:
                rel = f"{folder}/{asset.name}"
                hashes[rel] = file_hash(asset)

    def replace(match: re.Match[str]) -> str:
        prefix, rel, suffix = match.groups()
        h = hashes.get(rel)
        return f"{prefix}{rel}?v={h}{suffix}" if h else match.group(0)

    for html_file in sorted(ROOT.glob("*.html")):
        original = html_file.read_text(encoding="utf-8")
        updated = ASSET_PATTERN.sub(replace, original)
        if updated != original:
            html_file.write_text(updated, encoding="utf-8")
            print(f"Updated {html_file.name}")

    print("\nActive content hashes:")
    for rel, h in hashes.items():
        print(f"  {rel}?v={h}")


if __name__ == "__main__":
    main()
