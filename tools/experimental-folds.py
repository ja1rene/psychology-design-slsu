"""EXPERIMENT (not used by the site): adds procedural gyri/sulci to the scan. Result was too noisy with point sprites.
Reduce the Sketchfab "Brain Point Cloud" (CC BY 4.0, by Terrie) to a web-sized GLB.

    python3 tools/make-point-brain.py path/to/brain_point_cloud.glb assets/models/brain-points.glb [points]

- bakes the model's node transform into the points
- drops the faint fringe points (alpha < 0.2)
- measures how deep each surface point sits in a groove (sulcus) versus on a ridge (gyrus), stored in the green channel
- adds gyri and sulci procedurally (the scan's surface is smooth), keeps the shell plus a sample of deep points, in random order,
  so the site can draw only the first part of the list on phones
Requires numpy and scipy.
"""
import json, struct, sys
import numpy as np

src, dst = sys.argv[1], sys.argv[2]
keep = int(sys.argv[3]) if len(sys.argv) > 3 else 260000

d = open(src, "rb").read()
jl = struct.unpack("<I", d[12:16])[0]
j = json.loads(d[20:20 + jl])
off = 20 + jl
bl = struct.unpack("<I", d[off:off + 4])[0]
blob = d[off + 8:off + 8 + bl]

def read(acc_i, comps):
    a = j["accessors"][acc_i]; v = j["bufferViews"][a["bufferView"]]
    o = v.get("byteOffset", 0) + a.get("byteOffset", 0)
    return np.frombuffer(blob, dtype=np.float32, count=a["count"] * comps, offset=o).reshape(-1, comps)

P, C = [], []
for m in j["meshes"]:
    at = m["primitives"][0]["attributes"]
    P.append(read(at["POSITION"], 3)); C.append(read(at["COLOR_0"], 4))
P = np.vstack(P); C = np.vstack(C)

# Node transform of this particular file: uniform scale 0.0016366 and a half turn about x (y and z negated)
P = P * 0.0016365832416340709 * np.array([1, -1, -1], dtype=np.float32)

mask = C[:, 3] > 0.2
P, C = P[mask], C[mask]

# NOTE: this scan has a smooth outer surface (about 1 mm sampling, folds not resolved), so the gyri and sulci
# are added procedurally: a meandering network of grooves is evaluated on the scan's own surface, and each
# groove point is pushed slightly inward. The anatomy of the silhouette, lobes and cerebellum is the scan's.
from scipy import ndimage
mid = np.median(P[:, 2])
side = np.abs(P[:, 2] - mid) > 0.03          # drop the inner walls of the midline fissure: hidden anyway, and they stack up into bright streaks
ev = 0.0016
eijk = np.floor((P - P.min(0)) / ev).astype(int) + 3
eg = np.zeros(eijk.max(0) + 4, dtype=bool)
eg[tuple(eijk.T)] = True
eg = ndimage.binary_fill_holes(ndimage.binary_closing(eg, iterations=2))
env = ndimage.distance_transform_edt(eg) * ev          # distance (scan units) from the outside of the brain
sd = env[tuple(eijk.T)]
SHELL = 0.007
shell = sd < SHELL
warm = np.clip((sd - 0.004) / 0.04, 0, 1)              # deep tissue glows warm

# Surface direction: from the brain's centre, stretched to its proportions
c = (P.min(0) + P.max(0)) / 2; ax = (P.max(0) - P.min(0)) / 2
u = (P - c) / ax; nrm = u / np.linalg.norm(u, axis=1, keepdims=True)
nrm = nrm / ax; nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)

# Fold network: grooves lie where a smooth 3D noise field crosses zero, so they wind and branch like sulci
rg = np.random.default_rng(11)
def noise(p, cell, seed):
    g = np.random.default_rng(seed).normal(size=(48, 48, 48))
    q = (p - P.min(0)) / cell + 4
    return ndimage.map_coordinates(g, q.T, order=3, mode="wrap")
q = P + 0.006 * np.stack([noise(P, 0.05, 21), noise(P, 0.05, 22), noise(P, 0.05, 23)], 1)   # domain warp: no straight lines
n = noise(q, 0.0135, 5) + 0.4 * noise(q, 0.007, 6)
lines = np.exp(-(n / 0.26) ** 2)                       # 1 along the groove, 0 on the ridge
groove = np.clip(lines * shell, 0, 1)
print("shell points:", shell.sum(), "groove mean:", groove[shell].mean().round(3))

# Select: all shell points (they carry the folds) plus a lighter sample of deep points, random order
si = rg.permutation(np.flatnonzero(shell & side))[:200000]
di = rg.permutation(np.flatnonzero(~shell & side))[:max(keep - len(si), 0)]
idx = rg.permutation(np.concatenate([si, di]))[:keep]
P = P[idx] - nrm[idx] * (0.0045 * groove[idx, None])  # grooves sit below the ridges
groove = groove[idx]; warm = warm[idx]
P = P + rg.uniform(-0.0009, 0.0009, P.shape)           # break up the scan's regular lattice (it causes banding)
P = P.astype("<f4")
# Encode for the site: R = warm (deep tissue), G = groove (0 on a ridge, 1 in a sulcus), B = cool, A = constant
rgba = np.zeros((len(idx), 4))
rgba[:, 0] = warm; rgba[:, 1] = groove; rgba[:, 2] = 1 - warm; rgba[:, 3] = 0.6
C = np.clip(rgba * 255 + 0.5, 0, 255).astype("u1")

pos_b, col_b = P.tobytes(), C.tobytes()
js = {
    "asset": {"version": "2.0", "generator": "tools/make-point-brain.py",
              "extras": {"title": "Brain Point Cloud (reduced)", "author": "Terrie (https://sketchfab.com/terrielsimmons)",
                         "license": "CC-BY-4.0", "source": "https://sketchfab.com/3d-models/brain-point-cloud-c427ea0aee214141a78eba37bf9b76bb",
                         "changes": "Points reduced and re-ordered; transform baked in."}},
    "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0}],
    "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "COLOR_0": 1}, "mode": 0}]}],
    "accessors": [
        {"bufferView": 0, "componentType": 5126, "count": len(P), "type": "VEC3", "min": P.min(0).tolist(), "max": P.max(0).tolist()},
        {"bufferView": 1, "componentType": 5121, "normalized": True, "count": len(P), "type": "VEC4"}],
    "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": len(pos_b), "target": 34962},
                    {"buffer": 0, "byteOffset": len(pos_b), "byteLength": len(col_b), "target": 34962}],
    "buffers": [{"byteLength": len(pos_b) + len(col_b)}],
}
jb = json.dumps(js, separators=(",", ":")).encode(); jb += b" " * (-len(jb) % 4)
bb = pos_b + col_b; bb += b"\0" * (-len(bb) % 4)
total = 12 + 8 + len(jb) + 8 + len(bb)
open(dst, "wb").write(b"glTF" + struct.pack("<II", 2, total) + struct.pack("<I", len(jb)) + b"JSON" + jb + struct.pack("<I", len(bb)) + b"BIN\0" + bb)
print(f"wrote {dst}: {len(P):,} points, {total/1e6:.1f} MB")
