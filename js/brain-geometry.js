// Anatomical brain, generated in code (no model file, no license to track).
//
// What it contains (all in one coordinate system, +x toward the back of the head,
// -x toward the forehead, +y up, z left/right):
//   - cerebrum: two hemispheres with a longitudinal fissure, a Sylvian fissure that
//     separates the temporal lobe, a central sulcus, and meandering gyri/sulci
//   - cerebellum with fine folia, tucked under the occipital lobe
//   - brainstem
//   - gold fibres below the brainstem, and small gold nodes on the cortex
//
// The sulci are baked into an `aGroove` vertex attribute, which the shader uses to
// draw gold veins that follow the folds (like the supplied reference image).
import * as THREE from "three";
import { BRAIN_VERT, BRAIN_FRAG, FIBRE_VERT, FIBRE_FRAG, NODE_VERT, NODE_FRAG } from "./brain-shaders.js?v=14";

/* Palette (display values). Sampled from the SLSU seal blue family plus the warm gold. */
export const PALETTE = {
  deep: 0x0a1f45,   // glass core
  blue: 0x2f6cb3,   // lit glass
  sky: 0x7db4ea,    // rim light
  gold: 0xe0b45c,   // veins, nodes, fibres
};

/* Quality presets. segments = [around, down] of the cerebrum mesh. */
export const QUALITY = {
  desktop: { cerebrum: [360, 270], cerebellum: [190, 140], nodes: 90, fibres: 18, pixelRatio: 2 },
  mobile:  { cerebrum: [230, 172], cerebellum: [120, 90],  nodes: 48, fibres: 10, pixelRatio: 1.5 },
};

/* Where the camera should look. Used by the live scene and by the still renders. */
export const FRAME = { fov: 28, width: 2.3, height: 2.3, centerY: -0.3 };
export function fitCamera(camera, aspect) {
  const t = Math.tan(THREE.MathUtils.degToRad(FRAME.fov / 2));
  const dist = Math.max(FRAME.width / 2 / (t * aspect), FRAME.height / 2 / t);
  camera.fov = FRAME.fov;
  camera.aspect = aspect;
  camera.position.set(0, FRAME.centerY, dist);
  camera.lookAt(0, FRAME.centerY, 0);
  camera.updateProjectionMatrix();
}

/* ---- Noise ------------------------------------------------------------------ */
export function mulberry32(seed) {
  return function () {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Compact 3D simplex noise (after Stefan Gustavson, public domain)
function createNoise(seed) {
  const rand = mulberry32(seed);
  const p = new Uint8Array(256).map((_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  const perm = new Uint8Array(512), perm12 = new Uint8Array(512);
  for (let i = 0; i < 512; i++) { perm[i] = p[i & 255]; perm12[i] = perm[i] % 12; }
  const g = [1,1,0,-1,1,0,1,-1,0,-1,-1,0, 1,0,1,-1,0,1,1,0,-1,-1,0,-1, 0,1,1,0,-1,1,0,1,-1,0,-1,-1];
  const F3 = 1 / 3, G3 = 1 / 6;
  return function noise(x, y, z) {
    const s = (x + y + z) * F3;
    const i = Math.floor(x + s), j = Math.floor(y + s), k = Math.floor(z + s);
    const t = (i + j + k) * G3;
    const x0 = x - (i - t), y0 = y - (j - t), z0 = z - (k - t);
    let i1, j1, k1, i2, j2, k2;
    if (x0 >= y0) {
      if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
      else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; }
      else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
    } else if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; }
    else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; }
    else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
    const x1 = x0 - i1 + G3, y1 = y0 - j1 + G3, z1 = z0 - k1 + G3;
    const x2 = x0 - i2 + 2 * G3, y2 = y0 - j2 + 2 * G3, z2 = z0 - k2 + 2 * G3;
    const x3 = x0 - 1 + 3 * G3, y3 = y0 - 1 + 3 * G3, z3 = z0 - 1 + 3 * G3;
    const ii = i & 255, jj = j & 255, kk = k & 255;
    const corner = (xx, yy, zz, gi) => {
      let tt = 0.6 - xx * xx - yy * yy - zz * zz;
      if (tt < 0) return 0;
      tt *= tt;
      gi *= 3;
      return tt * tt * (g[gi] * xx + g[gi + 1] * yy + g[gi + 2] * zz);
    };
    return 32 * (
      corner(x0, y0, z0, perm12[ii + perm[jj + perm[kk]]]) +
      corner(x1, y1, z1, perm12[ii + i1 + perm[jj + j1 + perm[kk + k1]]]) +
      corner(x2, y2, z2, perm12[ii + i2 + perm[jj + j2 + perm[kk + k2]]]) +
      corner(x3, y3, z3, perm12[ii + 1 + perm[jj + 1 + perm[kk + 1]]])
    );
  };
}

const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };
const gauss = (x, w) => Math.exp(-(x * x) / (w * w));

