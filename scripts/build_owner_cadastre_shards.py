#!/usr/bin/env python3
"""Build standalone, integrity-checked spatial cadastral GeoJSONL gzip shards.

Input is the user's ORIGINAL KAIS 5-digit EKATTE ZIP archives already copied
into an isolated GitHub staging branch. Does not read Google Drive. All geometry
is transformed from source Shapefile CRS to EPSG:4326; no simplification.
The raw ZIPs are never needed by the Via Eolica browser.
"""
from __future__ import annotations
import argparse
import csv
import gzip
import hashlib
import json
import math
import re
import subprocess
import tempfile
import zipfile
from pathlib import Path

FIELDS=("cadnum","oldident","ekatte","AREA","PERIM","purptype",
        "usetype","proptype","purpcode","usecode","propcode","parcel",
        "cattype","place","quarter","cadimm","validate")
MAX_FEATURES=2500
MAX_BYTES=80*1024*1024

def bbox(geom):
    stack=[geom.get("coordinates")]
    result=[math.inf,math.inf,-math.inf,-math.inf]
    while stack:
        item=stack.pop()
        if not isinstance(item,(tuple,list)) or not item:continue
        if isinstance(item[0],(int,float)):
            if len(item)<2:continue
            x,y=float(item[0]),float(item[1])
            result=[min(result[0],x),min(result[1],y),max(result[2],x),max(result[3],y)]
        else:stack.extend(item)
    if not all(map(math.isfinite,result)) or result[0]<19 or result[1]<40 or result[2]>30 or result[3]>45:
        raise ValueError(f"Invalid source parcel geographic coordinates: {result}")
    return result

def merged(a,b):
    if a is None:return list(b)
    return [min(a[0],b[0]),min(a[1],b[1]),max(a[2],b[2]),max(a[3],b[3])]

def extract_shapes(source,target):
    with zipfile.ZipFile(source) as z:
        if z.testzip() is not None:raise ValueError("Broken ZIP "+source.name)
        for info in z.infolist():
            result=(target/info.filename).resolve()
            if target.resolve() not in result.parents:raise ValueError("Unsafe ZIP path")
        z.extractall(target)
    found=[x for x in target.rglob("*.shp") if x.stem.casefold()=="имоти (polygon)"]
    if len(found)!=1:raise ValueError(f"Expected one 'Имоти (Polygon)' shapefile; got {found}")
    return found[0]

