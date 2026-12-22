"""Stage a small, same-origin DLT 2018 fallback without fabricating classes.

The live browser reads 10 m EEA class values. This fallback is a nearest-
neighbour 100 m projected sample, used only if the live service fails.
Never block the unrelated GIS build on an optional remote dataset.
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import math
import urllib.parse
import urllib.request

import numpy as np
import rasterio
from rasterio.io import MemoryFile
from rasterio.transform import from_origin
from rasterio.shutil import copy as rio_copy

SERVICE = ("https://image.discomap.eea.europa.eu/arcgis/rest/services/"
           "GioLandPublic/HRL_DominanteLeafType_2018/ImageServer/exportImage")
R = 20037508.342789244
STEP = 100
LIMIT = (22.2, 41.0, 28.8, 44.4)

def mercator(lon, lat):
    return lon * R / 180, math.asinh(math.tan(math.radians(lat))) * R / math.pi

def chunk(x0, y0, x1, y1, left, top):
    box = (left + x0 * STEP, top - y1 * STEP,
           left + x1 * STEP, top - y0 * STEP)
    w, h = x1 - x0, y1 - y0
    q = urllib.parse.urlencode({
        "bbox": ",".join(map(str, box)), "bboxSR": "3857", "imageSR": "3857",
        "size": f"{w},{h}", "format": "tiff", "pixelType": "U8",
        "interpolation": "RSP_NearestNeighbor", "adjustAspectRatio": "false",
        "compression": "LZ77", "f": "image",
    })
    request = urllib.request.Request(SERVICE + "?" + q, headers={
        "Origin": "https://via-eolica.github.io", "User-Agent": "ViaEolicaGIS/1.0"
    })
    with urllib.request.urlopen(request, timeout=30) as response:
        cors = response.headers.get("Access-Control-Allow-Origin", "not returned")
        data = response.read(40_000_000)
    with MemoryFile(data) as f, f.open() as image:
        if image.count != 1 or (image.width, image.height) != (w, h):
            raise ValueError(f"Unexpected DLT raster dimensions: {image.shape}, {image.count}")
        if image.crs is not None and image.crs.to_epsg() != 3857:
            raise ValueError(f"Unexpected DLT CRS: {image.crs}")
        if image.crs is not None and max(abs(a-b) for a,b in zip(image.bounds, box)) > STEP:
            raise ValueError(f"Unexpected DLT raster extent: {image.bounds}")
        values = image.read(1)
    if not np.isin(values, [0, 1, 2, 255]).all():
        raise ValueError("Unexpected DLT class values; refusing to publish")
    print(f"DLT chunk {w}x{h}: CORS={cors}; classes {np.unique(values).tolist()}", flush=True)
    return (x0, y0, x1, y1), np.where((values == 1) | (values == 2), values, 0).astype("uint8")

def stage(dest):
    dest = Path(dest)
    final = dest / "data" / "dlt2018-bg-100m.tif"
    tmp = final.with_suffix(".tmp.tif")
    raw = final.with_suffix(".raw.tif")
    final.parent.mkdir(parents=True, exist_ok=True)
    final.unlink(missing_ok=True)
    try:
        wx, sy = mercator(LIMIT[0], LIMIT[1])
        ex, ny = mercator(LIMIT[2], LIMIT[3])
        left, top = math.floor(wx / STEP) * STEP, math.ceil(ny / STEP) * STEP
        width, height = math.ceil((ex - left) / STEP), math.ceil((top - sy) / STEP)
        # 4 chunks, each well below the server's maximum height and width.
        xs, ys = (0, (width + 1) // 2, width), (0, (height + 1) // 2, height)
        windows = [(xs[i], ys[j], xs[i + 1], ys[j + 1]) for j in range(2) for i in range(2)]
        values = np.zeros((height, width), dtype="uint8")
        with ThreadPoolExecutor(max_workers=4) as pool:
            futures = [pool.submit(chunk, *window, left, top) for window in windows]
            for future in futures:
                (x0,y0,x1,y1), tile = future.result()
                values[y0:y1,x0:x1] = tile
        counts = np.bincount(values.ravel(), minlength=3)
        if not counts[1] or not counts[2]:
            raise ValueError("DLT fallback must contain actual broadleaf and conifer classes")
        with rasterio.open(raw, "w", driver="GTiff", width=width, height=height,
                           count=1, dtype="uint8", crs="EPSG:3857",
                           transform=from_origin(left, top, STEP, STEP), nodata=0,
                           tiled=True, compress="DEFLATE") as out:
            out.write(values, 1)
            out.update_tags(SOURCE="Copernicus CLMS / EEA DLT 2018",
                            DOI="10.2909/7b28d3c1-b363-4579-9141-bdd09d073fd8",
                            RESAMPLING="nearest; 100 m projected step")
        rio_copy(raw, tmp, driver="COG", compress="DEFLATE", overview_resampling="NEAREST")
        with rasterio.open(tmp) as validation:
            if validation.shape != values.shape or not np.array_equal(validation.read(1), values):
                raise ValueError("DLT fallback validation failed")
        tmp.replace(final)
        print(f"Staged DLT 2018 fallback: {width}x{height}, class counts {counts.tolist()}, {final.stat().st_size} bytes", flush=True)
    except Exception as exc:
        print(f"::warning::DLT 2018 optional fallback unavailable: {exc}", flush=True)
    finally:
        raw.unlink(missing_ok=True)
        tmp.unlink(missing_ok=True)