/* ---- Surfaces ---------------------------------------------------------------
   Each surface function takes a unit direction and writes into `R`:
   the 3D point plus the baked groove / gate values. */
const R = { x: 0, y: 0, z: 0, groove: 0, gate: 0 };

function cerebrumSurface(noise) {
  return function (dir) {
    const az = Math.abs(dir.z);
    const lateral = smooth(0.25, 0.7, az);              // 0 at the midline, 1 on the side of the hemisphere

    // 1. Overall proportions: tall at the parietal region, lower in the front, tapering at the back
    let x = dir.x;
    let y = dir.y * 0.68 * (1 + 0.07 * gauss(dir.x - 0.1, 0.5) - 0.1 * smooth(0.3, 1, dir.x) - 0.08 * smooth(-0.3, -1, dir.x));
    let z = dir.z * 0.56 * (0.86 + 0.14 * smooth(-0.9, 0.2, dir.x));   // forehead is narrower

    // 2. Underside: flatter, with the temporal lobe bulging down on the side and a concave midline base
    if (dir.y < 0) {
      const low = smooth(0, -0.7, dir.y);
      y *= 1 - 0.4 * low;
      y -= 0.2 * gauss(dir.x + 0.22, 0.45) * lateral * low;          // temporal lobe
      y += 0.1 * (1 - smooth(0.1, 0.5, az)) * low;                    // base is concave at the midline
      x -= 0.05 * gauss(dir.x + 0.5, 0.3) * lateral * low;            // temporal pole points forward
    }

    // 3. Large anatomical landmarks (deep grooves)
    let r = 1;
    const fissure = gauss(dir.z, 0.05) * smooth(-0.55, 0.05, dir.y);                         // longitudinal fissure
    const yc = -0.16 + 0.3 * (dir.x + 0.35) + 0.05 * noise(dir.x * 3.2, 4.1, az * 2);                                                 // Sylvian fissure
    const sylvian = gauss(dir.y - yc, 0.032) * smooth(-0.6, -0.3, dir.x) * (1 - smooth(0.5, 0.78, dir.x)) * lateral;
    const xc = 0.04 + 0.55 * (dir.y - 0.9);                                                  // central sulcus
    const central = gauss(dir.x - xc, 0.03) * smooth(0.12, 0.4, dir.y) * (1 - 0.5 * (1 - lateral));
    r -= 0.1 * fissure + 0.075 * sylvian + 0.045 * central;

    // 4. Gyri and sulci: ridged noise whose grooves wander like real folds (domain-warped)
    const px = x * 1.0, py = y * 1.0, pz = az * 0.56;
    const wx = noise(px * 1.3 + 11, py * 1.3, pz * 1.3);
    const wy = noise(px * 1.3, py * 1.3 + 23, pz * 1.3);
    const wz = noise(px * 1.3, py * 1.3, pz * 1.3 + 37);
    const qx = px + 0.24 * wx, qy = py + 0.24 * wy, qz = pz + 0.24 * wz;
    const n1 = noise(qx * 3.3, qy * 3.3, qz * 3.3);
    const n2 = noise(qx * 6.6 + 5.5, qy * 6.6, qz * 6.6);
    const g1 = Math.exp(-(n1 * n1) / (0.17 * 0.17));              // smooth-bottomed grooves (no sharp creases)
    const g2 = Math.exp(-(n2 * n2) / (0.2 * 0.2));
    const foldScale = 1 - 0.55 * smooth(-0.35, -0.9, dir.y);       // calmer on the underside
    r -= (0.05 * g1 + 0.012 * g2 * (1 - g1)) * foldScale;
    r += 0.03 * noise(px * 0.8, py * 0.8 + 2, pz * 0.8);           // slow lumpiness

    R.x = x * r; R.y = y * r; R.z = z * r;
    const folds = Math.min(1, g1 + 0.35 * g2 * (1 - g1)) * foldScale;
    R.groove = Math.min(1, Math.max(folds * 0.9, sylvian * 0.7, central * 0.8, fissure * 0.5));
    R.gate = smooth(-0.1, 0.35, noise(px * 1.1 + 90, py * 1.1, pz * 1.1));
    return R;
  };
}

