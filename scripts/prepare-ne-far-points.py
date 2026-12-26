"""Generate verified point representatives only where a scope's polygon is absent."""
import gzip, json, sqlite3, sys
from pathlib import Path
import mapbox_vector_tile
m=json.load(open("data/cadastre-ne/manifest.json"))
valid={r["code"] for r in m["settlements"]}
byzoom={z:set() for z in range(9)}
for z,x,y,data in sqlite3.connect(sys.argv[1]).execute("SELECT zoom_level,tile_column,tile_row,tile_data FROM tiles"):
    data=gzip.decompress(data) if data[:2]==b"\x1f\x8b" else data
    for f in mapbox_vector_tile.decode(data)["parcels"]["features"]:
        byzoom[z].add(f["properties"]["scope_ekatte"])
print("Polygon scope coverage:",{z:len(v) for z,v in byzoom.items()})
assert all(len(byzoom[z])>=700 for z in range(5,9))
missing={z:valid-v for z,v in byzoom.items()}
need=set.union(*missing.values())
best={}
for file in Path(sys.argv[2]).glob("*.jsonl"):
    for line in file.open():
        f=json.loads(line);p=f["properties"];code=p["scope_ekatte"]
        if code not in need:continue
        k=(code,p["purpcode"],p["usecode"],p["propcode"])
        if k not in best or f["area"]>best[k]["area"]:best[k]=f
assert {k[0] for k in best}==need
n=0
with open(sys.argv[3],"w") as out:
    for key,rep in best.items():
        code=key[0]
        for z in range(9):
            if code in missing[z]:
                out.write(json.dumps({"type":"Feature","properties":rep["properties"],"geometry":rep["geometry"],"tippecanoe":{"minzoom":z,"maxzoom":z}},separators=(",",":"))+"\n");n+=1
print("Point representatives at zooms where polygon is not visible:",n)
