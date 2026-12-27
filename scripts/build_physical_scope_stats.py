#!/usr/bin/env python3
"""Verify MZH 2025 original shards and aggregate whole physical blocks by PHBIDENT EKATTE prefix.
Area is spherical area of complete original polygons in EPSG:4326, matching Turf 6.5.
"""
import argparse, gzip, hashlib, json, math, re, os
from collections import Counter, defaultdict
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
try:
    import orjson
    loads=orjson.loads
except ImportError:
    loads=json.loads
R=6371008.8
RAD=math.pi/180
FACTOR=R*R/2
IDENT=re.compile(r"^(\d{5})-(\d+)$")
def ring_area(ring):
    if len(ring)<4:
        return 0.0
    # Algebraically equivalent to Turf ringArea for closed non-antimeridian rings.
    last=ring[0]
    prev_lon=last[0]*RAD
    prev_sin=math.sin(last[1]*RAD)
    a=0.0
    for p in ring[1:]:
        lon=p[0]*RAD
        s=math.sin(p[1]*RAD)
        a+=(lon-prev_lon)*(s+prev_sin)
        prev_lon,prev_sin=lon,s
    if ring[-1][:2]!=ring[0][:2]:
        lon=last[0]*RAD
        a+=(lon-prev_lon)*(math.sin(last[1]*RAD)+prev_sin)
    return abs(a*FACTOR)
def polygon_area(poly):
    if not poly: return 0.0
    return ring_area(poly[0])-sum(ring_area(r) for r in poly[1:])
def area(g):
    if g["type"]=="Polygon": a=polygon_area(g["coordinates"])
    elif g["type"]=="MultiPolygon": a=sum(polygon_area(p) for p in g["coordinates"])
    else: raise ValueError("Non-polygon physical block")
    if not math.isfinite(a) or a<=0: raise ValueError("Non-positive original polygon area")
    return a
def shard(args):
    source,part=args;name=part["name"]
    if not re.fullmatch(r"g\d{4}_\d{4}\.geojsonl\.gz",name): raise ValueError("Invalid shard name")
    path=Path(source)/name
    h=hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda:f.read(1024*1024),b""):h.update(chunk)
    if path.stat().st_size!=part["bytes"] or h.hexdigest()!=part["sha256"]:raise ValueError("Checksum mismatch "+name)
    rows=defaultdict(lambda:[0,0.0])
    raw=Counter();classes=Counter();ids=[];mismatches=0;bad=0;count=0;invalid=[]
    with gzip.open(path,"rb") as f:
      for line in f:
        if not line.strip():continue
        feature=loads(line);p=feature["properties"]
        ident=str(p.get("PHBIDENT") or "").strip()
        match=IDENT.fullmatch(ident)
        code=match.group(1) if match else ""
        if not match:
          bad+=1
          if len(invalid)<5:invalid.append(ident)
        raw_code=str(p.get("EKATTE") or "").strip()
        raw[raw_code]+=1
        if code!=raw_code:mismatches+=1
        label=str(p.get("USAGEBUL") or "").strip() or "Неуточнено"
        en=str(p.get("USAGEENG") or "").strip()
        a=area(feature["geometry"])
        row=rows[(code,label)];row[0]+=1;row[1]+=a
        classes[(label,en)]+=1
        if ident:ids.append(ident)
        count+=1
    if count!=part["count"]:raise ValueError("Incorrect feature count "+name)
    return dict(rows),raw,classes,ids,mismatches,bad,count,invalid
def build(index,source,commit):
    if index["simplified"] or index["crs"]!="EPSG:4326" or index["total_features"]!=1511442 or index["attribute"]!="USAGEBUL":raise ValueError("Unexpected source index")
    if len({p["name"] for p in index["files"]})!=len(index["files"]):raise ValueError("Duplicate shard")
    rows=defaultdict(lambda:[0,0.0]);raw=Counter();classes=Counter();seen=set()
    mismatch=bad=count=duplicates=0;invalid=[];dupes=[]
    with ProcessPoolExecutor(max_workers=min(4,os.cpu_count() or 2)) as ex:
      for i,result in enumerate(ex.map(shard,[(str(source),p) for p in index["files"]]),1):
        a,b,c,ids,m,n,k,inv=result
        for key,(num,ar) in a.items():
            row=rows[key];row[0]+=num;row[1]+=ar
        raw.update(b);classes.update(c);mismatch+=m;bad+=n;count+=k;invalid.extend(inv[:max(0,10-len(invalid))])
        for ident in ids:
            if ident in seen:
                duplicates+=1
                if len(dupes)<10:dupes.append(ident)
            seen.add(ident)
        if i%20==0 or i==len(index["files"]):print(f"Verified {i}/{len(index['files'])} shards; {count:,} original features",flush=True)
    if count!=index["total_features"] or sum(x[0] for x in rows.values())!=count or sum(classes.values())!=count:raise ValueError("Original feature count mismatch")
    print("EKATTE raw value counts (top ten):", raw.most_common(10),flush=True)
    print("PHBIDENT prefix mismatches:",mismatch,"invalid identifiers:",bad,"duplicate identifiers:",duplicates,"samples:",invalid,dupes,flush=True)
    # Never silently count duplicate identifiers as different blocks.
    if duplicates:raise ValueError("Source contains duplicate PHBIDENT identifiers; audit before reporting block counts")
    lands={}
    for (code,label),(num,ar) in sorted(rows.items()):
        r=lands.setdefault(code,{"n":0,"a":0.0,"classes":[]})
        r["n"]+=num;r["a"]+=ar;r["classes"].append([label,num,ar])
    print(f"PASS: {count:,} original features, {len(lands)} distinct identifier prefixes, {mismatch:,} raw EKATTE disagreements, {bad} invalid identifiers; all shard checksums verified.",flush=True)
    return {"schema":"via-eolica-physical-scope-statistics-v1","source_commit":commit,"source_original_flatgeobuf_sha256":index["source_original_flatgeobuf_sha256"],"source_features":count,
      "part_count":len(index["files"]),"area_method":"turf-spherical-6371008.8","assignment":"PHBIDENT-prefix","raw_ekatte_counts":dict(raw),
      "raw_ekatte_mismatch_count":mismatch,"invalid_identifier_count":bad,"duplicates":duplicates,"area_m2":sum(r["a"] for r in lands.values()),
      "classes":[[label,en,n] for (label,en),n in sorted(classes.items())],"lands":lands}
if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--source",type=Path,required=True);p.add_argument("--commit",required=True);p.add_argument("--output",type=Path,required=True)
    args=p.parse_args()
    data=build(json.loads((args.source/"manifest.json").read_text()),args.source,args.commit)
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n",encoding="utf-8")
    print("Wrote",args.output,args.output.stat().st_size,"bytes")