const CB = { x: 0.54, y: -0.4, sx: 0.34, sy: 0.2, sz: 0.4 };
function cerebellumSurface(noise) {
  return function (dir) {
    let y = dir.y * CB.sy;
    if (dir.y > 0) y *= 0.8;                                       // top is tucked under the occipital lobe
    const x = CB.x + dir.x * CB.sx, z = dir.z * CB.sz;
    const vermis = gauss(dir.z, 0.06);                              // midline groove between the two lobes
    // Folia: fine parallel ridges that wobble slightly
    const t = y * 135 + 2.2 * noise(x * 3, y * 3, Math.abs(z) * 3);
    const ridge = Math.abs(Math.sin(t));
    const groove = Math.exp(-(ridge * ridge) / (0.3 * 0.3));
    const r = 1 - 0.035 * groove - 0.05 * vermis;
    R.x = CB.x + dir.x * CB.sx * r; R.y = CB.y + y * r; R.z = z * r;
    R.groove = Math.min(1, groove * 0.85 + vermis * 0.3);
    R.gate = 0;
    return R;
  };
}

/* ---- Geometry builders --------------------------------------------------------- */
// A sphere whose every vertex is moved by `fn`; normals come from the surface itself
// (not from triangles) so there are no seams and the folds shade crisply.
function buildSurfaceGeometry(fn, segW, segH, eps) {
  const geo = new THREE.SphereGeometry(1, segW, segH);
  const pos = geo.attributes.position;
  const n = pos.count;
  const normals = new Float32Array(n * 3), groove = new Float32Array(n), gate = new Float32Array(n);
  const dir = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), d1 = new THREE.Vector3(), nn = new THREE.Vector3();
  const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    dir.fromBufferAttribute(pos, i).normalize();
    fn(dir); a.set(R.x, R.y, R.z); groove[i] = R.groove; gate[i] = R.gate;
    pos.setXYZ(i, a.x, a.y, a.z);
    t1.crossVectors(dir, Math.abs(dir.y) > 0.99 ? X : Y).normalize();
    t2.crossVectors(dir, t1).normalize();
    fn(d1.copy(dir).addScaledVector(t1, eps).normalize()); b.set(R.x, R.y, R.z);
    fn(d1.copy(dir).addScaledVector(t2, eps).normalize()); c.set(R.x, R.y, R.z);
    nn.crossVectors(b.sub(a), c.sub(a)).normalize();
    if (nn.dot(dir) < 0) nn.negate();
    normals[i * 3] = nn.x; normals[i * 3 + 1] = nn.y; normals[i * 3 + 2] = nn.z;
  }
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setAttribute("aGroove", new THREE.BufferAttribute(groove, 1));
  geo.setAttribute("aGate", new THREE.BufferAttribute(gate, 1));
  pos.needsUpdate = true;
  geo.computeBoundingSphere();
  return geo;
}

