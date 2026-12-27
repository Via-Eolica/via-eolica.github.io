#!/usr/bin/env python3
"""Aggregate whole cadastral parcels by their verified EKATTE scope and original AREA (m²).
No parcel identifiers or geometries are written to the public aggregate.
"""
import argparse, gzip, hashlib, json, re
from collections import Counter, defaultdict
from decimal import Decimal, InvalidOperation
from pathlib import Path

KEYS = ("purp", "use", "prop")

def code_text(value):
    return "" if value is None else str(value)

def valid_area(value):
    try:
        if isinstance(value, bool) or value is None:
            return None
        a = Decimal(str(value).strip())
        return a if a.is_finite() and a > 0 else None
    except (InvalidOperation, ValueError):
        return None

def build(manifest, source):
    if not manifest["ready"] or manifest["errors"]:
        raise ValueError("Source cadastre is incomplete")
    expected = {}
    actual = {key: Counter() for key in KEYS}
    for key in KEYS:
        expected[key] = Counter()
        for row in manifest["classification"][key]:
            expected[key][str(row["code"])] += row["count"]
    area_total, missing_total, parcels, parts = Decimal(0), 0, 0, 0
    data = {}
    used_parts = set()
    for land in manifest["settlements"]:
        ekatte = land["code"]
        if not re.fullmatch(r"\d{5}", ekatte) or ekatte in data:
            raise ValueError("Invalid/duplicate EKATTE: " + ekatte)
        groups = {k: defaultdict(lambda: [0, Decimal(0), 0]) for k in KEYS}
        land_n, land_area, land_missing = 0, Decimal(0), 0
        parcel_ids = set()
        for part in land["parts"]:
            name = part["path"]
            if not re.fullmatch(r"parts/k_"+ekatte+r"_\d{4}\.geojsonl\.gz", name) or name in used_parts:
                raise ValueError("Invalid/duplicate part: " + name)
            used_parts.add(name)
            raw = (source / name).read_bytes()
            if len(raw) != part["bytes"] or hashlib.sha256(raw).hexdigest() != part["sha256"]:
                raise ValueError("Checksum or length mismatch: " + name)
            n = 0
            for line in gzip.decompress(raw).splitlines():
                if not line.strip():
                    continue
                props = json.loads(line)["properties"]
                ident = props.get("cadnum")
                if not ident or str(props.get("ekatte", "")).zfill(5) != ekatte or ident in parcel_ids:
                    raise ValueError("Invalid/duplicate parcel in " + name)
                parcel_ids.add(ident)
                a = valid_area(props.get("AREA"))
                missing = int(a is None)
                a = a if a is not None else Decimal(0)
                for k in KEYS:
                    code = code_text(props.get(k+"code"))
                    if code not in expected[k]:
                        raise ValueError(f"Unknown code in {name}: {k} {code}")
                    cell = groups[k][code]
                    cell[0] += 1
                    cell[1] += a
                    cell[2] += missing
                    actual[k][code] += 1
                n += 1
                land_area += a
                land_missing += missing
            if n != part["count"]:
                raise ValueError("Parcel count mismatch: " + name)
            land_n += n
            parts += 1
        if land_n != land["count"]:
            raise ValueError("Incorrect land count: " + ekatte)
        for k in KEYS:
            cells = list(groups[k].values())
            if sum(c[0] for c in cells) != land_n or sum(c[1] for c in cells) != land_area or sum(c[2] for c in cells) != land_missing:
                raise ValueError("Class totals mismatch: " + ekatte + " " + k)
        data[ekatte] = {"n":land_n, "a":float(land_area), "missing":land_missing,
                        **{k:[[code, n, float(a), missing] for code,(n,a,missing) in sorted(groups[k].items())] for k in KEYS}}
        parcels += land_n
        area_total += land_area
        missing_total += land_missing
        if len(data)%50 == 0:
            print(f"Verified {len(data)}/{len(manifest['settlements'])} cadastral areas; {parcels:,} parcels", flush=True)
    if parcels != manifest["parcel_count"] or parts != manifest["part_count"] or len(data)!=manifest["archive_count"] or any(actual[k] != expected[k] for k in KEYS):
        raise ValueError("Regional parcel/class totals do not match the verified manifest")
    print(f"PASS: {parcels:,} parcels, {len(data)} cadastral areas, {parts} checksummed shards, {missing_total} parcels without positive recorded AREA; all three classification totals match the manifest.", flush=True)
    return {"schema":"via-eolica-cadastre-scope-statistics-v1", "dataset_commit":manifest["dataset_commit"],
            "area_basis":"AREA_m2", "parcel_count":parcels,"part_count":parts,"area_m2":float(area_total),
            "missing_area_count":missing_total,"lands":data}

if __name__ == "__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--manifest",type=Path,required=True)
    p.add_argument("--source",type=Path,required=True)
    p.add_argument("--output",type=Path,required=True)
    args=p.parse_args()
    result=build(json.loads(args.manifest.read_text(encoding="utf-8")),args.source)
    args.output.parent.mkdir(parents=True,exist_ok=True)
    tmp=args.output.with_suffix(".tmp")
    tmp.write_text(json.dumps(result,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n",encoding="utf-8")
    tmp.replace(args.output)
    print(f"Wrote {args.output} ({args.output.stat().st_size:,} bytes)")
