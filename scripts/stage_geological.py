"""Publish geology runtime files only when explicit redistribution approval is recorded."""
from pathlib import Path
import hashlib,json,shutil
root=Path("data/geological")
manifest=root/"manifest.json"
if not manifest.is_file():
 print("Geological data not present; existing website unchanged.")
 raise SystemExit(0)
m=json.loads(manifest.read_text())
if m.get("redistribution")!="approved" or not m.get("rightsEvidence"):
 print("Redistribution not verified; geological layers not deployed.")
 raise SystemExit(0)
assert len(m["layers"])==9
out=Path("_site/data/geological");out.mkdir(parents=True,exist_ok=True)
for layer in m["layers"]:
 for name in (layer["id"]+".pmtiles", layer["statisticsFile"]):
  assert Path(name).name==name
  path=root/name;expected=layer["files"][name]
  assert path.stat().st_size==expected["bytes"] and hashlib.sha256(path.read_bytes()).hexdigest()==expected["sha256"]
  shutil.copy2(path,out/name)
if m.get("raster",{}).get("publicationApproved") is True:
 assert m["raster"].get("rightsEvidence")
 shutil.copy2(root/m["raster"]["image"],out/m["raster"]["image"])
shutil.copy2(manifest,out/"manifest.json")
shutil.copy2("geological-overlay.js","_site/geological-overlay.js")
p=Path("_site/index.html");s=p.read_text()
tag='<script src="geological-overlay.js?v=1" defer></script>'
if tag not in s:
 assert "</body>" in s
 p.write_text(s.replace("</body>",tag+"\n</body>",1))
