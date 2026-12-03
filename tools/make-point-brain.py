"""Reduce the Sketchfab "Brain Point Cloud" (CC BY 4.0, by Terrie) to a web-sized GLB.

    python3 tools/make-point-brain.py path/to/brain_point_cloud.glb assets/models/brain-points.glb [points]

- bakes the model's node transform into the points
- drops the faint fringe points (alpha < 0.2)
- keeps the outer shell only and generates gyri/sulci on it (the scan itself has no usable fold detail), with lighting normals
- writes the points in random order, so the site can draw only the first part of the list on phones
Requires numpy and scipy.
"""
import json, os, struct, sys
import numpy as np

src, dst = sys.argv[1], sys.argv[2]
keep = int(sys.argv[3]) if len(sys.argv) > 3 else 260000
YLIFT = float(os.environ.get('YLIFT', 0.12)); RELIEF = float(os.environ.get('RELIEF', 4.5)); THIN = float(os.environ.get('THIN', 0.5))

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
P = P[mask]

# --- Anatomy -----------------------------------------------------------------------------------------------
# The scan has no usable fold detail (its colours are MRI slice bands and its surface is smooth), so the scan
# supplies the outline, lobes and cerebellum, and an anatomical fold template (tools/fold-template.npz, exported from
# the site's procedural cerebrum, which has the longitudinal fissure, Sylvian fissure, central sulcus and winding
# gyri) is mapped onto the scan's outer shell. Each point gets a groove value, a lighting normal and a depth.
from scipy import ndimage
from scipy.spatial import cKDTree
mid = np.median(P[:, 2])
side = np.abs(P[:, 2] - mid) > 0.03
ev = 0.0016
org = P.min(0) - 6 * ev
eijk = np.floor((P - org) / ev).astype(int)
eg = np.zeros(eijk.max(0) + 7, dtype=bool)
eg[tuple(eijk.T)] = True
eg = ndimage.binary_fill_holes(ndimage.binary_closing(eg, iterations=2))
env = ndimage.distance_transform_edt(eg) * ev
sd = env[tuple(eijk.T)]
shell = (sd < 0.010) & side
print(f"shell points: {shell.sum():,} of {len(P):,}")
sm = ndimage.gaussian_filter(env, 2.5)
gx, gy, gz = np.gradient(sm)
q = eijk[shell].T
N0 = -np.stack([gx[tuple(q)], gy[tuple(q)], gz[tuple(q)]], 1)
N0 /= np.maximum(np.linalg.norm(N0, axis=1, keepdims=True), 1e-9)
Ps = P[shell]

T = np.load(os.path.join(os.path.dirname(os.path.abspath(__file__)), "fold-template.npz"))
Tp = T["pos"].astype(np.float32); Tn = T["nrm"].astype(np.float32) / 127; Tg = T["groove"].astype(np.float32) / 255
segW, segH = (int(v) for v in T["grid"])
# relief normal = template normal minus its own smoothed normal (what the folds add on top of the overall shape)
Tn_s = np.stack([ndimage.gaussian_filter(Tn.reshape(segH + 1, segW + 1, 3)[..., i], 7, mode=("nearest", "wrap")) for i in range(3)], -1).reshape(-1, 3)
relief = Tn - Tn_s
Tg_s = ndimage.gaussian_filter(Tg.reshape(segH + 1, segW + 1), 1.0, mode=("nearest", "wrap")).reshape(-1)

