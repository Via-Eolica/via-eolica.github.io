"""Join the manually reviewed OSM snapshot without inferring operation or editing coordinates."""
import json
from collections import Counter
from pathlib import Path

STATES = {"confirmed_both", "confirmed_ortho", "confirmed_esri", "pad_components", "not_visible"}

def partition_audited_turbines(catalog, audit_path, existing_path, unconfirmed_path):
    audit = json.loads(Path(audit_path).read_text(encoding="utf-8"))
    meta = catalog["metadata"]
    if meta.get("source_timestamp") != audit["source_timestamp"]:
        raise ValueError("Wind audit does not match the OSM snapshot date")
    records = audit["records"]
    features = catalog["features"]
    if len(features) != len(records) or {f["id"] for f in features} != set(records):
        raise ValueError("Wind audit IDs do not match the OSM snapshot")
    counts = Counter()
    existing, unconfirmed = [], []
    for feature in features:
        coordinates, status, esri, date, ortho, note = records[feature["id"]]
        if feature["geometry"]["coordinates"] != coordinates or status not in STATES:
            raise ValueError(f"Wind audit geometry/status mismatch: {feature['id']}")
        counts[status] += 1
        row = {**feature, "properties": {**feature["properties"],
            "audit_status": status, "esri_status": esri, "esri_date_metadata": date,
            "ortho_2024_status": ortho, "audit_note_bg": note, "audit_date": audit["audit_date"],
            "operational_status_verified": False}}
        (unconfirmed if status == "not_visible" else existing).append(row)
    audit_meta = {**meta, "audit_date": audit["audit_date"], "imagery_sources": audit["imagery_sources"],
                  "audit_counts": dict(counts), "status_verified": False,
                  "audit_scope": "Visual presence at image dates, not operational verification"}
    for path, rows, role in [(existing_path, existing, "existing_and_pad_components"), (unconfirmed_path, unconfirmed, "not_visible")]:
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"type":"FeatureCollection", "metadata": {**audit_meta,"layer_role":role},"features": rows},
                                   ensure_ascii=False, separators=(",",":"))+"\n", encoding="utf-8")
    print(f"Audited wind: {len(existing)} existing-layer points (including {counts['pad_components']} ghost), {len(unconfirmed)} not visible; {dict(counts)}")
    return existing, unconfirmed
