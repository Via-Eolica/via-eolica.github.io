"""Patch an exact, previously successful Pages artifact; do not rebuild GIS data."""
import argparse
import hashlib
from pathlib import Path, PurePosixPath
import re
import shutil
import sys
import tarfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts.apply_crawl_policy import META, set_robots_meta
from scripts.stage_nature_audio import AUDIO_SCRIPT_VERSION, TRACKS, stage

CHANGED = {"index.html", "about.html", "scene-nature-audio.js",
           "assets/nature-audio/sources.json"}
CHANGED |= {f"assets/nature-audio/{track}.{ext}" for track in TRACKS for ext in ("mp3","ogg")}
TAG = re.compile(r'(scene-nature-audio\.js\?v=)[^"\s<>]+')

def checksum(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()

def inventory(site):
    result = {}
    for p in site.rglob("*"):
        if p.is_symlink():
            raise ValueError(f"Unexpected symlink in Pages output: {p}")
        if p.is_file():
            rel = p.relative_to(site).as_posix()
            if rel not in CHANGED:
                result[rel] = checksum(p)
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
    site = Path(site)
    before = inventory(site)
    if not before or "robots.txt" not in before or not (site/"data").is_dir():
        raise ValueError("Previous archive does not look like the validated Via Eolica site")
    index = site / "index.html"
    text = index.read_text(encoding="utf-8")
    if META not in text:
        raise ValueError("Previous index lacks crawler opt-out")
    updated, count = TAG.subn(lambda m: m.group(1)+AUDIO_SCRIPT_VERSION, text)
    if count != 1:
        raise ValueError("Expected exactly one existing audio module reference")
    index.write_text(updated, encoding="utf-8")
    about = set_robots_meta((ROOT/"about.html").read_text(encoding="utf-8"))
    (site/"about.html").write_text(about, encoding="utf-8")
    shutil.copyfile(ROOT/"scene-nature-audio.js", site/"scene-nature-audio.js")
    stage(site)
    after = inventory(site)
    if before != after:
        raise ValueError("Unexpected change to a non-audio/Info Pages file")
    print(f"Verified {len(before)} unaffected files are byte-for-byte unchanged.", flush=True)

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("site", type=Path)
    parser.add_argument("--archive", type=Path)
    args = parser.parse_args()
    if args.archive:
        extract(args.archive, args.site)
    patch(args.site)
