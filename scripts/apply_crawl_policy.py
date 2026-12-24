"""Stage the voluntary crawler preference on GitHub Pages; never claim it controls access."""
import argparse
import re
from pathlib import Path

META = '<meta name="robots" content="noindex, nofollow, nosnippet, noimageindex, noarchive">'
META_TAG = re.compile(r'<meta\b[^>]*>', re.I)
ROBOTS_NAME = re.compile(r'\bname\s*=\s*(?:"(?:robots|googlebot|bingbot)"|\'(?:robots|googlebot|bingbot)\'|(?:robots|googlebot|bingbot)(?=\s|/?>))', re.I)
HEAD_END = re.compile(r'</head\s*>', re.I)
PRIVATE_NAMES = {'.git', '.github', '.env', 'credentials.json', 'id_rsa', 'id_ed25519', 'wind-osm-audit.json'}
PRIVATE_SUFFIXES = {'.pem', '.p12', '.pfx'}

def set_robots_meta(html):
    match = HEAD_END.search(html)
    if not match:
        raise ValueError("HTML document missing its closing head element")
    head = META_TAG.sub(lambda tag: "" if ROBOTS_NAME.search(tag.group()) else tag.group(), html[:match.start()])
    return head.rstrip() + "\n" + META + "\n" + html[match.start():]

def stage_crawl_policy(site, rules_file):
    site = Path(site)
    if not (site / 'index.html').is_file():
        raise ValueError("Pages output lacks index.html")
    # These are working inputs or credentials, not browser runtime assets.
    forbidden = []
    for path in site.rglob('*'):
        name = path.name.lower()
        if name in PRIVATE_NAMES or name.startswith('.env.') or path.suffix.lower() in PRIVATE_SUFFIXES:
            forbidden.append(str(path.relative_to(site)))
    if forbidden:
        raise ValueError("Refusing to publish working inputs or credential-like files: " + ", ".join(sorted(forbidden)))
    rules = Path(rules_file).read_text(encoding="utf-8")
    if not re.search(r'(?im)^User-agent:\s*\*\s*\nDisallow:\s*/\s*$', rules):
        raise ValueError("Default crawler policy must request no crawling")
    (site / 'robots.txt').write_text(rules, encoding="utf-8")
    pages = sorted(site.rglob("*.html"))
    for page in pages:
        source = page.read_text(encoding="utf-8")
        page.write_text(set_robots_meta(source), encoding="utf-8")
    print(f"Voluntary crawler policy staged on {len(pages)} HTML pages; selected private-input exposure checks passed.")

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument("site", type=Path)
    parser.add_argument("--rules", type=Path, default=Path(__file__).resolve().parents[1] / "robots.txt")
    args = parser.parse_args()
    stage_crawl_policy(args.site, args.rules)
