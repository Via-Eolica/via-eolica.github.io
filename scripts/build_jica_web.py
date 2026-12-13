#!/usr/bin/env python3
"""Build full-resolution, lazy-loaded JICA water overlays for Via Eolica Pages.

Source: verified JICA GeoPackage in the three ZIP parts committed to the repo.
No simplification, filtering, or feature dropping. Web copies are reprojected
from EPSG:32635 to EPSG:4326; the archive remains unchanged.
"""
import gzip
import hashlib
import json
import shutil
import sqlite3
import subprocess
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "_site"
MANIFEST = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
LAYERS = [
    "H_BgRiver", "H_BgRiver_LRS", "H_BgLake", "H_BgDanube",
    "H_BgIsland", "H_BgCatchment", "H_BgRiverBasin", "H_BgRBD",
    "H_BgChannel", "I_Channel_Pipe", "I_Dam", "I_Dikes",
    "I_Pump_Station", "I_Water_Intake", "I_Comp_Basin",
    "I_Irrigation_System", "N_EU_Catchments", "N_EU_WaterObjects",
    "HydroRasters", "Precipitation",
]

def sha256(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()

def run(*args):
    print("+", " ".join(map(str, args)), flush=True)
    subprocess.run(args, check=True)

def build():
    if not shutil.which("ogr2ogr"):
        raise RuntimeError("ogr2ogr not installed")
    OUT.mkdir(exist_ok=True)
    out = OUT / "jica"
    out.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        archive = tmp / MANIFEST["source_archive"]
        with archive.open("wb") as target:
            for part in MANIFEST["parts"]:
                source = ROOT / part["file"]
                if source.stat().st_size != part["size_bytes"] or sha256(source) != part["sha256"]:
                    raise ValueError(f"Incorrect part: {source}")
                with source.open("rb") as f:
                    shutil.copyfileobj(f, target, 1024 * 1024)
        if sha256(archive) != MANIFEST["source_archive_sha256"]:
            raise ValueError("ZIP checksum mismatch")
        with zipfile.ZipFile(archive) as z:
            if z.namelist() != [MANIFEST["gpkg_name"]]:
                raise ValueError(f"Unexpected ZIP contents: {z.namelist()}")
            gpkg = Path(z.extract(MANIFEST["gpkg_name"], tmp))
        if sha256(gpkg) != MANIFEST["gpkg_sha256"]:
            raise ValueError("GeoPackage checksum mismatch")
        db = sqlite3.connect(f"file:{gpkg}?mode=ro", uri=True)
        if db.execute("PRAGMA integrity_check").fetchone()[0] != "ok":
            raise ValueError("GeoPackage integrity check failed")
        available = {x[0] for x in db.execute("SELECT table_name FROM gpkg_contents WHERE data_type='features'")}
        if available != set(LAYERS):
            raise ValueError(f"Feature tables mismatch: {available ^ set(LAYERS)}")
        counts = {name: db.execute('SELECT COUNT(*) FROM "' + name + '"').fetchone()[0] for name in LAYERS}
        if sum(counts.values()) != 102358:
            raise ValueError(f"Unexpected feature total {sum(counts.values())}")
        db.close()

        metadata = []
        for name in LAYERS:
            raw = tmp / f"{name}.geojson"
            run("ogr2ogr", "-f", "GeoJSON", str(raw), str(gpkg), name,
                "-t_srs", "EPSG:4326",
                "-lco", "RFC7946=YES", "-lco", "COORDINATE_PRECISION=9")
            # Verify actual number of exported GeoJSON features before compressing.
            with raw.open("r", encoding="utf-8") as f:
                features = json.load(f).get("features", [])
                if len(features) != counts[name]:
                    raise ValueError(f"Lost features in {name}: {len(features)} vs {counts[name]}")
            del features
            compressed = out / (name + ".geojson.gz")
            with raw.open("rb") as source, gzip.open(compressed, "wb", compresslevel=7) as dest:
                shutil.copyfileobj(source, dest, 1024 * 1024)
            metadata.append({"id": name, "features": counts[name], "bytes": compressed.stat().st_size})
            print(name, counts[name], compressed.stat().st_size, flush=True)
            raw.unlink()
        (out / "layers.json").write_text(json.dumps({
            "source": "JICA historical data; validated GeoPackage",
            "source_crs": "EPSG:32635", "web_crs": "EPSG:4326",
            "full_geometry_no_simplification": True,
            "original_archive_sha256": MANIFEST["gpkg_sha256"],
            "total_features": sum(counts.values()),
            "layers": metadata,
        }, ensure_ascii=False, indent=2), encoding="utf-8")

    shutil.copyfile(ROOT / "jica-water-layers.js", OUT / "jica-water-layers.js")
    shutil.copyfile(ROOT / "jica-water.html", OUT / "jica-water.html")
    index = OUT / "index.html"
    html = index.read_text(encoding="utf-8")
    insert = '<script src="jica-water-layers.js" defer></script>'
    if insert not in html:
        html = html.replace("</body>", insert + "\n</body>", 1)
    index.write_text(html, encoding="utf-8")
    print("JICA water overlays built: 20 layers / 102358 objects")

if __name__ == "__main__":
    build()
