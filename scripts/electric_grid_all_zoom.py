"""Publish the original electrical line geometries as one all-zoom map source.

Individual supports, other obstacles and 3D geometry still use the original
viewport-local cell loader. Ids and raw line properties match obsDecode.
"""
from pathlib import Path
import argparse
import collections
import json

GRID_KINDS = {"line", "minor", "eso"}
HABITAT_COLOR = "#7cfc00"
HABITAT_EDGE = "#58c700"

def build_grid(source, output):
    source, output = Path(source), Path(output)
    idx = json.loads((source / "index.json").read_text(encoding="utf-8"))
    counts = collections.Counter()
    ids = set()
    features = []
    scale = idx["scale"]
    for ix, iy in idx["cells"]:
        cell = json.loads((source / f"c{ix}_{iy}.json").read_text(encoding="utf-8"))
        base = (ix * 64 + iy) * 100000
        for n, row in enumerate(cell.get("l", [])):
            k = idx["kinds"][row[0]]
            if k not in GRID_KINDS:
                continue
            raw = row[2]
            assert len(raw) >= 4 and len(raw) % 2 == 0, (ix, iy, n)
            x, y = raw[:2]
            coords = [[x / scale, y / scale]]
            for dx, dy in zip(raw[2::2], raw[3::2]):
                x, y = x + dx, y + dy
                coords.append([x / scale, y / scale])
            fid = base + n
            assert fid not in ids, fid
            assert all(-180 <= a <= 180 and -90 <= b <= 90 for a, b in coords)
            ids.add(fid)
            counts[k] += 1
            features.append({"type": "Feature", "id": fid,
                "geometry": {"type": "LineString", "coordinates": coords},
                "properties": {"k": k, "v": row[1] or 0,
                    "n": (row[3] if len(row) > 3 else "") or "",
                    "t": (row[4] if len(row) > 4 else "") or ""}})
    assert set(counts) == GRID_KINDS, counts
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps({"type": "FeatureCollection", "features": features},
        separators=(",", ":"), ensure_ascii=False), encoding="utf-8")
    print("Verified grid:", len(features), "lines", dict(counts), output.stat().st_size, "bytes")
    return counts

def replace_once(s, old, new):
    assert s.count(old) == 1, (old, s.count(old))
    return s.replace(old, new, 1)

def patch_grid(s):
    # Only the electrical line layers use the national source. Retain the
    # native ids, click metadata, point visibility limits and 3D renderer.
    s = replace_once(s,
        "var L = function(id, filter, paint, minz){ map.addLayer({id: id, type: 'line', source: 'wxobs', minzoom: minz || OBS_MINZ, filter: filter,",
        "var L = function(id, filter, paint, minz){ var grid = /^obs-(minor|eso|eso-case|line|line-case)$/.test(id); map.addLayer({id: id, type: 'line', source: grid ? 'wxobs-grid' : 'wxobs', minzoom: grid ? 0 : (minz || OBS_MINZ), filter: filter,")
    s = replace_once(s, "['wxobs', 'wxobs3d'].forEach(function(id)",
        "['wxobs', 'wxobs3d', 'wxobs-grid'].forEach(function(id)")
    s = replace_once(s, "    obsLayers(); OBS.shown = ''; OBS.shown3d = '';",
        """    if (!map.getSource('wxobs-grid')) map.addSource('wxobs-grid', {type:'geojson', data:'data/electric-grid.geojson?v=1', maxzoom:16,
      attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> · <a href="https://webapps.eso.bg/joining/public/map/" target="_blank" rel="noopener">ESO EAD</a>'});
    obsLayers(); OBS.shown = ''; OBS.shown3d = '';""")
    # Keep the original close-up symbology, but thin all electrical lines and
    # their casings at broad scales so the amount of data stays legible.
    s = replace_once(s,
        "var V = function(add){ var w = function(a, m, c){ return ['case', ['>=', ['get', 'v'], 300], a + add, ['>=', ['get', 'v'], 200], m + add, c + add]; };\n    return ['interpolate', ['linear'], ['zoom'], 11, w(2.2, 1.8, 1.4), 16, w(4.5, 3.6, 2.8)]; };",
        """var V = function(add){ var w = function(a, m, c, f){ return ['case', ['>=', ['get', 'v'], 300], a + add*f, ['>=', ['get', 'v'], 200], m + add*f, c + add*f]; };
    return ['interpolate', ['linear'], ['zoom'], 0, w(.45,.32,.22,.12), 6, w(.9,.65,.45,.25), 9, w(1.5,1.1,.8,.55), 11, w(2.2,1.8,1.4,1), 16, w(4.5,3.6,2.8,1)]; };""")
    s = replace_once(s, "'line-width': Z(0.7, 1.8), 'line-opacity': 0.9",
        "'line-width': ['interpolate',['linear'],['zoom'],0,.12,6,.28,9,.48,11,.7,16,1.8], 'line-opacity': 0.9")
    # Give the broad-scale line file its own loading/error tracking without
    # changing the state machine of the native detailed-cell loader.
    s = replace_once(s, "map.on('moveend', function(){ if (OBS.on) obsRefresh(); });",
        """map.on('moveend', function(){ if (OBS.on) obsRefresh(); });
var veGridPending=false, veGridFailed=false;
map.on('sourcedata',function(e){
  if(e.sourceId!=='wxobs-grid'||!e.isSourceLoaded||!OBS.on)return;
  if(veGridPending){veGridPending=false;obsBusy(-1);}
});
map.on('error',function(e){
  if(e.sourceId!=='wxobs-grid'||!OBS.on)return;
  veGridFailed=true;
  if(veGridPending){veGridPending=false;obsBusy(-1);}
  obsMsg();
});""")
    # Existing detailed requests may succeed after a grid-source failure.
    # Preserve the failure flag independently until toggled off/on.
    s = replace_once(s, "var on = !!(OBS.fail && OBS.on);",
        "var on = !!((OBS.fail || veGridFailed) && OBS.on);")
    s = replace_once(s, "window.wxSetObs = function(on){ OBS.on = on; OBS.fail = false; obsMsg();",
        "window.wxSetObs = function(on){ OBS.on = on; OBS.fail = false; veGridFailed=false; obsMsg();")
    s = replace_once(s, "if (!OBS.on){\n      OBS_IDS.slice().reverse()",
        "if (!OBS.on){\n      if(veGridPending){veGridPending=false;obsBusy(-1);}veGridFailed=false;\n      OBS_IDS.slice().reverse()")
    s = replace_once(s, "    if (!map.getSource('wxobs-grid')) map.addSource('wxobs-grid',",
        "    if (!map.getSource('wxobs-grid')) {veGridFailed=false;if(!veGridPending){veGridPending=true;obsBusy(1);}map.addSource('wxobs-grid',")
    s = replace_once(s, "ESO EAD</a>'});\n    obsLayers();", "ESO EAD</a>'});}\n    obsLayers();")
    return s

