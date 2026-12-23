# Actual canopy-height regression fixture

Source: Meta/WRI CHMv2, Taylor Geospatial / Source Cooperative, CC BY 4.0.
https://data.source.coop/tge-labs/meta-chm-v2/chm/1203230220.tif
Dataset and license: https://source.coop/tge-labs/meta-chm-v2
This fixture contains exact source uint8 values, no resampling: window (x=29184, y=22016, width=2560, height=2560) of the EPSG:3857 COG, covering the Kavarna area. The GeoTIFF was cropped and recompressed losslessly for an offline browser regression, with georeferencing adjusted to the original pixel grid. It is not a new plant inventory.

Terrain fixture: exact Mapzen/AWS Terrain Tiles (USGS/NOAA etc.) RGB Terrarium tile z=13, x=4743, y=2997:
https://s3.amazonaws.com/elevation-tiles-prod/terrarium/13/4743/2997.png
Attribution and data: https://registry.opendata.aws/terrain-tiles/
The browser fixture uses this real tile and a neutral DEM for tiles outside this fixture, so the test has no external service dependency. It also uses the actual generated Via Eolica wind catalog and model assets.
