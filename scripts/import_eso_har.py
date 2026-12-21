#!/usr/bin/env python3
"""Extract public ESO map features, never HAR headers, cookies, credentials or IPs."""
import argparse
import collections
import gzip
import json
import math
import re
from pathlib import Path

CAPACITY = "https://webapps.eso.bg/capacity/DefaultMob"
JOINING = "https://webapps.eso.bg/joining/public/map/api/"
PROJECTS = {"GREENABLER", "CARMEN", "10Y"}
ARRAY = re.compile(r'\bvar\s+(\w+)\s*=\s*(\[(?:"(?:\\.|[^"\\])*"\s*,?\s*|null\s*,?\s*)*\])\s*;')
CAPACITY_FIELDS = ["pinID", "pinName_a", "pinSkpgm220", "pinSkpdp220",
                   "pinSkpgm400", "pinSkpdp400", "pinSkpgm110", "pinSkpdp110",
                   "pinSkpgm20", "pinSkpp20", "pinlimit_L", "pinlimit_H",
                   "ob_kilia_20", "trafo_110", "new_pole_110", "rek_elprovod_110",
                   "need_extension"] + [f"ep{i}_{k}" for i in range(1, 5) for k in ("name", "l", "v")]
COLORS = {"blue", "green", "red", "coral", "dodgerblue", "gray"}

def capture(path, url):
    data = json.loads(path.read_text(encoding="utf-8"))
    candidates = [e for e in data["log"]["entries"] if e["request"]["url"] == url
                  and e["response"]["status"] == 200 and e["response"]["content"].get("text")]
    if not candidates:
        raise ValueError(f"No successful recorded response: {url}")
    entry = candidates[-1]
    content = entry["response"]["content"]
    if content.get("encoding"):
        raise ValueError("Unexpected content encoding")
    return content["text"], entry["startedDateTime"]

def number(v):
    n = float(str(v).replace(",", "."))
    if not math.isfinite(n):
        raise ValueError("Nonfinite coordinate")
    return n

def coord(lon, lat):
    c = [number(lon), number(lat)]
    if not (-180 <= c[0] <= 180 and -90 <= c[1] <= 90):
        raise ValueError(f"Invalid coordinate: {c}")
    return c

def feature(kind, coordinates, properties):
    return {"type": "Feature", "geometry": {"type": kind, "coordinates": coordinates},
            "properties": properties}

def fc(features):
    return {"type": "FeatureCollection", "features": features}

