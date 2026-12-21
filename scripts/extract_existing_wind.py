"""Extract mapped wind turbines from the pinned upstream OSM obstacle cells.
The input format is the original drone-zones-bg obstacle index and delta-coded
point rows. No external status inference or geometry modification is performed.
"""
import json
from pathlib import Path

def extract_turbines(directory, destination):
    directory, destination = Path(directory), Path(destination)
    index = json.loads((directory / "index.json").read_text(encoding="utf-8"))
    turbine_kind = index["kinds"].index("turbine")
    scale = index["scale"]
    assert isinstance(scale, (int, float)) and scale > 0
    farms = index.get("farms", {})
    features, seen = [], set()
    duplicates = 0
    def val(row, i, default):
        return row[i] if len(row) > i and row[i] is not None else default
    for ix, iy in sorted(index["cells"]):
        cell_id = f"{ix}_{iy}"
        cell = json.loads((directory / f"c{cell_id}.json").read_text(encoding="utf-8"))
        x = y = 0
        for row_idx, row in enumerate(cell.get("p", [])):
            # ALL rows contribute to the coordinate deltas, not only turbines.
            x += row[0]
            y += row[1]
            if row[2] != turbine_kind:
                continue
            lon, lat = x / scale, y / scale
            assert -180 <= lon <= 180 and -90 <= lat <= 90, (cell_id, row_idx, lon, lat)
            h = val(row, 3, 0) / 10
            name, farm_code = val(row, 5, ""), val(row, 6, "")
            key = (x, y, h, name, farm_code)
            if key in seen:
                duplicates += 1
                continue
            seen.add(key)
            properties = {"k": "turbine", "name": name, "farm_code": farm_code,
                          "height_m": abs(h) if h else None, "height_typical": h < 0}
            if farm_code in farms:
                farm = farms[farm_code]
                properties.update({"farm_name": farm.get("n", ""), "farm_model": farm.get("m", "")})
            features.append({"type": "Feature", "id": f"osm-{cell_id}-{row_idx}",
                             "geometry": {"type": "Point", "coordinates": [lon, lat]},
                             "properties": properties})
    if not features:
        raise ValueError("No existing turbines found in upstream cells")
    result = {"type": "FeatureCollection", "metadata": {
              "source": "OpenStreetMap via MartinovEm/drone-zones-bg obstacle dataset",
              "source_timestamp": index.get("osm"), "source_date": index.get("changed"),
              "licence": index.get("lic"), "status_verified": False,
              "removed_exact_duplicates": duplicates}, "features": features}
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Existing wind turbines: {len(features)}; {duplicates} identical rows deduplicated; source dated {index.get('changed')}")
    return result

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("obstacles")
    parser.add_argument("output")
    args = parser.parse_args()
    extract_turbines(args.obstacles, args.output)
