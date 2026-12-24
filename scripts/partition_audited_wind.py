"""Join the reviewed OSM snapshot, preserving imagery observations and user classifications."""
import json
from collections import Counter
from pathlib import Path

STATES = {"confirmed_both", "confirmed_ortho", "confirmed_esri", "pad_components", "not_visible"}
OVERRIDE_STATES = {"pad_components", "demolished", "excluded_incorrect_location"}

def partition_audited_turbines(catalog, audit_path, existing_path, inactive_path):
    audit = json.loads(Path(audit_path).read_text(encoding="utf-8"))
    meta = catalog["metadata"]
    if meta.get("source_timestamp") != audit["source_timestamp"]:
        raise ValueError("Wind audit does not match the OSM snapshot date")
    records = audit["records"]
    features = catalog["features"]
    if len(features) != len(records) or {f["id"] for f in features} != set(records):
        raise ValueError("Wind audit IDs do not match the OSM snapshot")
    review = audit["classification_review"]
    overrides = review["overrides"]
    if set(overrides) != {key for key, row in records.items() if row[1] == "not_visible"}:
        raise ValueError("Every previously not-visible position must have one reviewed classification")
    imagery_counts, classification_counts = Counter(), Counter()
    existing, inactive, excluded = [], [], []
    for feature in features:
        key = feature["id"]
        coordinates, imagery_status, esri, date, ortho, note = records[key]
        if feature["geometry"]["coordinates"] != coordinates or imagery_status not in STATES:
            raise ValueError(f"Wind audit geometry/status mismatch: {key}")
        imagery_counts[imagery_status] += 1
        override = overrides.get(key)
        status = override["status"] if override else imagery_status
        if override and status not in OVERRIDE_STATES:
            raise ValueError(f"Invalid reviewed wind classification: {key}")
        classification_counts[status] += 1
        row = {**feature, "properties": {**feature["properties"],
            "audit_status": status, "imagery_audit_status": imagery_status,
            "esri_status": esri, "esri_date_metadata": date,
            "ortho_2024_status": ortho, "audit_note_bg": note, "audit_date": audit["audit_date"],
            "operational_status_verified": False}}
        if override:
            row["properties"].update(classification_source=review["source_bg"],
                classification_date=review["date"], classification_note_bg=override["note_bg"])
        if status == "excluded_incorrect_location":
            excluded.append(row)
        elif status in {"demolished", "pad_components"}:
            inactive.append(row)
        else:
            existing.append(row)
    if len(existing)+len(inactive)+len(excluded) != len(features):
        raise ValueError("Wind snapshot partition does not account for every position")
    audit_meta = {**meta, "audit_date": audit["audit_date"], "imagery_sources": audit["imagery_sources"],
                  "audit_counts": dict(imagery_counts), "classification_counts": dict(classification_counts),
                  "classification_review_date": review["date"], "classification_review_source": review["source"],
                  "excluded_from_map_count": len(excluded), "status_verified": False,
                  "audit_scope": "Visual presence at image dates and user-provided classification, not operational verification"}
    for path, rows, role in [(existing_path, existing, "visually_confirmed_existing"), (inactive_path, inactive, "removed_or_unbuilt")]:
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"type":"FeatureCollection", "metadata": {**audit_meta,"layer_role":role},"features": rows},
                                   ensure_ascii=False, separators=(",",":"))+"\n", encoding="utf-8")
    print(f"Audited wind: {len(existing)} existing-layer points, {len(inactive)} inactive-layer points ({classification_counts['pad_components']} ghost, {classification_counts['demolished']} demolished), {len(excluded)} excluded; {dict(classification_counts)}")
    return existing, inactive
