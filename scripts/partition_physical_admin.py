#!/usr/bin/env python3
"""Lossless physical-block administrative repack from checksum-pinned original shards."""
import argparse
from collections import OrderedDict, Counter, defaultdict
import gzip
import hashlib
import json
import re
import shutil
import tempfile
from pathlib import Path
from partition_physical_blocks import feature_bbox
try:
    from orjson import loads
except ImportError:
    from json import loads

ORIGINAL_SHA = "b1c4fffea7a91f5fa89f7e85e4841714817dc7508ea9bb444cb62ff315d60920"
SOURCE_COMMIT = "18e1a37f3cfcbe4f2b7c3d41b03ee262dcfc30c9"
REGISTRY_SHA = "0bf017c6b3bd5683215f9734cc5bb70c15c3b96b2fd9b6dda5d5096e92bae397"
NATIONAL_COUNT = 1511442
MAX_RAW = 48 * 1024 * 1024
MAX_BLOB = 90 * 1024 * 1024
IDENT = re.compile(r"(\d{5})-\d+")
GRID_NAME = re.compile(r"g\d{4}_\d{4}\.geojsonl\.gz")

def require(condition, message):
    if not condition:
        raise ValueError(message)

def sha_file(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()

def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False)+"\n",
                    encoding="utf-8")

def merge_box(a, b):
    return [min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])]

