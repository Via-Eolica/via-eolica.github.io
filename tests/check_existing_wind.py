"""Validate delta decoding, exact deduplication, source metadata, and height semantics."""
import json
import sys
import tempfile
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from scripts.extract_existing_wind import extract_turbines
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    (root/"index.json").write_text(json.dumps({
        "kinds":["line","turbine","mast"],"scale":100000,"cells":[[1,2],[2,2]],
        "changed":"2026-12-12","osm":"2026-12-11T21:21:20Z",
        "lic":"ODbL","farms":{"farm":{"n":"Test farm","m":"Test model"}}
    }))
    (root/"c1_2.json").write_text(json.dumps({"p":[[2500000,4250000,2,500],
        [100,200,1,-1250,0,"A","farm"],[0,0,1,-1250,0,"A","farm"],
        [100,100,2,700],[100,100,1,1000,0,"B"]]}))
    (root/"c2_2.json").write_text(json.dumps({"p":[[2600000,4300000,1]]}))
    result = extract_turbines(root,root/"result.geojson")
    f = result["features"]
    assert len(f)==3 and result["metadata"]["removed_exact_duplicates"]==1
    assert f[0]["geometry"]["coordinates"]==[25.001,42.502]
    assert f[1]["geometry"]["coordinates"]==[25.003,42.504]
    assert f[0]["properties"]["height_m"]==125 and f[0]["properties"]["height_typical"]
    assert f[0]["properties"]["farm_name"]=="Test farm"
    assert f[1]["properties"]["height_m"]==100 and not f[1]["properties"]["height_typical"]
    assert f[2]["properties"]["height_m"] is None
    assert not result["metadata"]["status_verified"]
    assert result==json.loads((root/"result.geojson").read_text())
print("PASS: delta decoding, existing turbine only, coordinates, height uncertainty, provenance, duplicates")
