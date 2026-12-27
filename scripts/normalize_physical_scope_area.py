#!/usr/bin/env python3
"""Convert the verified spherical sums to the exact Turf 6.5 reference radius.
Every spherical ring area scales by R², including holes and multipart geometries.
"""
import json,sys,math
from pathlib import Path
p=Path(sys.argv[1])
d=json.loads(p.read_text(encoding="utf-8"))
if d["area_method"]=="turf-spherical-6378137":
    print("Already normalized");sys.exit(0)
assert d["area_method"]=="turf-spherical-6371008.8"
f=(6378137/6371008.8)**2
for r in d["lands"].values():
    for cell in r["classes"]:
        cell[2]*=f
    r["a"]=math.fsum(cell[2] for cell in r["classes"])
d["area_method"]="turf-spherical-6378137"
d["source_area_method"]="turf-spherical-6371008.8"
d["area_m2"]=math.fsum(r["a"] for r in d["lands"].values())
p.write_text(json.dumps(d,ensure_ascii=False,separators=(",",":"),allow_nan=False)+"\n",encoding="utf-8")
print("PASS: normalized complete polygon sums to Turf 6.5 radius 6378137 m",d["area_m2"])
