# Original-geometry polygon statistics for MZH physical blocks (2025)

The Via Eolica map visualizes physical blocks through PMTiles, but spatial
statistics MUST use source-derived full-resolution FlatGeobuf files.
The viewer does not estimate area from rendered vector tiles.

## Pipeline

- Action: `.github/workflows/build-original-geometry.yml`.
- Source: official MZH 2025 Shapefile ZIP (URL is in the workflow).
- `scripts/build_original_physical_fgb.py` converts each source Shapefile to
  EPSG:4326 FlatGeobuf with `SPATIAL_INDEX=YES`, no simplification or
  feature dropping. Each output is checked against its source feature count
  and `USAGEBUL` attribute and is SHA-256 hashed.
- The browser requests only intersecting R-tree records via HTTP Range,
  clips original geometry against the user's polygon and groups *clipped*
  surface area by `USAGEBUL`.
- For a source with multipart features the source feature is counted once,
  not once per tile. The report has its own accuracy/methodology indicators.
- Area is computed via Turf's spherical geographic area formula. Source
  geometry is not simplified, but this is not a legal/cadastral survey
  or a calculation in a designated national equal-area CRS.

## Required publication configuration

The whole national original geometry cannot be assumed to fit alongside the
visualization archive in a GitHub Pages site. The Actions workflow builds the
FlatGeobuf outputs and keeps review artifacts, but it does not mark statistics
available until the files are uploaded to an address supporting **HTTP Range
(206)** and accessible to the browser with the correct CORS policy.

Configure the following GitHub Actions repository secrets under Settings →
Secrets and variables → Actions:

- `R2_ACCOUNT_ID`
- `R2_BUCKET`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_PUBLIC_BASE_URL` — public HTTPS URL of the R2 bucket/custom domain.

Configure R2 bucket CORS to allow the origin `https://via-eolica.github.io`,
the `GET` and `HEAD` methods, the `Range` request header, and exposure
of `Content-Range`, `Content-Length`, and `Accept-Ranges` response headers.
The public URL must serve the uploaded `.fgb` objects byte-for-byte, not
rewrite them through a page or compress/decompress the binary.

The workflow checks Range and CORS responses for each output before updating
`data/physical-original-manifest.json` to `ready: true`, then dispatches
the GitHub Pages deployment.

Until then the committed manifest says `ready: false`; Via Eolica must show
the layer as unavailable for exact statistics, rather than silently reverting
to approximate PMTiles measurements.

## Validation

1. Confirm the build Action completes and all source/output feature counts
   match and `USAGEBUL` is present.
2. Confirm `physical-original-manifest.json` contains `ready: true` and
   SHA-256 entries for all files.
3. Draw a test polygon around a known physical block. Check `USAGEBUL`,
   feature ID, clipped area and percentage against a local QGIS/PostGIS
   intersection on the same official geometries.
4. Verify a polygon crossing file boundaries does not omit or double-count
   features.
5. Check CSV and Excel results and the error path when public Range/CORS
   becomes unavailable.

Do not claim production accuracy until these validation checks pass.
