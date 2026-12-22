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
    # Older GDAL writers omit unset nullable fields rather than writing null.
    # Restore the declared schema, preserving populated values.
    fields=set(layer["fields"])
    missing=Counter()
    for feature in features:
        props=feature["properties"]
        assert set(props)<=fields,(name,set(props)-fields)
        missing.update(fields-set(props))
        for field in layer["fields"]:
            props.setdefault(field,None)
    if missing:
        print(name,"nullable fields restored:",dict(missing),flush=True)
    counts=Counter(str(round(float(f["properties"][layer["hazardField"]]),12)) for f in features)
    expected={str(round(float(k),12)):v for k,v in layer["hazardCounts"].items()}
    assert set(counts)<=set(expected) and all(counts[k]<=v for k,v in expected.items()),name
    assert sum(expected.values())-sum(counts.values())==layer["count"]-layer["spatialCount"],name
    # Write strict GeoJSON with complete attribute keys.
    dst.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n",encoding="utf-8")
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
tag='<script src="geological-overlay.js?v=5" defer></script>'
if tag not in s:
    assert "</body>" in s
    s=s.replace('<script src="geological-overlay.js?v=3" defer></script>',"").replace('<script src="geological-overlay.js?v=4" defer></script>',"")
    p.write_text(s.replace("</body>",tag+"\n</body>",1),encoding="utf-8")
print("Verified and staged nine full geological GeoJSON vector layers and reference raster")