// Brainstem: a tapered tube that leans backward as it descends
function buildBrainstem() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.1, -0.22, 0), new THREE.Vector3(0.15, -0.42, 0),
    new THREE.Vector3(0.22, -0.6, 0), new THREE.Vector3(0.3, -0.76, 0),
  ]);
  const tubular = 28, radial = 20;
  const geo = new THREE.TubeGeometry(curve, tubular, 1, radial, false);
  const pos = geo.attributes.position;
  const c = new THREE.Vector3(), v = new THREE.Vector3();
  const rows = tubular + 1, cols = radial + 1;
  for (let i = 0; i < rows; i++) {
    const t = i / tubular;
    curve.getPointAt(t, c);
    const radius = 0.105 - 0.04 * t + 0.018 * Math.sin(t * Math.PI);
    for (let j = 0; j < cols; j++) {
      const k = i * cols + j;
      v.fromBufferAttribute(pos, k).sub(c).multiplyScalar(radius).add(c);
      pos.setXYZ(k, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  const n = pos.count;
  geo.setAttribute("aGroove", new THREE.BufferAttribute(new Float32Array(n).fill(0.12), 1));
  geo.setAttribute("aGate", new THREE.BufferAttribute(new Float32Array(n), 1));
  return geo;
}

// Gold fibres hanging below the brainstem (long thin strands that fan out and curl)
function buildFibres(count, rand) {
  const pos = [], tt = [], ph = [];
  const SEG = 26;
  for (let f = 0; f < count; f++) {
    const sx = 0.3 + (rand() - 0.5) * 0.1, sz = (rand() - 0.5) * 0.1;
    const len = 0.34 + rand() * 0.3;
    const spread = (rand() - 0.5) * 0.55, spreadZ = (rand() - 0.5) * 0.4;
    const curl = (rand() - 0.5) * 0.3;
    const pts = [
      new THREE.Vector3(sx, -0.76, sz),
      new THREE.Vector3(sx + spread * 0.2, -0.76 - len * 0.35, sz + spreadZ * 0.2),
      new THREE.Vector3(sx + spread * 0.7 + curl * 0.3, -0.76 - len * 0.7, sz + spreadZ * 0.7),
      new THREE.Vector3(sx + spread + curl, -0.76 - len, sz + spreadZ),
    ];
    const curve = new THREE.CatmullRomCurve3(pts);
    const phase = rand();
    const p = new THREE.Vector3(), q = new THREE.Vector3();
    for (let s = 0; s < SEG; s++) {
      curve.getPoint(s / SEG, p); curve.getPoint((s + 1) / SEG, q);
      pos.push(p.x, p.y, p.z, q.x, q.y, q.z);
      tt.push(s / SEG, (s + 1) / SEG); ph.push(phase, phase);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("aT", new THREE.Float32BufferAttribute(tt, 1));
  geo.setAttribute("aPhase", new THREE.Float32BufferAttribute(ph, 1));
  return geo;
}

// Gold nodes on the crowns of the cortex: sampled from deep-groove vertices of the cerebrum mesh
function buildNodes(cerebrumGeo, count, rand) {
  const pos = cerebrumGeo.attributes.position, nor = cerebrumGeo.attributes.normal, gr = cerebrumGeo.attributes.aGroove;
  const P = [], N = [], S = [], PH = [];
  let tries = 0;
  while (P.length / 3 < count && tries++ < count * 60) {
    const i = Math.floor(rand() * pos.count);
    if (gr.getX(i) < 0.75) continue;
    const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
    P.push(pos.getX(i) + nx * 0.006, pos.getY(i) + ny * 0.006, pos.getZ(i) + nz * 0.006);
    N.push(nx, ny, nz);
    S.push(rand() < 0.2 ? 8 + rand() * 4 : 4 + rand() * 3);
    PH.push(rand());
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
  geo.setAttribute("aNormal", new THREE.Float32BufferAttribute(N, 3));
  geo.setAttribute("aSize", new THREE.Float32BufferAttribute(S, 1));
  geo.setAttribute("aPhase", new THREE.Float32BufferAttribute(PH, 1));
  return geo;
}

/* Shared uniforms and glass materials (used by the procedural brain and by a loaded .glb model) */
export function createUniforms() {
  const color = (hex) => ({ value: new THREE.Color(hex) });
  return {
    uTime: { value: 0 }, uMotion: { value: 1 }, uProx: { value: 0 }, uRipple: { value: 0 },
    uHit: { value: new THREE.Vector3(0, 0, 1) }, uCursorDir: { value: new THREE.Vector3(0, 0.2, 1) },
    uDeep: color(PALETTE.deep), uBlue: color(PALETTE.blue), uSky: color(PALETTE.sky), uGold: color(PALETTE.gold),
    uScale: { value: 1 }, uPixelRatio: { value: 1 },
    uPxPerUnit: { value: 300 }, uDist: { value: 4.6 }, uPtSize: { value: 0.0105 },   // point-cloud brain
    uDeriv: { value: 0 }, uDerivScale: { value: 1 },   // loaded models: derive veins from surface curvature
  };
}
export function createBodyMaterials(uniforms) {
  const make = (back) => new THREE.ShaderMaterial({
    vertexShader: BRAIN_VERT, fragmentShader: BRAIN_FRAG, transparent: true, depthWrite: false,
    side: back ? THREE.BackSide : THREE.FrontSide,
    uniforms: { ...uniforms, uBack: { value: back ? 1 : 0 } },
  });
  return { backMat: make(true), frontMat: make(false) };
}

/* ---- Public: build the whole brain ---------------------------------------------- */
export function buildBrain(quality) {
  const noise = createNoise(7);
  const rand = mulberry32(21);

  const cerebrumGeo = buildSurfaceGeometry(cerebrumSurface(noise), quality.cerebrum[0], quality.cerebrum[1], 0.004);
  const cerebellumGeo = buildSurfaceGeometry(cerebellumSurface(noise), quality.cerebellum[0], quality.cerebellum[1], 0.004);
  const brainstemGeo = buildBrainstem();
  const fibreGeo = buildFibres(quality.fibres, rand);
  const nodeGeo = buildNodes(cerebrumGeo, quality.nodes, rand);

  const uniforms = createUniforms();
  const { backMat, frontMat } = createBodyMaterials(uniforms);
  const fibreMat = new THREE.ShaderMaterial({
    vertexShader: FIBRE_VERT, fragmentShader: FIBRE_FRAG, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, uniforms,
  });
  const nodeMat = new THREE.ShaderMaterial({
    vertexShader: NODE_VERT, fragmentShader: NODE_FRAG, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, uniforms,
  });

  const group = new THREE.Group();
  const bodies = [cerebrumGeo, cerebellumGeo, brainstemGeo];
  bodies.forEach((g) => {                       // back faces first, so the far wall of the glass shows through
    const m = new THREE.Mesh(g, backMat); m.renderOrder = 0; group.add(m);
  });
  bodies.forEach((g) => {
    const m = new THREE.Mesh(g, frontMat); m.renderOrder = 1; group.add(m);
  });
  const fibres = new THREE.LineSegments(fibreGeo, fibreMat); fibres.renderOrder = 2; group.add(fibres);
  const nodes = new THREE.Points(nodeGeo, nodeMat); nodes.renderOrder = 3; group.add(nodes);

  return {
    group, uniforms,
    // Rough bounds used for the cursor's "where on the brain am I pointing" test
    hitSphere: new THREE.Sphere(new THREE.Vector3(0.08, -0.12, 0), 1.0),
    dispose() {
      [cerebrumGeo, cerebellumGeo, brainstemGeo, fibreGeo, nodeGeo].forEach((g) => g.dispose());
      [backMat, frontMat, fibreMat, nodeMat].forEach((m) => m.dispose());
    },
  };
}
