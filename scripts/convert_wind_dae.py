"""Convert the user-supplied SketchUp COLLADA tower and rotor into web meshes.
No geometry is invented; triangle indices, node transforms, and diffuse colors
are retained. The non-renderable SketchUp construction edges are omitted.
Usage: python scripts/convert_wind_dae.py Base_04.dae Blade_04.dae output.json.gz
"""
import gzip
import hashlib
import json
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
import numpy as np


def read_meshes(path):
    root = ET.parse(path).getroot()
    for element in root.iter():
        element.tag = element.tag.split("}")[-1]
    unit = float(root.find("asset/unit").get("meter"))
    assert root.findtext("asset/up_axis") == "Z_UP"
    geometries = {x.get("id"): x.find("mesh") for x in root.findall(".//geometry")}
    effects = {x.get("id"): x for x in root.findall(".//effect")}
    materials = {x.get("id"): effects[x.find("instance_effect").get("url")[1:]]
                 for x in root.findall(".//material")}
    result = []

    def walk(node, parent):
        matrix = node.findtext("matrix")
        transform = parent @ (np.array(list(map(float, matrix.split()))).reshape(4, 4)
                              if matrix else np.eye(4))
        for instance in node.findall("instance_geometry"):
            mesh = geometries[instance.get("url")[1:]]
            bindings = {binding.get("symbol"): binding.get("target")[1:]
                        for binding in instance.findall(".//instance_material")}
            for tri in mesh.findall("triangles"):
                inputs = tri.findall("input")
                stride = max(int(i.get("offset")) for i in inputs) + 1
                vertex = next(i for i in inputs if i.get("semantic") == "VERTEX")
                verts = mesh.find("vertices[@id='%s']" % vertex.get("source")[1:])
                pos_id = verts.find("input[@semantic='POSITION']").get("source")[1:]
                src = mesh.find("source[@id='%s']" % pos_id)
                xyz = np.array(list(map(float, src.findtext("float_array").split()))).reshape(-1, 3)
                xyz = (xyz @ transform[:3, :3].T + transform[:3, 3]) * unit
                idx = np.array(list(map(int, tri.findtext("p").split()))).reshape(-1, stride)[:, int(vertex.get("offset"))]
                assert idx.size == int(tri.get("count")) * 3 and idx.max() < len(xyz)
                color = materials[bindings[tri.get("material")]].findtext(".//diffuse/color") or "1 1 1 1"
                rgb = tuple(round(float(c)*255) for c in color.split()[:3])
                result.append((node.get("name"), rgb, xyz, idx))
        for child in node.findall("node"):
            walk(child, transform)
    for node in root.findall("./library_visual_scenes/visual_scene/node"):
        walk(node, np.eye(4))
    return result


def pack(meshes, shift):
    grouped = {}
    for _, rgb, xyz, idx in meshes:
        positions, indices = grouped.setdefault(rgb, ([], []))
        start = len(positions) // 3
        positions.extend(np.round(xyz + shift, 4).reshape(-1).tolist())
        indices.extend((idx + start).tolist())
    return [{"color": list(rgb), "positions": p, "indices": i}
            for rgb, (p, i) in grouped.items()]


base, blade, out = map(Path, sys.argv[1:])
bm, rm = read_meshes(base), read_meshes(blade)
tower = [m for m in bm if m[0] == "group_1"]
nacelle = [m for m in bm if m[0] == "group_0"]
assert len(tower) and len(nacelle) and len(tower)+len(nacelle)==len(bm)
txyz = np.vstack([m[2] for m in tower])
nxyz = np.vstack([m[2] for m in nacelle])
rxyz = np.vstack([m[2] for m in rm])
# The nacelle's front plane is at y=2.089m; its front face has a z range
# 98.164..102.073m. Blade_04 has its rotation centre at x=z=0, with
# the rear shaft end at y=-0.1m. Mate these planes rather than bounding-box centres.
front_y = nxyz[:, 1].max()
front = nxyz[np.isclose(nxyz[:, 1], front_y, atol=.005)]
hub = float((front[:, 2].min() + front[:, 2].max()) / 2)
center = (txyz.min(axis=0)+txyz.max(axis=0))/2
cx, cy = center[:2]
rotor_rd = float(2*np.linalg.norm(rxyz[:, [0,2]], axis=1).max())
assert 90 < hub < 110 and 90 < rotor_rd < 120
rotor_shift = np.array([-cx, front_y-rxyz[:,1].min()-cy, 0])
data = {
    "source": [{"file": p.name, "sha256": hashlib.sha256(p.read_bytes()).hexdigest()} for p in (base, blade)],
    "unit": "metre", "up_axis": "Z", "reference_hub_m": hub, "reference_rd_m": rotor_rd,
    "tower": pack(tower, np.array([-cx,-cy,0])),
    "nacelle": pack(nacelle, np.array([-cx,-cy,-hub])),
    "rotor": pack(rm, rotor_shift),
}
out.write_bytes(gzip.compress(json.dumps(data, separators=(",", ":"), allow_nan=False).encode(),mtime=0))
print("hub",hub,"RD",rotor_rd,"tower triangles",sum(len(m[3])//3 for m in tower),
      "nacelle triangles",sum(len(m[3])//3 for m in nacelle),
      "rotor triangles",sum(len(m[3])//3 for m in rm),"gzip bytes",out.stat().st_size)
