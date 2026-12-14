#!/usr/bin/env python3
"""Build indexed original-geometry FlatGeobuf files from official MZH shapefiles.

Preserves all vertex coordinates (apart from CRS transform into EPSG:4326).
No simplification, no dropped features, no approximation. Fail closed if count
or required USAGEBUL attribute cannot be verified.
"""
import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path


def run(cmd):
    proc = subprocess.run([str(x) for x in cmd], check=True, text=True,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    return proc.stdout


def ogr_metadata(path):
    data = json.loads(run(["ogrinfo", "-ro", "-json", "-so", "-al", path]))
    layers = data.get("layers", [])
    if len(layers) != 1:
        raise RuntimeError(f"Expected a single GIS layer: {path} (got {len(layers)})")
    return layers[0]


def fields(layer):
    return {f.get("name", "").upper() for f in layer.get("fields", [])}


def total(layer):
    n = layer.get("featureCount")
    if n is None:
        raise RuntimeError(f"Missing featureCount for {layer.get('name')}")
    return int(n)


def envelope(layer):
    # GDAL's ogrinfo -json returns geometryFields[].extent
    for field in layer.get("geometryFields", []):
        extent = field.get("extent")
        if extent and len(extent) == 4:
            return [float(v) for v in extent]
    return None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("source", help="Extracted original MZH ZIP directory")
    parser.add_argument("output", help="Directory for indexed FGB and manifest")
    args = parser.parse_args()
    shapes = sorted(p for p in Path(args.source).rglob("*") if p.suffix.lower() == ".shp")
    if not shapes:
        raise RuntimeError("No original shapefiles; refusing to publish an empty manifest")
    output = Path(args.output)
    output.mkdir(parents=True, exist_ok=True)
    metadata = []
    for index, src in enumerate(shapes):
        before = ogr_metadata(src)
        if "USAGEBUL" not in fields(before):
            raise RuntimeError(f"USAGEBUL missing in {src}; inspect the official source")
        count_before = total(before)
        safe = re.sub(r"[^a-zA-Z0-9_-]+", "_", src.stem)[:65]
        dest = output / f"blocks_{index:03d}_{safe}.fgb"
        # GDAL FlatGeobuf SPATIAL_INDEX=YES writes an R-tree enabling
        # exact-geometry spatial reads. No -simplify / -skipfailures.
        run(["ogr2ogr", "-f", "FlatGeobuf", dest, src,
             "-t_srs", "EPSG:4326", "-nlt", "PROMOTE_TO_MULTI",
             "-lco", "SPATIAL_INDEX=YES"])
        after = ogr_metadata(dest)
        count_after = total(after)
        if count_after != count_before or "USAGEBUL" not in fields(after):
            dest.unlink(missing_ok=True)
            raise RuntimeError(f"Feature loss/USAGEBUL loss: {src}, {count_before} -> {count_after}")
        digest = hashlib.file_digest(dest.open("rb"), "sha256").hexdigest()
        record = {"name": dest.name, "source": src.name, "count": count_after,
                  "bytes": dest.stat().st_size, "sha256": digest,
                  "bbox": envelope(after)}
        if not record["bbox"]:
            raise RuntimeError(f"Missing extent for {dest}")
        metadata.append(record)
        print(json.dumps(record, ensure_ascii=False), flush=True)
    manifest = {"schema": "via-eolica-original-geometry-v1",
                "source": "Министерство на земеделието и храните · Физически блокове 2025",
                "attribute": "USAGEBUL", "crs": "EPSG:4326",
                "simplified": False, "spatial_index": "FlatGeobuf R-tree",
                "total_features": sum(p["count"] for p in metadata),
                "files": metadata}
    (output / "manifest-source.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print("Validated original geometry features:", manifest["total_features"], flush=True)


if __name__ == "__main__":
    main()