def process_zip(source,out,index):
    ekatte=source.stem
    with tempfile.TemporaryDirectory(prefix="owner-kais-") as tmp:
        tmp=Path(tmp)
        shp=extract_shapes(source,tmp)
        geo=tmp/"parcels.geojsonl"
        cmd=["ogr2ogr","-f","GeoJSONSeq",str(geo),str(shp),
             "-t_srs","EPSG:4326","-lco","RS=NO",
             "-lco","COORDINATE_PRECISION=15"]
        subprocess.run(cmd,check=True)
        writer=None;path=None;count=0;total=0;part=0;extent=None;invalid_text=0
        def close_part():
            nonlocal writer,count,extent,invalid_text
            if writer is None:return
            writer.close()
            size=path.stat().st_size
            if size>MAX_BYTES:raise ValueError("Shard too large: "+str(path))
            with path.open("rb") as f:sha=hashlib.file_digest(f,"sha256").hexdigest()
            index.append({"name":path.name,"ekatte":ekatte,"bbox":extent,
                          "count":count,"bytes":size,"sha256":sha,
                          "source_invalid_utf8_attributes":invalid_text})
            writer=None;count=0;extent=None;invalid_text=0
        # Some source DBF values end in a truncated UTF-8 byte sequence.
        # Preserve their exact bytes explicitly; never guess missing letters.
        with geo.open(encoding="utf-8",errors="surrogateescape") as fin:
            for lineno,line in enumerate(fin,1):
                line=line.strip()
                if not line:continue
                obj=json.loads(line)
                geom=obj.get("geometry")
                if not geom or geom.get("type") not in ("Polygon","MultiPolygon"):
                    raise ValueError(f"{source.name} feature line {lineno}: missing polygon geometry")
                props=obj.get("properties") or {}
                ident=props.get("cadnum")
                if ident is None or not str(ident).strip():
                    raise ValueError(f"{source.name} feature line {lineno}: missing cadnum")
                str(ident).encode("utf-8",errors="strict")
                current=bbox(geom)
                if writer is None:
                    part+=1
                    path=out/f"k_{ekatte}_{part:04d}.geojsonl.gz"
                    writer=gzip.open(path,"wt",encoding="utf-8",compresslevel=5)
                kept={k:props[k] for k in FIELDS if k in props}
                invalid={}
                for key,value in kept.items():
                    if isinstance(value,str) and any(0xDC80<=ord(c)<=0xDCFF for c in value):
                        invalid[key]=value.encode("utf-8","surrogateescape").hex()
                        kept[key]=None
                        invalid_text+=1
                if invalid:kept["source_invalid_utf8_hex"]=invalid
                clean={"type":"Feature","properties":kept,"geometry":geom}
                writer.write(json.dumps(clean,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n")
                count+=1;total+=1;extent=merged(extent,current)
                if count>=MAX_FEATURES:close_part()
        close_part()
        # A genuinely empty source is still an inspected original archive.
        # Refuse a conversion that loses active DBF records.
        dbf=shp.with_suffix(".dbf").read_bytes()
        expected=int.from_bytes(dbf[4:8],"little")
        header=int.from_bytes(dbf[8:10],"little")
        width=int.from_bytes(dbf[10:12],"little")
        active=sum(dbf[header+i*width:header+i*width+1]!=b"*" for i in range(expected))
        if total!=active:raise ValueError(f"{source.name}: transformed {total} of {active} source records")
        return total

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("--archives",type=Path,required=True)
    parser.add_argument("--report",type=Path,required=True)
    parser.add_argument("--out",type=Path,required=True)
    parser.add_argument("--pilot",action="store_true",help="Allow partial set, never ready for national use")
    args=parser.parse_args()
    args.out.mkdir(parents=True,exist_ok=True)
    with args.report.open(encoding="utf-8-sig",newline="") as f:
        rows=list(csv.DictReader(f))
    expected={r["ekatte"] for r in rows}
    if len(rows)!=5103 or len(expected)!=5103:
        raise ValueError("Unexpected national archive inventory (requires 5103 unique EKATTEs)")
    available={p.stem:p for p in args.archives.glob("*.zip") if re.fullmatch(r"\d{5}",p.stem)}
    extra=set(available)-expected
    if extra:raise ValueError("Unexpected archives: "+repr(sorted(extra)[:10]))
    missing=expected-set(available)
    if missing and not args.pilot:
        raise SystemExit(f"NOT PUBLISHED: {len(missing)} of {len(expected)} original ZIP archives missing")
    if not available:raise SystemExit("No original cadastral ZIPs available")
    entries=[];n=0
    for i,(code,archive) in enumerate(sorted(available.items()),1):
        n+=process_zip(archive,args.out,entries)
        if i%50==0 or i==len(available):
            print("Processed",i,"/",len(available),"ZIP archives,",n,"parcels,",len(entries),"shards",flush=True)
    for e in entries:
        with (args.out/e["name"]).open("rb") as f:
            if hashlib.file_digest(f,"sha256").hexdigest()!=e["sha256"]:raise ValueError("SHA mismatch")
    ready=not missing and len(available)==5103
    manifest={"schema":"via-eolica-owner-cadastre-v1",
              "ready":ready,"source":"Owner-supplied original KAIS Shapefile ZIP archives",
              "source_type":"original-shapefile","crs":"EPSG:4326",
              "geometry":"full polygon coordinates, no simplification",
              "archive_count":len(available),"expected_archives":len(expected),
              "parcel_features":n,"shard_count":len(entries),
              "files":entries}
    (args.out/"manifest.json").write_text(json.dumps(manifest,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8")
    print("VALIDATED",json.dumps({k:v for k,v in manifest.items() if k!="files"}),flush=True)

if __name__=="__main__":main()