def write_geojson(out, name, features):
    raw = json.dumps(fc(features), ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")
    (out / (name + ".geojson.gz")).write_bytes(gzip.compress(raw, mtime=0))

def extract(capacity_har, joining_har, out):
    out.mkdir(parents=True, exist_ok=True)
    html, cap_date = capture(capacity_har, CAPACITY)
    arrays = {m[1]: json.loads(m[2]) for m in ARRAY.finditer(html)}
    count = len(arrays["pinID"])
    for key in CAPACITY_FIELDS + ["pinLatitude", "pinLogitude"]:
        if len(arrays[key]) != count:
            raise ValueError(f"Unequal point array length: {key}")
    joining_points_body, _ = capture(joining_har, JOINING+"get-points.php")
    joining_points = json.loads(joining_points_body)["features"]
    corrections = []
    points = []
    for i in range(count):
        p = {key: arrays[key][i] for key in CAPACITY_FIELDS}
        # This is the exact order of the original map's Title.includes tests.
        volt = next((v for v in (110, 220, 400) if str(v) in p["pinName_a"]), 0)
        p.update(voltage=volt, color={110:"blue",220:"green",400:"red",0:"gray"}[volt])
        xy = coord(arrays["pinLogitude"][i], arrays["pinLatitude"][i])
        # Snapshot has a verified swapped-axis record. Correct only if the
        # corresponding Joining record matches exactly with reversed axes.
        if p["pinID"] == "300" and p["pinName_a"] == "Подстанция 110kV  Ихтиман":
            match = any(f["properties"].get("name") == "П/ст Ихтиман 110/20"
                        and f["geometry"]["coordinates"] == xy[::-1] for f in joining_points)
            if match:
                xy.reverse()
                corrections.append({"pinID":"300","reason":"Swapped axes confirmed against matching ESO Joining point"})
        points.append(feature("Point", xy, p))
    lines = []
    starts = arrays["pinPWL400_st_n"]
    length = len(arrays["pinPWL400_Long"])
    if length != len(arrays["pinPWL400_Lat"]) or length != len(arrays["pinPWL400_color"]):
        raise ValueError("Unequal line coordinate arrays")
    covered = set()
    for start in starts:
        if start is None:
            break
        i = int(start)
        n = int(arrays["pinPWL400_count"][i])
        if n < 2 or i < 0 or i+n > length:
            raise ValueError("Invalid source line grouping")
        if covered.intersection(range(i,i+n)):
            raise ValueError("Overlapping source line groups")
        # Original map uses the FINAL vertex's color for the entire polyline.
        color = arrays["pinPWL400_color"][i+n-1]
        if color not in COLORS:
            raise ValueError(f"Unknown source color {color}")
        coords = [coord(arrays["pinPWL400_Long"][j],arrays["pinPWL400_Lat"][j])
                  for j in range(i,i+n)]
        covered.update(range(i,i+n))
        lines.append(feature("LineString", coords, {"source_offset":i,"vertex_count":n,"color":color}))
    write_geojson(out, "capacity_points", points)
    write_geojson(out, "capacity_lines", lines)

    # Joining's external legend shows 220/400 kV and three public projects.
    # Do NOT copy the hidden 110 kV/foreign substation/step/investor categories.
    output = {}
    counts = {}
    for key, voltage_key, kind in [("points","max_voltage_kv","Point"),("lines","volt","LineString")]:
        body, date = capture(joining_har, JOINING+"get-"+key+".php")
        raw = json.loads(body)
        assert raw["type"] == "FeatureCollection"
        selected = []
        for f in raw["features"]:
            p = f["properties"]
            voltage = p.get(voltage_key)
            if voltage not in (220,400) or p.get("visible") is False:
                continue
            if f["geometry"]["type"] != kind:
                raise ValueError("Unexpected geometry type")
            projects = p.get("assigned_projects") or []
            if isinstance(projects,str):
                projects = [projects]
            public = sorted({project.upper() for project in projects if isinstance(project,str)} & PROJECTS)
            # Whitelist source fields; never copy unknown/private payload fields.
            fields = ["id","name","name_en","status","description","description_en","updated_at"]
            if key == "points":
                fields += ["name_a","name_b","mer"] + [f"at{i}_{k}" for i in range(1,7) for k in ("mva","description")]
                fields += ["joined_sum","joined_power","delivered_sum","installed_sum","joined_sum_ccee","new_installed_sum"]
            props = {k:p[k] for k in fields if k in p and p[k] is not None}
            props.update(voltage=voltage, color="red" if voltage==400 else "green",
                         assigned_projects=public,
                         greenabler="GREENABLER" in public, carmen="CARMEN" in public, tenYearsRehab="10Y" in public)
            # Do not expose records of non-public projects that are not visible
            # when the public legend is selected (incomplete point or route).
            if p.get("status") in (1,2) and projects and not public:
                continue
            co = f["geometry"]["coordinates"]
            coords = coord(*co[:2]) if kind == "Point" else [coord(*c[:2]) for c in co]
            if kind == "LineString" and len(coords)<2:
                raise ValueError("Invalid Joining line")
            selected.append(feature(kind, coords, props))
        name = "joining_"+key
        write_geojson(out,name,selected)
        output[name] = {"captured_at":date,"source":JOINING+"get-"+key+".php","features":len(selected),
                        "original_response_features":len(raw["features"])}
        counts[key] = collections.Counter(f["properties"]["voltage"] for f in selected)
    output["capacity_points"]={"captured_at":cap_date,"source":CAPACITY,"features":len(points),"coordinate_corrections":corrections}
    output["capacity_lines"]={"captured_at":cap_date,"source":CAPACITY,"features":len(lines),
        "vertices":len(covered),"source_coordinate_array_length":length,"ungrouped_coordinates":length-len(covered)}
    (out/"metadata.json").write_text(json.dumps({"scope":"Public map legend","datasets":output,
        "reuse_license":"Not verified; source attribution retained","snapshot":True},ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
    print(json.dumps(output,ensure_ascii=False,indent=2))
    print("Joining public counts:",counts)

if __name__ == "__main__":
    parser=argparse.ArgumentParser()
    parser.add_argument("--capacity",type=Path,required=True)
    parser.add_argument("--joining",type=Path,required=True)
    parser.add_argument("--out",type=Path,required=True)
    args=parser.parse_args()
    extract(args.capacity,args.joining,args.out)
