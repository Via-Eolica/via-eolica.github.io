# JICA Access database — controlled intake for Via Eolica

**Source:** Private Google Drive file `jica_core_db.mdb` (2,147,483,648 bytes; modified 2021-11-17).
This file's schema, spatial reference system, table contents and origin are **not yet verified**.
The Google Drive connector currently cannot transfer a file of this size (256 MB transfer limit).

## Inventory — local, read-only

The script `scripts/inventory_jica_mdb.py` creates a JSON table and column inventory.
It **does not upload** database records, change the MDB, or assume any table is geographic.
A name matching `LAT`, `LON`, `X`, `Y`, `WKT` etc. is only a *candidate*.

On Windows (with Microsoft Access Database Engine / ODBC driver):

```powershell
py -m pip install pyodbc
py scripts/inventory_jica_mdb.py "D:\\LADEN\\WORK\\VIA EOLICA\\Physical blocks\\jica_core_db.mdb" --out jica_inventory.json
```

On Linux (with `mdbtools` installed):

```bash
python3 scripts/inventory_jica_mdb.py /path/to/jica_core_db.mdb --out jica_inventory.json
```

Check whether the file actually exists at the named path first; the Drive location does not establish a local Windows location.

## Review before GIS import

1. Inspect `jica_inventory.json` and identify potentially geographic tables.
2. Check field values for geometry/coordinates, CRS, units, validity and coverage.
3. Identify licensing and redistribution restrictions; do not make private source data public.
4. Only then author a verified mapping into GeoPackage / GeoJSON / PMTiles.
5. Add as a separately switchable JICA layer once output exists and has been validated.

Never commit the raw MDB, credentials, actual database rows, or unreviewed content into the public GitHub repository.
