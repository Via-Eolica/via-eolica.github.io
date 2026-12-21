"""Validate the public snapshot and static asset names expected by the map."""
import gzip
import json
import math
from pathlib import Path
from collections import Counter
ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "eso"
meta = json.loads((OUT/"metadata.json").read_text())
expected = {"capacity_points":447,"capacity_lines":742,"joining_points":42,"joining_lines":110}
for name,n in expected.items():
    data=json.loads(gzip.decompress((OUT/(name+".geojson.gz")).read_bytes()))
    assert data["type"]=="FeatureCollection"
    assert len(data["features"])==n==meta["datasets"][name]["features"],name
    for f in data["features"]:
        properties=f["properties"]
        kind=f["geometry"]["type"]
        coords=f["geometry"]["coordinates"]
        assert kind==("Point" if name.endswith("_points") else "LineString"),name
        xy=[coords] if kind=="Point" else coords
        assert kind=="Point" or len(coords)>=2
        for lon,lat in xy:
            assert math.isfinite(lon) and math.isfinite(lat)
            assert 21.5<lon<29.5 and 40.5<lat<45, (name,lon,lat)
        if name.startswith("joining"):
            assert properties["voltage"] in (220,400)
            assert set(properties["assigned_projects"]) <= {"GREENABLER","CARMEN","10Y"}
            assert set(properties).isdisjoint({"sap_no","ip","token","headers","cookies"})
    print(name,n,"validated")
assert meta["datasets"]["capacity_lines"]["ungrouped_coordinates"]==314
assert len(meta["datasets"]["capacity_points"]["coordinate_corrections"])==1
assert len(list(OUT.iterdir()))==5
