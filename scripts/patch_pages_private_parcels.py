"""One-time private parcel UI patch of the exact last deployed Pages package.
Every non-UI file (including the original cadastral layers) must remain identical.
"""
import argparse
import hashlib
from pathlib import Path, PurePosixPath
import shutil
import tarfile

ROOT = Path(__file__).resolve().parents[1]
MODULES = {"wind-parcels.js": ("1", "private-3"),
           "regional-cadastre.js": ("wind-parcels-1", "wind-parcels-private-3"),
           "shared-view.js": ("wind-parcels-1", "wind-parcels-private-3"),
           "ve-language.js": ("wind-parcels-1", "wind-parcels-private-3")}
CHANGED = set(MODULES) | {"index.html"}
OLD_CAMERA = "if (!window.VeShareCodec.hasShare(location)) history.replaceState(history.state, '', location.pathname);"
NEW_CAMERA = "if (!window.VeShareCodec.hasShare(location)) history.replaceState(history.state, '', location.pathname + (new URLSearchParams(location.search).get('private') === '1' ? '?private=1' : ''));"

def inventory(site):
    result = {}
    for p in site.rglob("*"):
        if p.is_symlink():
            raise ValueError(f"Unexpected symlink in Pages output: {p}")
        if p.is_file():
            rel = p.relative_to(site).as_posix()
            if rel not in CHANGED:
                with p.open("rb") as f:
                    result[rel] = hashlib.file_digest(f, "sha256").hexdigest()
    return result

def extract(archive, site):
    if site.exists() and any(site.iterdir()):
        raise ValueError("Refusing to overwrite an existing Pages tree")
    site.mkdir(parents=True, exist_ok=True)
    with tarfile.open(archive, "r:*") as t:
        for member in t.getmembers():
            path = PurePosixPath(member.name)
            if path.is_absolute() or ".." in path.parts or not (member.isdir() or member.isfile()):
                raise ValueError("Unsafe member in previous Pages artifact")
        t.extractall(site, filter="data")

def patch(site):
    before = inventory(site)
    for necessary in ["robots.txt", "data/cadastre-national/manifest.json", "data/cadastre-national/overview-axis.pmtiles", "data/cadastre-national/overview-far.pmtiles"]:
        if necessary not in before:
            raise ValueError("Previous package is not the expected complete map: "+necessary)
    index = site / "index.html"
    text = index.read_text(encoding="utf-8")
    if text.count(OLD_CAMERA) != 1 or 'name="robots"' not in text:
        raise ValueError("Unexpected previous HTML")
    text = text.replace(OLD_CAMERA, NEW_CAMERA)
    for module, (old, new) in MODULES.items():
        prev, nxt = f'{module}?v={old}', f'{module}?v={new}'
        if text.count(prev) != 1 or not (site/module).is_file():
            raise ValueError("Unexpected script tag or missing module: "+module)
        text = text.replace(prev, nxt)
        shutil.copyfile(ROOT/module, site/module)
    index.write_text(text, encoding="utf-8")
    after = inventory(site)
    if before != after:
        raise ValueError("Unexpected change to a non-UI Pages file")
    print(f"PASS: {len(before)} unaffected files are byte-for-byte unchanged.", flush=True)

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("site", type=Path)
    parser.add_argument("--archive", required=True, type=Path)
    args = parser.parse_args()
    extract(args.archive, args.site)
    patch(args.site)
