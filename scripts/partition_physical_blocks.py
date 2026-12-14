#!/usr/bin/env python3
"""Lossless-feature spatial partitioning of original MZH FlatGeobuf for GitHub Raw.

The source is the previously validated full-resolution 2025 FlatGeobuf asset.
Features are assigned ONCE by geometry bbox centre, not clipped/simplified.
Per-file bbox is the UNION OF ACTUAL COMPLETE FEATURE BBOXES (not cell extent).
This ensures every intersected candidate is found even across tile boundaries.

The output consists of concatenated GeoJSONSeq lines compressed with gzip; the
native browser DecompressionStream can read each file without a server.
"""
import argparse
import gzip
import hashlib
import json
import math
import subprocess
import sys
from pathlib import Path

GRID = 0.20
EXPECTED_COUNT = 1511442
EXPECTED_SOURCE_SHA256 = "b1c4fffea7a91f5fa89f7e85e4841714817dc7508ea9bb444cb62ff315d60920"
MAX_BYTES = 90 * 1024 * 1024


def feature_bbox(geometry):
    coordinates = geometry.get("coordinates")
    if coordinates is None:
        raise ValueError("Missing source polygon coordinates")
    minimum_x, minimum_y = math.inf, math.inf
    maximum_x, maximum_y = -math.inf, -math.inf
    stack = [coordinates]
    while stack:
        item = stack.pop()
        if not isinstance(item, list) or not item:
            continue
        if isinstance(item[0], (float, int)):
            x, y = item[0], item[1]
            minimum_x = min(minimum_x, x)
            minimum_y = min(minimum_y, y)
            maximum_x = max(maximum_x, x)
            maximum_y = max(maximum_y, y)
        else:
            stack.extend(item)
    result = [minimum_x, minimum_y, maximum_x, maximum_y]
    if not all(math.isfinite(x) for x in result):
        raise ValueError("Invalid source geometry bbox")
    if result[0] < -180 or result[2] > 180 or result[1] < -90 or result[3] > 90:
        raise ValueError("Invalid EPSG:4326 coordinate in source")
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("original", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    with args.original.open("rb") as stream:
        sha = hashlib.file_digest(stream, "sha256").hexdigest()
    if sha != EXPECTED_SOURCE_SHA256:
        raise SystemExit("Full-geometry FlatGeobuf SHA mismatch; abort")
    print("Validated source SHA256:", sha, flush=True)

    process = subprocess.Popen(
        ["ogr2ogr", "-f", "GeoJSONSeq", "/vsistdout/", str(args.original),
         "-lco", "RS=NO", "-lco", "COORDINATE_PRECISION=15"],
        stdout=subprocess.PIPE,
        stderr=(args.output / "ogr2ogr-stderr.txt").open("wb"),
    )
    writers = {}
    records = {}
    total = 0
    try:
        for line in process.stdout:
            stripped = line.lstrip(b"\x1e").strip()
            if not stripped:
                continue
            feature = json.loads(stripped)
            if feature.get("type") != "Feature":
                raise ValueError("Unexpected GeoJSONSeq record")
            if "USAGEBUL" not in (feature.get("properties") or {}):
                raise ValueError("Missing USAGEBUL, refusing to publish")
            box = feature_bbox(feature["geometry"])
            # Store a complete feature in one and only one geographic shard.
            # Shard bounding boxes still cover its whole original geometry.
            x = math.floor(((box[0] + box[2]) / 2) / GRID)
            y = math.floor(((box[1] + box[3]) / 2) / GRID)
            key = f"g{x:04d}_{y:04d}"
            if key not in writers:
                name = key + ".geojsonl.gz"
                writers[key] = gzip.open(args.output / name, "wb", compresslevel=6)
                records[key] = {"name": name, "count": 0, "bbox": box[:]}
            writers[key].write(stripped + b"\n")
            record = records[key]
            record["count"] += 1
            env = record["bbox"]
            env[0], env[1] = min(env[0], box[0]), min(env[1], box[1])
            env[2], env[3] = max(env[2], box[2]), max(env[3], box[3])
            total += 1
            if total % 100000 == 0:
                print("Partitioned", total, "features into", len(records), "shards", flush=True)
    finally:
        if process.stdout:
            process.stdout.close()
        for writer in writers.values():
            writer.close()
    exit_code = process.wait()
    if exit_code:
        raise SystemExit(f"ogr2ogr failed ({exit_code}); see ogr2ogr-stderr.txt")
    if total != EXPECTED_COUNT:
        raise SystemExit(f"Source feature count mismatch {total} != {EXPECTED_COUNT}")

    entries = []
    for key, record in sorted(records.items()):
        path = args.output / record["name"]
        record["bytes"] = path.stat().st_size
        if record["bytes"] > MAX_BYTES:
            raise SystemExit(f"Too large for GitHub Git blob: {record['name']} {record['bytes']}")
        with path.open("rb") as stream:
            record["sha256"] = hashlib.file_digest(stream, "sha256").hexdigest()
        entries.append(record)
    manifest = {
        "schema": "via-eolica-original-geometry-partitioned-v1",
        "source": "МЗХ · Физически блокове, кампания 2025",
        "source_original_flatgeobuf_sha256": sha,
        "attribute": "USAGEBUL",
        "crs": "EPSG:4326",
        "simplified": False,
        "method": "full-original-geometry-geojsonl-gzip",
        "feature_assignment": "one file per feature, by original feature bbox centre",
        "bbox_semantics": "exact union of original whole-feature bounding boxes",
        "grid_degrees": GRID,
        "total_features": total,
        "files": entries,
    }
    (args.output / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, separators=(",", ":")) + "\n",
        encoding="utf-8"
    )
    print("VALIDATED:", total, "features in", len(entries), "shards.",
          "COMPRESSED BYTES:", sum(i["bytes"] for i in entries), flush=True)


if __name__ == "__main__":
    main()
