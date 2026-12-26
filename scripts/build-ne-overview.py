#!/usr/bin/env python3
"""Build a screen-scale regional overview from the already verified public immutable parcels."""
import concurrent.futures, gzip, hashlib, json, os, sys, time, urllib.request, math
from pathlib import Path
from collections import Counter

m=json.loads(Path(sys.argv[1]).read_text())
out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
assert m["part_count"]==972 and m["parcel_count"]==1454509
parts=[(r["code"],p) for r in m["settlements"] for p in r["parts"]]
assert len(parts)==972
def label_metrics(g,ident):
    # Work in locally metric coordinates, with the largest exterior polygon.
    # Area-weighted covariance avoids bias from uneven vertex density.
    rings=[g["coordinates"][0]] if g["type"]=="Polygon" else [p[0] for p in g["coordinates"] if p]
    best=None
    for ring in rings:
        if len(ring)<4:continue
        lon,lat=ring[0][:2]; cosine=math.cos(lat*math.pi/180)
        pts=[((q[0]-lon)*111319.49079327358*cosine,(q[1]-lat)*111319.49079327358) for q in ring]
        a=cx=cy=xx=yy=xy=0.0
        for (x,y),(u,v) in zip(pts,pts[1:]+pts[:1]):
            cross=x*v-u*y;a+=cross;cx+=(x+u)*cross;cy+=(y+v)*cross
            xx+=(x*x+x*u+u*u)*cross;yy+=(y*y+y*v+v*v)*cross
            xy+=(2*x*y+x*v+u*y+2*u*v)*cross
        if abs(a)<1e-8:continue
        if best is not None and abs(a)<=best[0]:continue
        mx=cx/(3*a);my=cy/(3*a)
        vx=max(0,xx/(6*a)-mx*mx);vy=max(0,yy/(6*a)-my*my);cov=xy/(12*a)-mx*my
        delta=math.hypot(vx-vy,2*cov);major=max(0,(vx+vy+delta)/2);minor=max(0,(vx+vy-delta)/2)
        theta=0 if major<=1.15*1.15*max(minor,1e-8) else math.atan2(2*cov,vx-vy)/2
        co,si=math.cos(theta),math.sin(theta)
        along=[x*co+y*si for x,y in pts];across=[-x*si+y*co for x,y in pts]
        length=max(along)-min(along);width=max(across)-min(across)
        angle=((-theta*180/math.pi+90)%180)-90
        metres_px=40075016.68557849*cosine/512
        req=max((8+len(ident)*6.0)/max(length,0.01),5/max(width,0.01))
        zoom=max(9,min(24,math.ceil(4*math.log2(max(1,metres_px*req)))/4))
        best=(abs(a),int(math.floor(angle+0.5)),zoom,length,width)
    return (best[1],best[2],best[3],best[4]) if best else (0,24,0,0)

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
    count=0; candidates=[]
    with dest.open("w",encoding="utf-8") as f:
        for line in gzip.decompress(raw).splitlines():
            if not line.strip():continue
            feat=json.loads(line);q=feat["properties"]
            assert str(q.get("ekatte") or "").zfill(5)==code and q.get("cadnum")
            new={"scope_ekatte":code,"cadnum":str(q["cadnum"])}
            angle,minzoom,length,width=label_metrics(feat["geometry"],new["cadnum"])
            new["label_angle"]=angle;new["label_minzoom"]=minzoom
            if minzoom<=11:
                candidates.append({"id":new["cadnum"],"land":code,"angle":angle,"minzoom":minzoom,"length":round(length),"width":round(width),"geometry":feat["geometry"]["type"]})
            for k in ("purpcode","usecode","propcode"):new[k]=str(q.get(k) or "")
            if isinstance(q.get("AREA"),(int,float)):new["AREA"]=q["AREA"]
            f.write(json.dumps({"type":"Feature","properties":new,"geometry":feat["geometry"]},ensure_ascii=False,separators=(",",":"))+"\n")
            count+=1
    assert count==p["count"],(p["path"],count,p["count"])
    return dest,count,sorted(candidates,key=lambda x:(x["minzoom"],-x["length"]))[:5]
n=0; examples=[]
with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
    for i,future in enumerate(concurrent.futures.as_completed([ex.submit(load_part,x) for x in parts]),1):
        p,c,candidates=future.result();n+=c;examples.extend(candidates)
        if i%100==0 or i==len(parts):print("Verified and staged",i,"/",len(parts),"files;",n,"parcels",flush=True)
assert n==m["parcel_count"]
print("ACTUAL_LABEL_CANDIDATES:",json.dumps(sorted(examples,key=lambda x:(x["minzoom"],-x["length"]))[:20],ensure_ascii=False),flush=True)
print("PASS: all original input parcel features; derived visual overview only.")