# Fit the template's bounding box to the scan's (cerebrum only: the scan's lowest points are the cerebellum)
lo_t, hi_t = np.percentile(Tp, 0.2, axis=0), np.percentile(Tp, 99.8, axis=0)
lo_s, hi_s = np.percentile(Ps, 0.5, axis=0), np.percentile(Ps, 99.5, axis=0)
lo_s[1] = lo_s[1] + YLIFT * (hi_s[1] - lo_s[1])          # the scan's bottom edge includes the cerebellum
sc = (hi_s - lo_s) / (hi_t - lo_t)
Pt = (Tp - lo_t) * sc + lo_s                                # template placed in the scan's coordinates
tree = cKDTree(Pt)
dd, nn = tree.query(Ps, k=5)
w = 1 / (dd + 1e-4); w /= w.sum(1, keepdims=True)
h = (Tg_s[nn] * w).sum(1)                                   # groove value 0..1
rel = (relief[nn] * w[..., None]).sum(1)
rel = rel * np.array([1, 1, 1], dtype=np.float32)
print("template match distance (median, 95th):", np.median(dd[:, 0]).round(4), np.percentile(dd[:, 0], 95).round(4))

DEPTH = 0.0035
N = N0 + RELIEF * rel
N /= np.linalg.norm(N, axis=1, keepdims=True)
Ps = Ps - N0 * (DEPTH * h[:, None])                        # grooves sit below the ridges

# Density follows the folds: grooves are thinned out, ridges keep every point
rng = np.random.default_rng(7)
keep_p = 1.0 - THIN * np.clip(h * 1.15, 0, 1)
sel = np.flatnonzero(rng.random(len(Ps)) < keep_p)
sel = rng.permutation(sel)[:keep]                           # random order: phones can draw just the first part
P = Ps[sel]; N = N[sel]; cav = h[sel]
P = P + rng.uniform(-0.00015, 0.00015, P.shape)
P = P.astype("<f4")
Nb = np.zeros((len(P), 4), dtype=np.int8); Nb[:, :3] = np.clip(np.round(N * 127), -127, 127)
rgba = np.zeros((len(P), 4)); rgba[:, 0] = cav; rgba[:, 3] = 1
C = np.clip(rgba * 255 + 0.5, 0, 255).astype("u1")

pos_b, col_b, nrm_b = P.tobytes(), C.tobytes(), Nb.tobytes()
js = {
    "asset": {"version": "2.0", "generator": "tools/make-point-brain.py",
              "extras": {"title": "Brain Point Cloud (reduced, lit)", "author": "Terrie (https://sketchfab.com/terrielsimmons)",
                         "license": "CC-BY-4.0", "source": "https://sketchfab.com/3d-models/brain-point-cloud-c427ea0aee214141a78eba37bf9b76bb",
                         "changes": "Outer shell only; points reduced and re-ordered; gyri/sulci generated, normals added; transform baked in."}},
    "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0}],
    "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "COLOR_0": 1, "NORMAL": 2}, "mode": 0}]}],
    "accessors": [
        {"bufferView": 0, "componentType": 5126, "count": len(P), "type": "VEC3", "min": P.min(0).tolist(), "max": P.max(0).tolist()},
        {"bufferView": 1, "componentType": 5121, "normalized": True, "count": len(P), "type": "VEC4"},
        {"bufferView": 2, "componentType": 5120, "normalized": True, "count": len(P), "type": "VEC3"}],
    "bufferViews": [{"buffer": 0, "byteOffset": 0, "byteLength": len(pos_b), "target": 34962},
                    {"buffer": 0, "byteOffset": len(pos_b), "byteLength": len(col_b), "target": 34962},
                    {"buffer": 0, "byteOffset": len(pos_b) + len(col_b), "byteLength": len(nrm_b), "byteStride": 4, "target": 34962}],
    "buffers": [{"byteLength": len(pos_b) + len(col_b) + len(nrm_b)}],
}
jb = json.dumps(js, separators=(",", ":")).encode(); jb += b" " * (-len(jb) % 4)
bb = pos_b + col_b + nrm_b; bb += b"\0" * (-len(bb) % 4)
total = 12 + 8 + len(jb) + 8 + len(bb)
open(dst, "wb").write(b"glTF" + struct.pack("<II", 2, total) + struct.pack("<I", len(jb)) + b"JSON" + jb + struct.pack("<I", len(bb)) + b"BIN\0" + bb)
print(f"wrote {dst}: {len(P):,} points, {total/1e6:.1f} MB")
