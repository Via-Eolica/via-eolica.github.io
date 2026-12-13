#!/usr/bin/env python3
"""Read-only inventory of a JICA Microsoft Access (.mdb) database.

Windows: pip install pyodbc and install the Microsoft Access Database Engine
matching Python architecture. Linux/macOS: install mdbtools.
No source database modifications and no automatic publication.
"""
import argparse
import csv
import json
import pathlib
import re
import shutil
import subprocess
import sys
from datetime import datetime, timezone

SPATIAL_NAMES = re.compile(
    r"(latitude|longitude|lat|lon|lng|east|north|easting|northing|"
    r"coord|utm|geom|geometry|shape|wkt|wkb|point|polygon|x_coord|y_coord)",
    re.I,
)

def quoted_identifier(name):
    return "[" + name.replace("]", "]]") + "]"

def inspect_odbc(path, sample_limit):
    try:
        import pyodbc
    except ImportError as ex:
        raise RuntimeError("Install pyodbc (python -m pip install pyodbc)") from ex
    drivers = [d for d in pyodbc.drivers() if "Access Driver" in d]
    if not drivers:
        raise RuntimeError("Microsoft Access ODBC driver not found; install Access Database Engine.")
    driver = drivers[-1]
    con = pyodbc.connect(
        f"DRIVER={{{driver}}};DBQ={path};READONLY=1;", autocommit=True
    )
    try:
        cur = con.cursor()
        tables = []
        for obj in cur.tables(tableType="TABLE"):
            name = obj.table_name
            if name.startswith("MSys"):
                continue
            fields = [
                {"name": c.column_name, "type": c.type_name}
                for c in cur.columns(table=name)
            ]
            spatial = [f["name"] for f in fields if SPATIAL_NAMES.search(f["name"])]
            example = []
            if sample_limit:
                try:
                    query = "SELECT TOP " + str(sample_limit) + " * FROM " + quoted_identifier(name)
                    c = con.cursor().execute(query)
                    keys = [x[0] for x in c.description]
                    for row in c.fetchall():
                        example.append({
                            k: None if v is None else str(v)[:100]
                            for k, v in zip(keys, row)
                        })
                except Exception as exc:
                    example = [{"warning": str(exc)[:200]}]
            tables.append({"table": name, "columns": fields,
                           "possible_spatial_columns": spatial, "sample": example})
        return {"method": "ODBC", "tables": tables}
    finally:
        con.close()

def inspect_mdbtools(path, sample_limit):
    if not shutil.which("mdb-tables") or not shutil.which("mdb-schema"):
        raise RuntimeError("Install mdbtools (providing mdb-tables and mdb-schema).")
    result = subprocess.run(["mdb-tables", "-1", str(path)], text=True,
                            capture_output=True, check=True)
    table_names = [x.strip() for x in result.stdout.splitlines()
                   if x.strip() and not x.startswith("MSys")]
    schema = subprocess.run(["mdb-schema", str(path), "postgres"],
                            text=True, capture_output=True, check=True).stdout
    tables = []
    for name in table_names:
        pattern = r"CREATE TABLE\\s+[^;]*?" + re.escape(name) + r"[^;]*?\\);"
        match = re.search(pattern, schema, re.I | re.S)
        snippet = match.group(0) if match else ""
        columns = []
        for line in snippet.splitlines()[1:]:
            m = re.match(r'^\\s*"([^"]+)"\\s+([^,]+)', line)
            if m:
                columns.append({"name": m.group(1), "type": m.group(2).strip()})
        spatial = [f["name"] for f in columns if SPATIAL_NAMES.search(f["name"])]
        sample = []
        if sample_limit and shutil.which("mdb-export"):
            proc = subprocess.Popen(["mdb-export", str(path), name],
                                    stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                    text=True, errors="replace")
            try:
                reader = csv.DictReader(proc.stdout)
                for i, row in enumerate(reader):
                    if i >= sample_limit:
                        break
                    sample.append({k: (v[:100] if v else v) for k, v in row.items()})
            finally:
                proc.kill()
                proc.communicate()
        tables.append({"table": name, "columns": columns,
                       "possible_spatial_columns": spatial, "sample": sample})
    return {"method": "mdbtools", "tables": tables}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("mdb", type=pathlib.Path)
    parser.add_argument("--out", type=pathlib.Path, default=pathlib.Path("jica_inventory.json"))
    parser.add_argument("--sample-rows", type=int, default=0,
                        help="Default 0: don't include record values in report")
    args = parser.parse_args()
    if args.sample_rows < 0 or args.sample_rows > 10:
        parser.error("--sample-rows must be 0..10")
    if not args.mdb.is_file():
        parser.error("Database not found: " + str(args.mdb))
    path = args.mdb.resolve()
    result = inspect_odbc(path, args.sample_rows) if sys.platform == "win32" else inspect_mdbtools(path, args.sample_rows)
    manifest = {
        "source_file": path.name,
        "source_size_bytes": path.stat().st_size,
        "generated_utc": datetime.now(timezone.utc).isoformat(),
        "spatial_fields_are_candidates_only": True,
        **result,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Inspected {len(manifest['tables'])} tables; output: {args.out}")
    print("Spatial-field candidates:",
          sum(bool(t["possible_spatial_columns"]) for t in manifest["tables"]))
    print("WARNING: No CRS or GIS geometries have been verified.")

if __name__ == "__main__":
    main()
