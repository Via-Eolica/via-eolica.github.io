"""Patch only the two FLH data artifacts into the exact last deployed site."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import sys
import tarfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from scripts.stage_flh_outside import stage_flh_outside

CHANGED = {"data/flh-outside-restrictions.pmtiles",
           "data/flh-outside-restrictions-source.zip"}
SOURCE_MEMBERS = {"predlozhenie.shp", "predlozhenie.shx", "predlozhenie.dbf",
                  "predlozhenie.prj", "predlozhenie.cpg", "predlozhenie.qmd"}

def inventory(site):
    result = {}
    for p in site.rglob("*"):
        if p.is_symlink():
            raise ValueError(f"Unexpected symlink in Pages output: {p}")
        if p.is_file():
            if re.fullmatch(r"gps-(?:points|links|model)-\d+\.json(?:\.gz)?", p.name):
                raise ValueError("Private GPS file must never be in Pages output")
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
    required = {"index.html", "robots.txt", "flh-overlays.js", "flh-cell-values.mjs",
                "vendor/flh-vector-tile.mjs", "vendor/pmtiles.js",
                "data/flh-pgn.pmtiles", "data/flh-constrained.pmtiles",
                "data/cadastre-national/manifest.json"}
    if not required <= before.keys():
        raise ValueError("Previous package is not the expected complete map")
    index = (site / "index.html").read_text(encoding="utf-8")
    if 'name="robots"' not in index or "flh-overlays.js" not in index:
        raise ValueError("Unexpected previous HTML")
    target = site / "data/flh-outside-restrictions.pmtiles"
    with target.open("rb") as f:
        if f.read(8) != b"PMTiles\x03":
            raise ValueError("Previous FLH archive is not PMTiles v3")
    manifest = json.loads((ROOT / "data/flh-outside-restrictions-manifest.json").read_text(encoding="utf-8"))
    if {a["name"] for a in manifest["artifacts"]} != {Path(x).name for x in CHANGED} or len(manifest["artifacts"]) != 2:
        raise ValueError("Unexpected FLH output files")
    stage_flh_outside(ROOT / "data", site / "data")
    with target.open("rb") as f:
        if f.read(8) != b"PMTiles\x03":
            raise ValueError("Replacement is not PMTiles v3")
    with zipfile.ZipFile(site / "data/flh-outside-restrictions-source.zip") as z:
        if set(z.namelist()) != SOURCE_MEMBERS or z.testzip() is not None:
            raise ValueError("Unexpected or invalid original FLH source ZIP")
    if before != inventory(site):
        raise ValueError("Unexpected change to a non-FLH Pages file")
    print(f"PASS: {len(before)} unaffected files are byte-for-byte unchanged.", flush=True)

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("site", type=Path)
    parser.add_argument("--archive", required=True, type=Path)
    args = parser.parse_args()
    extract(args.archive, args.site)
    patch(args.site)
