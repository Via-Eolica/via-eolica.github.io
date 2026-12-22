"""Publish the verified 2025 MRRB hazards as full vector GeoJSON (RFC 7946)."""
from pathlib import Path
import hashlib, json, shutil, subprocess, math, tempfile
from PIL import Image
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
    original=r["image"]
    src=verified(original,r)
    # Country polygon, geoBoundaries gbOpen BGR ADM0 (2019), public domain.
    boundary=root/"bulgaria-boundary.geojson"
    boundary_sha="5d4899950d612adc7df3ab726f6b5e831b654ed1952787060878b024efa73a6a"
    assert checksum(boundary)["sha256"]==boundary_sha, "Unverified national boundary"
    b=json.loads(boundary.read_text(encoding="utf-8"))
    assert b["type"]=="FeatureCollection" and len(b["features"])==1
    assert b["features"][0]["geometry"]["type"] in ("Polygon","MultiPolygon")
    assert r["displayEPSG"]==3857
    west,north=r["coordinates"][0]
    east,south=r["coordinates"][2]
    earth=6378137.0
    mx=lambda lon:earth*math.radians(lon)
    my=lambda lat:earth*math.log(math.tan(math.pi/4+math.radians(lat)/2))
    lng=lambda x:math.degrees(x/earth)
    lat=lambda y:math.degrees(math.atan(math.sinh(y/earth)))
    name="geological-risk-bg.png"
    target=out/name
    with tempfile.TemporaryDirectory() as work:
        source=Path(work)/"reference.tif"
        clipped=Path(work)/"clipped.tif"
        subprocess.run(["gdal_translate","-q","-of","GTiff","-a_srs","EPSG:3857","-a_ullr",
                        *map(str,(mx(west),my(north),mx(east),my(south))),str(src),str(source)],check=True)
        # Crop to the national polygon and make everything outside it transparent.
        # Nearest-neighbor resampling prevents blending the cartographic risk-class colors.
        subprocess.run(["gdalwarp","-q","-overwrite","-of","GTiff","-cutline",str(boundary),
                        "-crop_to_cutline","-srcalpha","-dstalpha","-r","near","-co","COMPRESS=DEFLATE",
                        str(source),str(clipped)],check=True)
        info=json.loads(subprocess.check_output(["gdalinfo","-json",str(clipped)],text=True))
        assert len(info["bands"])==4 and info["bands"][-1]["colorInterpretation"]=="Alpha"
        x,dx,rx,y,ry,dy=info["geoTransform"]
        width,height=info["size"]
        assert rx==0 and ry==0 and dx>0 and dy<0
        # The four coordinates correspond to the pixel edges of the clipped Web Mercator image.
        left,right,top,bottom=lng(x),lng(x+width*dx),lat(y),lat(y+height*dy)
        assert 22.30<left<22.40 and 28.55<right<28.66 and 41.18<bottom<41.30 and 44.16<top<44.26
        subprocess.run(["gdal_translate","-q","-of","PNG",str(clipped),str(target)],check=True)
    # Verify both transparent exterior and nontransparent data in the interior.
    with Image.open(target) as im:
        assert im.mode=="RGBA" and im.size==(width,height)
        assert im.getchannel("A").getextrema()==(0,255)
        assert im.getpixel((width//2,height//2))[3]==255
    # The PNG's only georeferencing comes from the explicit web-map corner coordinates.
    aux=Path(str(target)+".aux.xml")
    if aux.exists():
        aux.unlink()
    r["sourceImage"]={"name":original,"sha256":r["sha256"],"bytes":r["bytes"],"coordinates":r["coordinates"]}
    r["image"]=name
    r["coordinates"]=[[left,top],[right,top],[right,bottom],[left,bottom]]
    r["width"],r["height"]=width,height
    r.update(checksum(target))
    r["clippedToNationalBoundary"]=True
    r["boundary"]={"source":"geoBoundaries gbOpen BGR ADM0 (Wikimedia)","year":2019,
                   "license":"Public Domain","sha256":boundary_sha,
                   "url":"https://www.geoboundaries.org/api/current/gbOpen/BGR/ADM0/"}
    r["legend"]=[{"label":name,"color":color} for name,color in [
        ("Много нисък","#ffffff"),("Нисък","#a6d96a"),("Среден","#ffffb3"),
        ("Висок","#fdae61"),("Много висок","#d7191c")]]
    r["note"]="Изрязан георефериран растер на обзорната карта на МРРБ (М 1:1 300 000). Без количествена интерпретация на пикселите."
    print(f"Clipped risk map: {width} x {height} RGBA; country mask verified; no raster tiles",flush=True)
(out/"manifest.json").write_text(json.dumps(m,ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
shutil.copy2("geological-overlay.js","_site/geological-overlay.js")
p=Path("_site/index.html")
s=p.read_text(encoding="utf-8")
tag='<script src="geological-overlay.js?v=7" defer></script>'
if tag not in s:
    assert "</body>" in s
    s=s.replace('<script src="geological-overlay.js?v=3" defer></script>',"").replace('<script src="geological-overlay.js?v=4" defer></script>',"").replace('<script src="geological-overlay.js?v=5" defer></script>',"").replace('<script src="geological-overlay.js?v=6" defer></script>',"")
    p.write_text(s.replace("</body>",tag+"\n</body>",1),encoding="utf-8")
print("Verified and staged nine full geological GeoJSON vector layers and reference raster")
