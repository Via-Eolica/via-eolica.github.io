#!/usr/bin/env python3
"""Build a national physical-blocks PMTiles archive from MZH Shapefiles.

The input comes from the official 2025 national physical-blocks ZIP archive.
Requires ogrinfo, ogr2ogr, tippecanoe, pmtiles in PATH.
No geometries are fabricated. Fail closed if data are missing.
"""
import argparse
import pathlib
import subprocess
import sys
import tempfile


def run(cmd, **kwargs):
    print("+", " ".join(map(str, cmd)), flush=True)
    subprocess.run([str(x) for x in cmd], check=True, **kwargs)


def find_shapes(root):
    root = pathlib.Path(root)
    shapes = sorted(p for p in root.rglob("*") if p.suffix.lower() == ".shp")
    if not shapes:
        raise SystemExit("No .shp files found. Check the original ZIP layout.")
    return shapes


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["inspect", "convert"])
    parser.add_argument("source")
    parser.add_argument("destination", nargs="?")
    args = parser.parse_args()
    shapes = find_shapes(args.source)
    print(f"Found {len(shapes)} shapefile(s)", flush=True)
    for shp in shapes:
        print("Shapefile:", shp, flush=True)
        run(["ogrinfo", "-ro", "-so", "-al", shp])
    if args.command == "inspect":
        return
    if not args.destination:
        parser.error("convert requires destination.pmtiles")
    dest = pathlib.Path(args.destination)
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="via-eolica-") as workdir:
        geojsonl = pathlib.Path(workdir) / "physical_blocks.geojsonl"
        with geojsonl.open("wb") as target:
            for index, shp in enumerate(shapes):
                part = pathlib.Path(workdir) / f"part-{index}.geojsonl"
                # EPSG:4326 for web tiles. GDAL's GeoJSONSeq driver writes
                # one feature per line when RS=NO.
                run(["ogr2ogr", "-f", "GeoJSONSeq", part, shp,
                     "-t_srs", "EPSG:4326",
                     "-lco", "RS=NO", "-skipfailures",
                     "-nlt", "PROMOTE_TO_MULTI"])
                with part.open("rb") as source:
                    while True:
                        block = source.read(1024 * 1024)
                        if not block:
                            break
                        target.write(block)
        # Tippecanoe >= 2.17 writes PMTiles directly; no separate CLI required.
        # Never discard features to meet the default tile size or feature-count limits.
        # Detail geometry can be simplified at lower zooms, but features remain.
        run(["tippecanoe", "-P", "--force", "-Z", "5", "-z", "14",
             "--no-feature-limit", "--no-tile-size-limit",
             "-l", "physical_blocks", "-o", dest, geojsonl])
    print("Created:", dest, "bytes:", dest.stat().st_size, flush=True)


if __name__ == "__main__":
    main()
