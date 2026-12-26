#!/usr/bin/env python3
"""Build a screen-scale regional overview from the already verified public immutable parcels."""
import concurrent.futures, gzip, hashlib, json, os, sys, time, urllib.request
from pathlib import Path
from collections import Counter

m=json.loads(Path(sys.argv[1]).read_text())
out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
assert m["part_count"]==972 and m["parcel_count"]==1454509
parts=[(r["code"],p) for r in m["settlements"] for p in r["parts"]]
assert len(parts)==972
def load_part(job):
    code,p=job
    for attempt in range(5):
        try:
            url=m["data_base"]+p["path"]+("?sha="+p["sha256"][:12] if attempt else "")
            req=urllib.request.Request(url,headers={"User-Agent":"Via-Eolica-cadastre-overview","Accept-Encoding":"identity"})
            with urllib.request.urlopen(req,timeout=60) as f:raw=f.read()
            assert len(raw)==p["bytes"] and hashlib.sha256(raw).hexdigest()==p["sha256"]
            break
        except Exception:
            if attempt==4:raise
            time.sleep(2**attempt)
    dest=out/(Path(p["path"]).stem+".jsonl")
    count=0
    with dest.open("w",encoding="utf-8") as f:
        for line in gzip.decompress(raw).splitlines():
            if not line.strip():continue
            feat=json.loads(line);q=feat["properties"]
            assert str(q.get("ekatte") or "").zfill(5)==code and q.get("cadnum")
            new={"scope_ekatte":code,"cadnum":str(q["cadnum"])}
            for k in ("purpcode","usecode","propcode"):new[k]=str(q.get(k) or "")
            if isinstance(q.get("AREA"),(int,float)):new["AREA"]=q["AREA"]
            f.write(json.dumps({"type":"Feature","properties":new,"geometry":feat["geometry"]},ensure_ascii=False,separators=(",",":"))+"\n")
            count+=1
    assert count==p["count"],(p["path"],count,p["count"])
    return dest,count
n=0
with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
    for i,future in enumerate(concurrent.futures.as_completed([ex.submit(load_part,x) for x in parts]),1):
        p,c=future.result();n+=c
        if i%100==0 or i==len(parts):print("Verified and staged",i,"/",len(parts),"files;",n,"parcels",flush=True)
assert n==m["parcel_count"]
print("PASS: all original input parcel features; derived visual overview only.")