def patch_habitats(s):
    # NAT_COL/NAT_EDGE are also used by the independent protected-territory
    # layer; keep those constants intact and introduce habitat-only colors.
    s = replace_once(s, "NAT_EDGE = '#1b5e20', NAT_SEL",
        f"NAT_EDGE = '#1b5e20', NAT_HAB_COL = '{HABITAT_COLOR}', NAT_HAB_EDGE = '{HABITAT_EDGE}', NAT_SEL")
    s = replace_once(s, "'#1976d2', NAT_COL]", "'#1976d2', NAT_HAB_COL]")
    s = replace_once(s, "'#0d47a1', NAT_EDGE]", "'#0d47a1', NAT_HAB_EDGE]")
    # Exactly one of the opposite hatch strokes belongs to Natura, the
    # other belongs to protected territories (whose colors must not change).
    old = "x.strokeStyle = 'rgba(27,94,32,0.5)';"
    i = s.index("function natHatch(){")
    j = s.index("function natBirdHatch(){", i)
    nathatch = replace_once(s[i:j], old, "x.strokeStyle = 'rgba(124,252,0,0.72)';")
    s = s[:i] + nathatch + s[j:]
    s = replace_once(s, "window.wxNatColor = function(){ return NAT_COL; };",
        """window.wxNatColor = function(p){
  var birds=document.getElementById('veNatBirdsToggle');
  return p && (p.t==='A' || (p.t==='C' && (!birds || birds.checked))) ? '#1976d2' : NAT_HAB_COL;
};""")
    # The old hidden native legend and switch use the same changed colors.
    s = replace_once(s, "border:1px solid #1b5e20;background:repeating-linear-gradient(-45deg,transparent 0 4px,#2e7d32 4px 5px)",
        f"border:1px solid {HABITAT_EDGE};background:repeating-linear-gradient(-45deg,transparent 0 4px,{HABITAT_COLOR} 4px 5px)")
    s = replace_once(s, "#1565c0 50%,#2e7d32 50%", f"#1565c0 50%,{HABITAT_COLOR} 50%")
    return s

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--source", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--html", type=Path)
    args = parser.parse_args()
    build_grid(args.source, args.output)
    if args.html:
        s = args.html.read_text(encoding="utf-8")
        args.html.write_text(patch_habitats(patch_grid(s)), encoding="utf-8")

if __name__ == "__main__":
    main()