def partition(source, registry, stats, out, *, expected_count=NATIONAL_COUNT,
              source_sha=ORIGINAL_SHA, source_commit=SOURCE_COMMIT, registry_sha=REGISTRY_SHA,
              max_raw=MAX_RAW):
    source, out = Path(source), Path(out)
    index = json.loads((source/"manifest.json").read_text())
    require(index["schema"]=="via-eolica-original-geometry-partitioned-v1" and
            index["source_original_flatgeobuf_sha256"]==source_sha and
            index["total_features"]==expected_count and index["simplified"] is False and
            index["attribute"]=="USAGEBUL" and index["crs"]=="EPSG:4326",
            "Wrong or simplified original geometry source")
    require(stats["source_commit"]==source_commit and stats["source_original_flatgeobuf_sha256"]==source_sha
            and stats["source_features"]==expected_count and stats["assignment"]=="PHBIDENT-prefix"
            and stats["duplicates"]==0 and stats["invalid_identifier_count"]==0,
            "Unverified administrative statistic source")
    require(registry["year"]==2025 and registry["archive_sha256"]==registry_sha,
            "Wrong NSI registry version")
    require(len({x["name"] for x in index["files"]})==len(index["files"]), "Repeated original shard")
    require(not out.exists() or not any(out.iterdir()), "Output must be empty")
    out.mkdir(parents=True, exist_ok=True)
    all_seen=set()
    counts=Counter()
    raw_ekatte=Counter()
    mismatches=0
    categories=defaultdict(Counter)
    parts=defaultdict(list)
    writers=OrderedDict()
    with tempfile.TemporaryDirectory(prefix="physical-admin-spool-",dir=out.parent) as tmp:
        spool=Path(tmp)
        def writer_for(rec):
            name=rec["name"]
            if name in writers:
                writers.move_to_end(name)
            else:
                if len(writers)>=64:
                    writers.popitem(last=False)[1].close()
                p=spool/name
                p.parent.mkdir(parents=True,exist_ok=True)
                writers[name]=gzip.open(p,"ab",compresslevel=1)
            return writers[name]
        try:
            for no, item in enumerate(index["files"],1):
                name=item["name"]
                require(GRID_NAME.fullmatch(name), "Unsafe original shard name")
                path=source/name
                require(path.stat().st_size==item["bytes"] and sha_file(path)==item["sha256"],
                        "Original shard checksum mismatch: "+name)
                read_count=0
                actual_box=None
                with gzip.open(path,"rb") as stream:
                    for line in stream:
                        require(line.endswith(b"\n") and line.strip(), "Invalid original GeoJSONSeq line")
                        feature=loads(line)
                        require(feature.get("type")=="Feature" and feature.get("geometry",{}).get("type")
                                in ("Polygon","MultiPolygon"),"Unexpected geometry type")
                        props=feature["properties"]
                        ident=str(props.get("PHBIDENT") or "").strip()
                        match=IDENT.fullmatch(ident)
                        require(match is not None, "Invalid source PHBIDENT "+ident)
                        code=match.group(1)
                        require(ident not in all_seen,"Duplicate PHBIDENT "+ident)
                        all_seen.add(ident)
                        require(code in registry["lands"] and code in stats["lands"],
                                "Unrecognised EKATTE "+code)
                        land=registry["lands"][code]
                        province, municipality=land["province"],land["municipality"]
                        require(re.fullmatch(r"[A-Z]{3}",province) and re.fullmatch(r"[A-Z]{3}\d{2}",municipality)
                                and province in registry["provinces"]
                                and registry["municipalities"][municipality]["province"]==province,
                                "Inconsistent NSI hierarchy "+code)
                        raw_code=str(props.get("EKATTE") or "").strip()
                        raw_ekatte[raw_code]+=1
                        mismatches+=raw_code!=code
                        label=str(props.get("USAGEBUL") or "").strip() or "Неуточнено"
                        categories[code][label]+=1
                        box=feature_bbox(feature["geometry"])
                        actual_box=box if actual_box is None else merge_box(actual_box,box)
                        require(len(line)<MAX_BLOB,"Single source feature exceeds safe Git blob size")
                        pp=parts[code]
                        if not pp or pp[-1]["raw_bytes"]+len(line)>max_raw:
                            rec={"name":f"parts/{province}/{municipality}/{code}/p{len(pp)+1:04d}.geojsonl.gz",
                                 "province":province,"municipality":municipality,"ekatte":code,
                                 "count":0,"raw_bytes":0,"bbox":box,"hash":hashlib.sha256()}
                            pp.append(rec)
                        rec=pp[-1]
                        writer_for(rec).write(line)
                        rec["hash"].update(line)
                        rec["count"]+=1
                        rec["raw_bytes"]+=len(line)
                        rec["bbox"]=merge_box(rec["bbox"],box)
                        counts[code]+=1
                        read_count+=1
                require(read_count==item["count"], "Original record count mismatch: "+name)
                require(actual_box==item["bbox"], "Original bbox mismatch: "+name)
                if no%20==0 or no==len(index["files"]):
                    print(f"PARTITION {no}/{len(index['files'])} original shards; {len(all_seen):,} blocks; {len(parts):,} EKATTE",flush=True)
        finally:
            for writer in writers.values():
                writer.close()
        require(len(all_seen)==expected_count and sum(counts.values())==expected_count,"National count mismatch")
        require(dict(counts)=={k:v["n"] for k,v in stats["lands"].items()},
                "Land counts differ from the previously audited statistics")
        require(dict(raw_ekatte)==stats["raw_ekatte_counts"] and mismatches==stats["raw_ekatte_mismatch_count"],
                "Raw EKATTE audit differs from verified source")
        for code, classes in categories.items():
            require(dict(classes)=={x[0]:x[1] for x in stats["lands"][code]["classes"]},
                    "Class counts changed in "+code)
        files=[]
        lands={}
        provinces={}
        municipalities={}
        for i,(code, records) in enumerate(sorted(parts.items()),1):
            land=registry["lands"][code]
            p,m=land["province"],land["municipality"]
            land_box=None
            file_names=[]
            for rec in records:
                name=rec["name"]
                final=out/name
                final.parent.mkdir(parents=True,exist_ok=True)
                # Recompress into ONE gzip member. No serialization or coordinate rounding.
                with gzip.open(spool/name,"rb") as inp, final.open("wb") as target:
                    with gzip.GzipFile(filename="",fileobj=target,mode="wb",mtime=0,compresslevel=6) as gz:
                        shutil.copyfileobj(inp,gz,length=1024*1024)
                size=final.stat().st_size
                require(0<size<MAX_BLOB,"Output exceeds Git blob guard "+name)
                digest=hashlib.sha256()
                n=raw=0
                with gzip.open(final,"rb") as inp:
                    for line in inp:
                        digest.update(line)
                        n+=1
                        raw+=len(line)
                expected=rec.pop("hash").hexdigest()
                require(digest.hexdigest()==expected and rec["count"]==n and raw==rec["raw_bytes"],
                        "Lossless byte-for-byte feature verification failed "+name)
                rec.update(bytes=size,sha256=sha_file(final),source_lines_sha256=expected)
                files.append(rec)
                file_names.append(name)
                land_box=rec["bbox"] if land_box is None else merge_box(land_box,rec["bbox"])
            entry={"name":land["name"],"province":p,"municipality":m,"count":counts[code],
                   "area_m2":stats["lands"][code]["a"],"bbox":land_box,"files":file_names}
            lands[code]=entry
            for key, group, name in [(p,provinces,registry["provinces"][p]["name"]),
                                    (m,municipalities,registry["municipalities"][m]["name"])]:
                item=group.setdefault(key,{"name":name,"province":p,"count":0,"land_count":0,"area_m2":0})
                item["count"]+=entry["count"]
                item["land_count"]+=1
                item["area_m2"]+=entry["area_m2"]
            if i%500==0 or i==len(parts):
                print(f"VERIFY {i}/{len(parts)} lands, {len(files)} output shards, exact line hashes",flush=True)
    require(sum(x["count"] for x in files)==expected_count and sum(x["count"] for x in provinces.values())==expected_count
            and sum(x["count"] for x in municipalities.values())==expected_count, "Output sum mismatch")
    manifest={"schema":"via-eolica-original-geometry-admin-v1","source":index["source"],
              "source_original_flatgeobuf_sha256":source_sha,"source_grid_commit":source_commit,
              "registry_archive_sha256":registry_sha,"attribute":"USAGEBUL","crs":"EPSG:4326",
              "simplified":False,"method":"full-original-geometry-geojsonl-gzip",
              "assignment":"PHBIDENT-prefix joined to NSI EKATTE 2025",
              "spatial_boundary_validation":False,
              "source_ekatte_preserved":True,"raw_ekatte_counts":dict(raw_ekatte),
              "raw_ekatte_mismatch_count":mismatches,"total_features":expected_count,
              "bbox_semantics":"exact union of original whole-feature bounding boxes",
              "source_shards":len(index["files"]),"land_count":len(lands),"province_count":len(provinces),
              "municipality_count":len(municipalities),"total_compressed_bytes":sum(x["bytes"] for x in files),
              "files":files}
    write_json(out/"catalog.json",{"schema":"via-eolica-physical-admin-catalog-v1","total_features":expected_count,
                                    "provinces":provinces,"municipalities":municipalities,"lands":lands})
    write_json(out/"manifest.json",manifest)
    print("PASS:",expected_count,"full unchanged features,",len(lands),"lands,",len(municipalities),
          "municipalities,",len(provinces),"provinces,",len(files),"files,",manifest["total_compressed_bytes"],"bytes",flush=True)
    return manifest

if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--source",type=Path,required=True)
    p.add_argument("--registry",type=Path,required=True)
    p.add_argument("--stats",type=Path,required=True)
    p.add_argument("--out",type=Path,required=True)
    args=p.parse_args()
    require(len(json.loads(args.registry.read_text())["provinces"])==28,"Registry province count")
    require(len(json.loads(args.registry.read_text())["municipalities"])==265,"Registry municipality count")
    manifest=partition(args.source,json.loads(args.registry.read_text()),json.loads(args.stats.read_text()),args.out)
    require(manifest["province_count"]==28 and manifest["municipality_count"]==265 and
            manifest["land_count"]==4618 and manifest["source_shards"]==367,"National coverage mismatch")
