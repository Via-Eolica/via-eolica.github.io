#!/usr/bin/env python3
"""Build a national, version-pinned cadastral index and derived visual products.
The source is the existing checksummed unsimplified GeoJSONL gzip dataset.
Workers are administrative partitions solely to bound RAM/disk; the result is
one national index, one overview and one far vector archive, not regional UI.
"""
import argparse,csv,gzip,hashlib,json,math,re,sqlite3
from pathlib import Path
from collections import Counter,defaultdict
from decimal import Decimal,InvalidOperation
from cadastre_label_metrics import label_metrics

REPO="https://raw.githubusercontent.com/Via-Eolica/via-eolica.github.io"
REVISION="296efca23147b49bfce72134bed9dbff382ee2f6"
EXPECTED=(5104,5127,14032789,8567)
KEYS=("purp","use","prop")
def dump(path,obj):
    path=Path(path);path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n",encoding="utf-8")
def read(path):return json.loads(Path(path).read_text(encoding="utf-8"))
def text(v):return "" if v is None else str(v)
def line(f,obj):f.write(json.dumps(obj,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n")
def valid_area(v):
    try:
        if v is None or isinstance(v,bool):return None
        a=Decimal(str(v).strip())
        return a if a.is_finite() and a>0 else None
    except (InvalidOperation,ValueError):return None
def extent(parts):return [min(p["bbox"][0] for p in parts),min(p["bbox"][1] for p in parts),max(p["bbox"][2] for p in parts),max(p["bbox"][3] for p in parts)]
def index(source,report,registry,out):
    m=read(source);r=read(registry)
    assert m["ready"] and m["crs"]=="EPSG:4326"
    assert (m["archive_count"],m["source_archive_count"],m["parcel_features"],m["shard_count"])==EXPECTED
    assert m["validation"]["source_archives_with_sha256"]==EXPECTED[1]
    provinces={p["name"]:k for k,p in r["provinces"].items()}
    assert len(provinces)==28
    catalog={}
    with open(report,encoding="utf-8-sig",newline="") as f:
        for row in csv.DictReader(f):
            p,mun,land=row["path"].split("/")[:3]
            code=row["ekatte"];assert re.fullmatch(r"\d{5}",code) and code not in catalog
            assert p.startswith("област ") and mun.startswith("община ")
            end=" ("+code+")";assert land.endswith(end)
            province=p[len("област "):];municipality=mun[len("община "):]
            assert province in provinces
            catalog[code]={"code":code,"province":province,"province_code":provinces[province],"municipality":municipality,"land":land[:-len(end)]}
    assert "68134" not in catalog
    city=r["lands"]["68134"];p=r["provinces"][city["province"]];mun=r["municipalities"][city["municipality"]]
    catalog["68134"]={"code":"68134","province":p["name"],"province_code":city["province"],"municipality":mun["name"],"land":city["name"]}
    assert len(catalog)==EXPECTED[0]
    by=defaultdict(list);paths=set()
    for f in m["files"]:
        code=f["ekatte"];assert code in catalog
        part={k:f[k] for k in ("path","bbox","count","bytes","sha256")}
        assert re.fullmatch(r"parts/k_"+code+r"_\d{4}\.geojsonl\.gz",part["path"]) and part["path"] not in paths
        assert len(part["bbox"])==4 and all(math.isfinite(x) for x in part["bbox"]) and part["bbox"][0]<=part["bbox"][2] and part["bbox"][1]<=part["bbox"][3]
        assert part["count"]>0 and part["bytes"]>0 and re.fullmatch(r"[a-f0-9]{64}",part["sha256"])
        paths.add(part["path"]);by[code].append(part)
    assert set(by)==set(catalog) and len(paths)==EXPECTED[3]
    archive_counts={x["ekatte"]:x["parcel_features"] for x in m["archives"]}
    settlements=[]
    for code,row in sorted(catalog.items()):
        parts=sorted(by[code],key=lambda p:p["path"])
        n=sum(p["count"] for p in parts);assert n==archive_counts[code]
        settlements.append({**row,"count":n,"bbox":extent(parts),"parts":parts})
    assert sum(x["count"] for x in settlements)==EXPECTED[2]
    data={"schema":"via-eolica-national-cadastre-shards-v1","scope":"България","source":"АГКК / КАИС — Отворени данни; геометрии от проверения архив Via Eolica","crs":"EPSG:4326","ready":False,"expected_archives":EXPECTED[0],"archive_count":EXPECTED[0],"successful_archives":EXPECTED[0],"source_archive_count":EXPECTED[1],"parcel_count":EXPECTED[2],"part_count":EXPECTED[3],"bytes":sum(p["bytes"] for x in settlements for p in x["parts"]),"settlements":settlements,"errors":[],"dataset_commit":REVISION,"data_base":REPO+"/"+REVISION+"/","source_url":REPO+"/"+REVISION+"/manifest.json"}
    dump(out,data)
    print("PASS: verified administrative index",len(settlements),"EKATTEs",len(provinces),"provinces",len(paths),"parts",data["parcel_count"],"records",flush=True)
def prepare_paths(idx,province,out):
    rows=[r for r in read(idx)["settlements"] if r["province_code"]==province]
    assert rows
    Path(out).write_text("".join("/"+p["path"]+"\n" for r in rows for p in r["parts"]))
    print(sum(len(r["parts"]) for r in rows))
def scan(idx,province,source,out):
    i=read(idx);rows=[r for r in i["settlements"] if r["province_code"]==province];assert rows
    out=Path(out);out.mkdir(parents=True,exist_ok=True);source=Path(source)
    class_counts={k:Counter() for k in KEYS};land_stats={};reps={};dup_count=0;bad_ekatte=0;total=0
    with (out/"overview.jsonl").open("w",encoding="utf-8") as vis,(out/"far.jsonl").open("w",encoding="utf-8") as far,(out/"reps.jsonl").open("w",encoding="utf-8") as repfile:
        for n,r in enumerate(rows,1):
            code=r["code"];groups={k:defaultdict(lambda:[0,Decimal(0),0]) for k in KEYS};count=0;area=Decimal(0);missing=0;ids=set();reps={}
            for part in r["parts"]:
                raw=(source/part["path"]).read_bytes()
                assert len(raw)==part["bytes"] and hashlib.sha256(raw).hexdigest()==part["sha256"],part["path"]
                pn=0
                for l in gzip.decompress(raw).splitlines():
                    if not l.strip():continue
                    f=json.loads(l);p=f["properties"];g=f["geometry"];ident=text(p.get("cadnum"))
                    assert ident.startswith(code+".") and g["type"] in ("Polygon","MultiPolygon"),(part["path"],ident)
                    if ident in ids:dup_count+=1
                    ids.add(ident)
                    if text(p.get("ekatte")).zfill(5)!=code:bad_ekatte+=1
                    a=valid_area(p.get("AREA"));miss=int(a is None);a=a or Decimal(0)
                    categories=tuple(text(p.get(k+"code")) for k in KEYS)
                    base={"scope_ekatte":code,**{k+"code":v for k,v in zip(KEYS,categories)}}
                    for k,v in zip(KEYS,categories):
                        label=text(p.get(k+"type")).strip() or "Няма стойност"
                        class_counts[k][(v,label)]+=1
                        cell=groups[k][v];cell[0]+=1;cell[1]+=a;cell[2]+=miss
                    angle,minzoom,_,_=label_metrics(g,ident)
                    line(vis,{"type":"Feature","geometry":g,"properties":{**base,"cadnum":ident,"label_angle":angle,"label_minzoom":minzoom,"AREA":float(a)}})
                    line(far,{"type":"Feature","geometry":g,"properties":{**base,"generalized":1}})
                    # Choose a real parcel of each class combination; no fabricated location.
                    if categories not in reps or a>reps[categories][0]:
                        reps[categories]=(a,g,base)
                    pn+=1;count+=1;area+=a;missing+=miss
                assert pn==part["count"],(part["path"],pn)
            assert count==r["count"],code
            for k in KEYS:
                assert sum(c[0] for c in groups[k].values())==count
                assert sum(c[1] for c in groups[k].values())==area
                assert sum(c[2] for c in groups[k].values())==missing
            land_stats[code]={"n":count,"a":float(area),"missing":missing,**{k:[[v,n,float(a),mi] for v,(n,a,mi) in sorted(groups[k].items())] for k in KEYS}}
            # Shapely is only used to derive visual representatives, not to change source geometry.
            from shapely.geometry import shape,mapping
            from shapely import make_valid
            for a,g,base in reps.values():
                geom=shape(g)
                if not geom.is_valid:geom=make_valid(geom)
                if geom.is_empty:raise ValueError("Empty representative geometry "+code)
                pt=geom.representative_point()
                line(repfile,{"type":"Feature","geometry":mapping(pt),"properties":{**base,"generalized":1,"representative":1}})
            total+=count
            if n%25==0 or n==len(rows):print(province,n,"/",len(rows),"lands",total,"records",flush=True)
    assert total==sum(r["count"] for r in rows)
    dump(out/"province.json",{"province_code":province,"dataset_commit":i["dataset_commit"],"lands":land_stats,"classification":{k:[[c,l,n] for (c,l),n in sorted(class_counts[k].items())] for k in KEYS},"part_count":sum(len(r["parts"]) for r in rows),"parcel_count":total,"source_duplicate_records":dup_count,"source_ekatte_attr_disagreements":bad_ekatte})
def tile_scopes(mbtiles,lo,hi):
    import mapbox_vector_tile
    by={z:set() for z in range(lo,hi+1)}
    with sqlite3.connect(mbtiles) as db:
        for z,td in db.execute("SELECT zoom_level,tile_data FROM tiles"):
            assert lo<=z<=hi
            raw=gzip.decompress(td) if td[:2]==b"\x1f\x8b" else td
            for layer in mapbox_vector_tile.decode(raw).values():
                for f in layer["features"]:
                    p=f["properties"];by[z].add(p["scope_ekatte"])
    return by
def points(mbtiles,reps,province_data,lo,hi,out):
    by=tile_scopes(mbtiles,lo,hi);valid=set(read(province_data)["lands"]);missing={z:valid-v for z,v in by.items()}
    for z,ss in by.items():assert ss<=valid,(z,ss-valid)
    n=0
    with open(reps,encoding="utf-8") as f,open(out,"w",encoding="utf-8") as g:
        for l in f:
            rep=json.loads(l);code=rep["properties"]["scope_ekatte"]
            for z in range(lo,hi+1):
                if code in missing[z]:
                    line(g,{**rep,"tippecanoe":{"minzoom":z,"maxzoom":z}});n+=1
    print("Representative points",lo,hi,n,"missing scopes by zoom",{z:len(v) for z,v in missing.items()},flush=True)
def combine(idx,worker_root,out):
    i=read(idx);expected={r["code"]:r for r in i["settlements"]};lands={};part_count=0;total=0;classes={k:Counter() for k in KEYS};provinces=set();dups=0;bad=0
    for f in sorted(Path(worker_root).rglob("province.json")):
        d=read(f);assert d["dataset_commit"]==REVISION and d["province_code"] not in provinces;provinces.add(d["province_code"])
        assert not set(d["lands"])&set(lands)
        for code,row in d["lands"].items():assert expected[code]["province_code"]==d["province_code"] and row["n"]==expected[code]["count"]
        lands.update(d["lands"]);part_count+=d["part_count"];total+=d["parcel_count"];dups+=d["source_duplicate_records"];bad+=d["source_ekatte_attr_disagreements"]
        for k in KEYS:
            for c,l,n in d["classification"][k]:classes[k][(c,l)]+=n
    assert len(provinces)==28 and set(lands)==set(expected) and total==i["parcel_count"] and part_count==i["part_count"]
    classification={}
    for k in KEYS:
        per=defaultdict(Counter)
        for (c,l),n in classes[k].items():per[c][l]+=n
        classification[k]=[{"code":c,"label":sorted(labels.items(),key=lambda x:(-x[1],x[0]))[0][0],"count":sum(labels.values())} for c,labels in sorted(per.items())]
        assert sum(x["count"] for x in classification[k])==total
        actual=Counter()
        for row in lands.values():
            assert sum(x[1] for x in row[k])==row["n"]
            for code,n,a,missing in row[k]:actual[code]+=n
        assert actual==Counter({x["code"]:x["count"] for x in classification[k]})
    # Audit source records and source attribute disagreements without dropping data.
    i.update(ready=True,classification=classification,source_duplicate_records=dups,source_ekatte_attr_disagreements=bad)
    ordered={k:lands[k] for k in sorted(lands)}
    stats={"schema":"via-eolica-cadastre-scope-statistics-v1","dataset_commit":REVISION,"area_basis":"AREA_m2","parcel_count":total,"part_count":part_count,"area_m2":math.fsum(r["a"] for r in ordered.values()),"missing_area_count":sum(r["missing"] for r in ordered.values()),"lands":ordered}
    out=Path(out);dump(out/"manifest.json",i);dump(out/"scope-statistics.json",stats)
    print("PASS: national classification and scope totals",total,len(lands),part_count,"duplicates",dups,"EKATTE attribute disagreements",bad,flush=True)
def main():
    p=argparse.ArgumentParser();sub=p.add_subparsers(dest="cmd",required=True)
    q=sub.add_parser("index");q.add_argument("source");q.add_argument("report");q.add_argument("registry");q.add_argument("out")
    q=sub.add_parser("paths");q.add_argument("idx");q.add_argument("province");q.add_argument("out")
    q=sub.add_parser("scan");q.add_argument("idx");q.add_argument("province");q.add_argument("source");q.add_argument("out")
    q=sub.add_parser("points");q.add_argument("mbtiles");q.add_argument("reps");q.add_argument("province_data");q.add_argument("lo",type=int);q.add_argument("hi",type=int);q.add_argument("out")
    q=sub.add_parser("combine");q.add_argument("idx");q.add_argument("worker_root");q.add_argument("out")
    a=vars(p.parse_args());cmd=a.pop("cmd");{"index":index,"paths":prepare_paths,"scan":scan,"points":points,"combine":combine}[cmd](**a)
if __name__=="__main__":main()
