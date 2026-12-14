#!/usr/bin/env python3
"""Stream public Yurukov cadastral parcel GeoJSON out of the 2.28 GB ZIP via HTTP Range.

No full ZIP or extracted 21.8 GB dataset is stored locally. Only the original
GeoJSON "Имоти" features are read. Coordinates are ALREADY rounded by the
upstream archive; this pipeline does not simplify or further round them.
Data products are small gzip GeoJSONSeq parts, a bbox index and metadata.
This is ONLY an approximate historical visual/search layer, not a basis for
legally precise area calculations or current cadastral boundaries.
"""
from __future__ import annotations

import argparse
import collections
import gzip
import hashlib
import json
import math
import re
import sys
import time
import zipfile
from pathlib import Path

import ijson

from inspect_yurukov_cadastre_zip import RangeFile, URL, SIZE

PROPS = (
    "cadnum", "oldident", "ekatte", "AREA", "PERIM", "purptype",
    "usetype", "proptype", "purpcode", "usecode", "propcode",
    "parcel", "cattype", "place", "quarter", "cadimm", "validate",
)
EXPECTED_ZIP_ENTRIES=11602
EXPECTED_PARCEL_FILES=5123
MAX_PART_FEATURES=2500
MAX_PART_BYTES=80*1024*1024


def bbox_of(geometry):
    coordinates=geometry.get("coordinates")
    if not coordinates:raise ValueError("Missing or empty polygon")
    stack=[coordinates]
    xmin=ymin=math.inf
    xmax=ymax=-math.inf
    while stack:
        item=stack.pop()
        if not item:continue
        if isinstance(item[0],(int,float)):
            x,y=float(item[0]),float(item[1])
            xmin=min(xmin,x);ymin=min(ymin,y);xmax=max(xmax,x);ymax=max(ymax,y)
        else:stack.extend(item)
    result=[xmin,ymin,xmax,ymax]
    if not all(map(math.isfinite,result)) or xmin<19 or xmax>30 or ymin<40 or ymax>45:
        raise ValueError(f"Geometry outside Bulgarian geographic coordinates: {result}")
    return result


def update_bbox(a,b):
    if a is None:return list(b)
    a[0]=min(a[0],b[0]);a[1]=min(a[1],b[1])
    a[2]=max(a[2],b[2]);a[3]=max(a[3],b[3])
    return a


