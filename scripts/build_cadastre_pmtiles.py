#!/usr/bin/env python3
"""Build a province-sharded cadastral PMTiles dataset from the original KAIS ZIP files.

Usage:
    python3 scripts/build_cadastre_pmtiles.py \
      --archives /data/kais --report /data/national_report.csv --output build/cadastre

Inputs: ZIP files named 5-digit EKATTE.zip. Each contains one cadastral parcel
Shapefile, e.g. "поземлени имоти/Имоти (Polygon).shp".

The build is all-or-nothing relative to the source catalog: by default every
EKATTE named in national_report.csv must have a ZIP file. Missing ZIPs abort
before conversion, so partial coverage cannot be labelled "Bulgaria".
The original ZIPs are never altered.
"""
import argparse
import csv
import hashlib
import json
import re
import shutil
import subprocess
import tempfile
import zipfile
from collections import defaultdict
from pathlib import Path


def run(cmd):
    print("+", " ".join(map(str, cmd)), flush=True)
    subprocess.run([str(x) for x in cmd], check=True)


def report_records(path):
    with path.open(encoding="utf-8-sig", newline="") as src:
        items = list(csv.DictReader(src))
    if not items or not {"ekatte", "path", "status"}.issubset(items[0]):
        raise ValueError("Malformed national_report.csv")
    if len(set(r["ekatte"] for r in items)) != len(items):
        raise ValueError("Duplicate EKATTE values in report")
    if any(not re.fullmatch(r"\d{5}", r["ekatte"]) for r in items):
        raise ValueError("Invalid EKATTE in report")
    return items


def make_archive_index(root):
    index = {}
    for p in root.rglob("*.zip"):
        if not re.fullmatch(r"\d{5}\.zip", p.name, re.IGNORECASE):
            continue
        code = p.stem
        if code in index:
            raise ValueError(f"Duplicated ZIP for EKATTE {code}: {index[code]}, {p}")
        index[code] = p
    return index


def safe_extract(z, directory):
    base = directory.resolve()
    for entry in z.infolist():
        path = (base / entry.filename).resolve()
        if path != base and base not in path.parents:
            raise ValueError(f"Unsafe ZIP entry: {entry.filename}")
    z.extractall(base)


def find_parcels(root):
    shapes = list(root.rglob("*.shp"))
    names = [x for x in shapes if "имоти" in x.stem.lower() and "polygon" in x.stem.lower()]
    if len(names) != 1:
        raise ValueError(f"Expected one 'Имоти (Polygon)' shapefile; got {names}")
    return names[0]


def check_dependencies():
    missing = [x for x in ("ogr2ogr", "tippecanoe") if not shutil.which(x)]
    if missing:
        raise RuntimeError("Missing executables: " + ", ".join(missing))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--archives", required=True, type=Path)
    parser.add_argument("--report", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--start-zoom", type=int, default=8)
    parser.add_argument("--max-zoom", type=int, default=14)
    args = parser.parse_args()
    check_dependencies()

    records = report_records(args.report)
    archives = make_archive_index(args.archives)
    missing = sorted(set(r["ekatte"] for r in records) - set(archives))
    if missing:
        raise SystemExit(
            f"INCOMPLETE: {len(missing)}/{len(records)} EKATTE ZIP files missing. "
            f"First 30: {', '.join(missing[:30])}. No PMTiles published."
        )

    provinces = defaultdict(list)
    for r in records:
        province = r["path"].split("/")[0].removeprefix("област ").strip()
        if not province:
            raise ValueError(f"Invalid report path for {r['ekatte']}")
        provinces[province].append(r["ekatte"])
    if len(provinces) != 28:
        raise ValueError(f"Expected 28 provinces, report lists {len(provinces)}")

    args.output.mkdir(parents=True, exist_ok=True)
    manifest = {"type": "via-eolica-cadastre", "catalog_count": len(records),
                "source": "KAIS ZIP Shapefiles supplied by owner",
                "source_field_for_identifier": "cadnum",
                "source_field_for_previous_identifier": "oldident",
                "projection": "EPSG:4326", "provinces": []}
    with tempfile.TemporaryDirectory(prefix="via-eolica-kais-") as tmp:
        tmp = Path(tmp)
        for n, (province, codes) in enumerate(sorted(provinces.items()), 1):
            geojson = tmp / f"province-{n:02d}.geojsonl"
            counter = 0
            with geojson.open("wb") as target:
                for code in codes:
                    with tempfile.TemporaryDirectory(prefix="parcels-", dir=tmp) as folder:
                        folder = Path(folder)
                        with zipfile.ZipFile(archives[code]) as z:
                            if z.testzip() is not None:
                                raise ValueError(f"Broken ZIP {archives[code]}")
                            safe_extract(z, folder)
                        shp = find_parcels(folder)
                        part = folder / "parcels.geojsonl"
                        run(["ogr2ogr", "-f", "GeoJSONSeq", str(part), str(shp),
                             "-t_srs", "EPSG:4326", "-lco", "RS=NO",
                             "-nlt", "PROMOTE_TO_MULTI"])
                        # Preserve cadastral number, old identifier and all attributes.
                        with part.open("rb") as source:
                            for line in source:
                                if line.strip():
                                    target.write(line)
                                    counter += 1
                    if counter and counter % 100000 == 0:
                        print(f"{province}: processed {counter} parcels", flush=True)
            out = args.output / f"cadastre-{n:02d}.pmtiles"
            run(["tippecanoe", "-P", "--force",
                 "-Z", str(args.start_zoom), "-z", str(args.max_zoom),
                 "--drop-densest-as-needed", "--extend-zooms-if-still-dropping",
                 "-l", "cadastral_parcels", "-o", str(out), str(geojson)])
            geojson.unlink()
            digest = hashlib.file_digest(out.open("rb"), "sha256").hexdigest()
            manifest["provinces"].append({
                "name": province, "file": out.name, "ekatte_count": len(codes),
                "input_parcel_count": counter, "bytes": out.stat().st_size,
                "sha256": digest
            })
            print(province, counter, out.stat().st_size, flush=True)
    (args.output / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print("COMPLETE:", len(records), "EKATTE, 28 provinces,",
          sum(x["input_parcel_count"] for x in manifest["provinces"]), "source records")


if __name__ == "__main__":
    main()
