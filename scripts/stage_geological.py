"""Stage the validated geological hazard dataset, preserving all other layers."""
from pathlib import Path
import hashlib,json,shutil
root=Path("data/geological")
manifest=root/"manifest.json"
assert manifest.is_file(), "Missing geological dataset"
m=json.loads(manifest.read_text())
assert m.get("ready") is True
assert len(m["layers"])==9
out=Path("_site/data/geological");out.mkdir(parents=True,exist_ok=True)
def copy(name, expected):
 assert Path(name).name==name
 path=root/name
 assert path.stat().st_size==expected["bytes"] and hashlib.sha256(path.read_bytes()).hexdigest()==expected["sha256"], name
 shutil.copy2(path,out/name)
for layer in m["layers"]:
 for name in (layer["id"]+".pmtiles", layer["statisticsFile"]):
  copy(name,layer["files"][name])
if m.get("raster",{}).get("enabled") is True:
 copy(m["raster"]["image"],m["raster"])
shutil.copy2(manifest,out/"manifest.json")
shutil.copy2("geological-overlay.js","_site/geological-overlay.js")
p=Path("_site/index.html");s=p.read_text()
tag='<script src="geological-overlay.js?v=3" defer></script>'
if tag not in s:
 assert "</body>" in s
 p.write_text(s.replace("</body>",tag+"\n</body>",1))
print("Verified and staged nine geological PMTiles/FGB layers and georeferenced raster")