def process_member(archive,info,out_dir,manifest,limits):
    # City of Sofia adds a district name after the EKATTE code.
    match=re.search(r"-(\d{5})-",info.filename)
    if not match:
        raise ValueError(f"Unrecognized parcel source file: {info.filename}")
    ekatte=match.group(1)
    province=info.filename.split("-",1)[0].strip()
    if not province:raise ValueError("Missing province")
    digest=hashlib.sha256(info.filename.encode("utf-8")).hexdigest()[:12]
    state={"writer":None,"file":None,"count":0,"bbox":None,
           "part":0,"features":0,"source":info.filename,"ekatte":ekatte}
    def finish():
        if not state["writer"]:return
        state["writer"].close()
        file=state["file"]
        size=file.stat().st_size
        if size>MAX_PART_BYTES:raise ValueError(f"Shard exceeds Git blob size guard: {file}")
        with file.open("rb") as stream:
            sha=hashlib.file_digest(stream,"sha256").hexdigest()
        manifest.append({
          "name":file.name,"ekatte":ekatte,"province":province,
          "source":info.filename,"bbox":state["bbox"],"count":state["count"],
          "bytes":size,"sha256":sha,
        })
        state["writer"]=None
        state["count"]=0
        state["bbox"]=None
    with archive.open(info) as inp:
        for obj in ijson.items(inp, "features.item", use_float=True):
            if obj.get("type")!="Feature":raise ValueError("Unexpected feature type")
            geom=obj.get("geometry")
            if not geom or geom.get("type") not in ("Polygon","MultiPolygon"):
                raise ValueError("Parcel geometry is missing or not a polygon")
            props=obj.get("properties") or {}
            cadnum=props.get("cadnum")
            if cadnum is None or not str(cadnum).strip():
                raise ValueError("Missing cadastral identifier in "+info.filename)
            box=bbox_of(geom)
            if state["writer"] is None:
                state["part"]+=1
                name=f"p_{ekatte}_{digest}_{state['part']:04d}.geojsonl.gz"
                state["file"]=out_dir/name
                state["writer"]=gzip.open(state["file"],"wb",compresslevel=5)
            data={"type":"Feature","geometry":geom,
                  "properties":{k:props[k] for k in PROPS if k in props}}
            state["writer"].write(
              (json.dumps(data,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n").encode("utf-8"))
            state["count"]+=1
            state["features"]+=1
            state["bbox"]=update_bbox(state["bbox"],box)
            if state["count"]>=MAX_PART_FEATURES:finish()
    finish()
    limits[province]+=state["features"]
    return state["features"]


def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--out",type=Path,required=True)
    parser.add_argument("--max-members",type=int,default=0,
       help="Only for a test build, leave zero to publish all parcel files.")
    args=parser.parse_args()
    args.out.mkdir(parents=True,exist_ok=True)
    archive_io=RangeFile()
    entries=[]
    totals=collections.Counter()
    by_province=collections.Counter()
    with zipfile.ZipFile(archive_io) as archive:
        all_entries=archive.infolist()
        if len(all_entries)!=EXPECTED_ZIP_ENTRIES:
            raise SystemExit("Unexpected ZIP catalogue count: "+str(len(all_entries)))
        parcel_entries=[x for x in all_entries if x.filename.endswith("-Имоти.geojson")]
        if len(parcel_entries)!=EXPECTED_PARCEL_FILES:
            raise SystemExit(f"Unexpected parcel locality count: {len(parcel_entries)}")
        print("Verified original index:",len(all_entries),"files;",
              len(parcel_entries),"parcel GeoJSON sources",flush=True)
        for i,info in enumerate(parcel_entries,1):
            count=process_member(archive,info,args.out,entries,by_province)
            totals["features"]+=count
            totals["localities"]+=1
            if i%50==0 or i==len(parcel_entries):
                print("Processed",i,"/",len(parcel_entries),
                      "localities,",totals["features"],"parcels,",
                      len(entries),"shards; source downloaded",
                      archive_io.bytes_downloaded,"bytes",flush=True)
            if args.max_members and i>=args.max_members:break
    if not args.max_members and totals["localities"]!=EXPECTED_PARCEL_FILES:
        raise SystemExit("Incomplete parcel extraction")
    if not totals["features"]:raise SystemExit("No parcel geometries found")
    manifest={
      "schema":"via-eolica-yurukov-cadastre-v1",
      "ready":not bool(args.max_members),
      "source":"Боян Юруков, KAIS open-data GeoJSON archive",
      "source_url":"https://drive.google.com/drive/folders/1YO0Az2DHPibhjQuS6STl95hhpDmL3MOq",
      "source_geojson_file_id":"1vOJ1zbplXvwhe_46uOAB6ddgvbftaqJe",
      "source_geojson_archive_bytes":SIZE,
      "precision":"rounded-upstream-geographic-coordinates; visual-search-only",
      "authoritative":False,
      "updated_2026":False,
      "licence":"See original data publisher and АГКК open-data reuse conditions",
      "feature_type":"cadastral_parcels",
      "crs":"EPSG:4326",
      "parcel_locality_files":totals["localities"],
      "parcel_features":totals["features"],
      "shard_count":len(entries),
      "provinces":dict(sorted(by_province.items())),
      "files":entries,
    }
    (args.out/"manifest.json").write_text(
      json.dumps(manifest,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    print("VALIDATED",json.dumps({
      "localities":totals["localities"],"features":totals["features"],
      "shards":len(entries),"provinces":len(by_province),
      "compressed_bytes":sum(x["bytes"] for x in entries),
      "zip_partial_download_bytes":archive_io.bytes_downloaded
    }),flush=True)


if __name__=="__main__":main()
