#!/usr/bin/env python3
"""Verify every immutable public regional shard against the independently prepared source inventory."""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
import gzip, hashlib, json, math, sys, time, urllib.request

m=json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
assert m["dataset_commit"] and m["data_base"]=="https://raw.githubusercontent.com/Via-Eolica/via-eolica.github.io/"+m["dataset_commit"]+"/"
assert m["part_count"]==972 and m["parcel_count"]==1454509 and len(m["settlements"])==712
jobs=[(row["code"],p) for row in m["settlements"] for p in row["parts"]]
assert len(jobs)==972
def geom_bbox(g):
    assert g["type"] in ("Polygon","MultiPolygon")
    b=[math.inf,math.inf,-math.inf,-math.inf]
    stack=[g["coordinates"]]
    while stack:
        item=stack.pop()
        assert isinstance(item,list) and item
        if isinstance(item[0],(int,float)):
            x,y=item[:2]
            assert math.isfinite(x) and math.isfinite(y)
            b=[min(b[0],x),min(b[1],y),max(b[2],x),max(b[3],y)]
        else:
            stack.extend(item)
    assert 19<b[0]<=b[2]<30 and 40<b[1]<=b[3]<45,b
    return b
def read(job):
    code,p=job
    last=None
    for attempt in range(4):
        try:
            request=urllib.request.Request(m["data_base"]+p["path"],headers={"Origin":"https://via-eolica.github.io","Accept-Encoding":"identity","User-Agent":"Via-Eolica-cadastre-verification"})
            with urllib.request.urlopen(request,timeout=60) as f:
                assert f.headers.get("Access-Control-Allow-Origin") in ("*","https://via-eolica.github.io"),"Missing public CORS support"
                raw=f.read()
            break
        except Exception as e:
            last=e
            if attempt==3:raise RuntimeError(p["path"]) from last
            time.sleep(2**attempt)
    assert len(raw)==p["bytes"] and hashlib.sha256(raw).hexdigest()==p["sha256"],p["path"]
    cnt={k:Counter() for k in ("purp","use","prop")}
    cross=Counter()
    n=0
    ext=[math.inf,math.inf,-math.inf,-math.inf]
    for line in gzip.decompress(raw).splitlines():
        if not line.strip():continue
        f=json.loads(line);properties=f["properties"]
        assert str(properties.get("ekatte") or "").zfill(5)==code and properties.get("cadnum"),p["path"]
        b=geom_bbox(f["geometry"])
        ext=[min(ext[0],b[0]),min(ext[1],b[1]),max(ext[2],b[2]),max(ext[3],b[3])]
        for k in cnt:cnt[k][(str(properties.get(k+"code") or ""),str(properties.get(k+"type") or ""))]+=1
        cross[(str(properties.get("usecode") or ""),str(properties.get("purpcode") or ""))]+=1
        n+=1
    assert n==p["count"],(p["path"],n,p["count"])
    assert all(abs(a-b)<1e-8 for a,b in zip(ext,p["bbox"])),(p["path"],ext,p["bbox"])
    return code,n,cnt,cross
totals=Counter()
counts={k:Counter() for k in ("purp","use","prop")}
cross=Counter()
with ThreadPoolExecutor(max_workers=10) as ex:
    for i,future in enumerate(as_completed([ex.submit(read,j) for j in jobs]),1):
        code,n,cnt,c=future.result()
        totals[code]+=n;cross.update(c)
        for k in counts:counts[k].update(cnt[k])
        if i%50==0 or i==len(jobs):print(f"Verified {i}/{len(jobs)} shards; {sum(totals.values())} parcels",flush=True)
assert totals==Counter({r["code"]:r["count"] for r in m["settlements"]})
for k,c in counts.items():
    expected=Counter({(r["code"],r["label"]):r["count"] for r in m["classification"][k]})
    assert c==expected,(k,"extra",list((c-expected).items())[:12],"missing",list((expected-c).items())[:12])
expected_cross=Counter()
for r in m["classification"]["use"]:
    for territory,n in r["territory_counts"].items():expected_cross[(r["code"],territory)]=n
assert cross==expected_cross,("NTP territory cross-tab",list((cross-expected_cross).items())[:10],list((expected_cross-cross).items())[:10])
print("PASS: 972 public gzip shards, 712 settlements, 1,454,509 parcels; SHA-256, bounds, counts, all three classifications and NTP crosstab match.")
