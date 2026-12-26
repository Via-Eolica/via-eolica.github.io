#!/usr/bin/env python3
"""Low-scale cadastral visualization, grouped only by identical existing thematic codes.
Original source geometry and IDs remain immutable; this derivative is not a survey/statistical product."""
import concurrent.futures, gzip, hashlib, json, os, sys, multiprocessing
from pathlib import Path
from collections import defaultdict, Counter
import shapely
from shapely.geometry import shape, mapping
from shapely.ops import unary_union

m=json.loads(Path(sys.argv[1]).read_text())
out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
source=Path(sys.argv[3]).resolve()
representatives=out.parent/"far-representatives";representatives.mkdir(exist_ok=True)
assert m["part_count"]==972 and m["parcel_count"]==1454509
parts=[(r["code"],p) for r in m["settlements"] for p in r["parts"]]
assert len(parts)==972

def polygon_parts(g):
    if g.is_empty:return []
    if g.geom_type=="Polygon":return [g]
    if g.geom_type in ("MultiPolygon","GeometryCollection"):return [p for child in g.geoms for p in polygon_parts(child)]
    return []

def read_part(job):
    code,p=job
    raw=(source/p["path"]).read_bytes()
    assert len(raw)==p["bytes"] and hashlib.sha256(raw).hexdigest()==p["sha256"],p["path"]
    groups=defaultdict(list);count=0;fixed=0
    for line in gzip.decompress(raw).splitlines():
        if not line.strip():continue
        f=json.loads(line);q=f["properties"]
        assert str(q.get("ekatte") or "").zfill(5)==code and q.get("cadnum")
        key=tuple(str(q.get(k) or "") for k in ("purpcode","usecode","propcode"))
        g=shape(f["geometry"])
        if not g.is_valid:g=shapely.make_valid(g);fixed+=1
        polys=polygon_parts(g)
        assert polys,(p["path"],q.get("cadnum"),"non-polygonal parcel")
        groups[key].extend(polys);count+=1
    assert count==p["count"],(p["path"],count,p["count"])
    dest=out/(Path(p["path"]).stem+".jsonl")
    with dest.open("w",encoding="utf-8") as f, (representatives/dest.name).open("w",encoding="utf-8") as points:
        for key,geoms in groups.items():
            merged=shapely.union_all(geoms)
            if not merged.is_valid:merged=shapely.make_valid(merged)
            polys=polygon_parts(merged)
            assert polys,(p["path"],key)
            # Merged polygons are separate features with identical properties,
            # so Tippecanoe can coalesce and simplify them by zoom.
            prop={"scope_ekatte":code,"purpcode":key[0],"usecode":key[1],"propcode":key[2],"generalized":1}
            largest=max(geoms,key=lambda geom:geom.area)
            rp=largest.representative_point()
            points.write(json.dumps({"properties":{**prop,"representative":1},"geometry":mapping(rp),"area":largest.area},separators=(",",":"))+"\n")
            for geom in polys:
                f.write(json.dumps({"type":"Feature","properties":prop,"geometry":mapping(geom)},ensure_ascii=False,separators=(",",":"))+"\n")
    return count,len(groups),fixed
n=classes=repairs=0
with concurrent.futures.ProcessPoolExecutor(max_workers=min(4,os.cpu_count() or 2),mp_context=multiprocessing.get_context("fork")) as ex:
    for i,future in enumerate(concurrent.futures.as_completed([ex.submit(read_part,x) for x in parts]),1):
        c,g,r=future.result();n+=c;classes+=g;repairs+=r
        if i%100==0 or i==len(parts):print("Verified and generalized",i,"/",len(parts),"files;",n,"original parcels",flush=True)
assert n==m["parcel_count"]
print("PASS: verified all",n,"original input parcels; identical-code groups:",classes,"original invalid geometries repaired only in derivative:",repairs,flush=True)
