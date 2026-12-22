"""Publish the verified 2025 MRRB hazards as full vector GeoJSON (RFC 7946)."""
from pathlib import Path
import hashlib, json, shutil, subprocess
from collections import Counter

root=Path("data/geological")
m=json.loads((root/"manifest.json").read_text(encoding="utf-8"))
assert m.get("ready") is True and len(m["layers"])==9
out=Path("_site/data/geological")
out.mkdir(parents=True,exist_ok=True)

def checksum(path):
    return {"bytes": path.stat().st_size, "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}

def verified(name, expected):
    assert Path(name).name==name
    path=root/name
    assert checksum(path)=={k: expected[k] for k in ("bytes","sha256")}, name
    return path

m["displayFormat"]="GeoJSON"
for layer in m["layers"]:
    original=layer["statisticsFile"]
    src=verified(original,layer["files"][original])
    name=layer["id"]+".geojson"
    dst=out/name
    if dst.exists():
        dst.unlink()
    # Full geometry, no simplification, no tile clipping, no attribute selection.
    subprocess.run(["ogr2ogr","-f","GeoJSON",str(dst),str(src),"-t_srs","EPSG:4326",
                    "-lco","RFC7946=YES","-lco","COORDINATE_PRECISION=15"],check=True)
    data=json.loads(dst.read_text(encoding="utf-8"))
    features=data["features"]
    assert data["type"]=="FeatureCollection" and len(features)==layer["spatialCount"],name
    assert all(f["geometry"] and f["geometry"]["type"] in ("Polygon","MultiPolygon") for f in features),name
    assert all(set(f["properties"])==set(layer["fields"]) for f in features),name
    counts=Counter(str(f["properties"][layer["hazardField"]]) for f in features)
    expected=layer["hazardCounts"]
    assert set(counts)<=set(expected) and all(counts[k]<=v for k,v in expected.items()),name
    assert sum(expected.values())-sum(counts.values())==layer["count"]-layer["spatialCount"],name
    layer["originalGeometryFile"]=original
    layer["displayFile"]=name
    layer["statisticsFile"]=name
    layer["sourceFiles"]=layer["files"]
    layer["files"]={name:checksum(dst)}
    print(f"{name}: {len(features)} full geometries, {dst.stat().st_size} bytes",flush=True)

if m.get("raster",{}).get("enabled") is True:
    r=m["raster"]
    shutil.copy2(verified(r["image"],r),out/r["image"])
(out/"manifest.json").write_text(json.dumps(m,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
shutil.copy2("geological-overlay.js","_site/geological-overlay.js")
p=Path("_site/index.html")
s=p.read_text(encoding="utf-8")
tag='<script src="geological-overlay.js?v=4" defer></script>'
if tag not in s:
    assert "</body>" in s
    s=s.replace('<script src="geological-overlay.js?v=3" defer></script>',"")
    p.write_text(s.replace("</body>",tag+"\n</body>",1),encoding="utf-8")
print("Verified and staged nine full geological GeoJSON vector layers and reference raster")
