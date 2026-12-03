// Loads your own brain model (.glb / .gltf) and dresses it in the same glass look as the built-in brain.
// The model's own materials and textures are ignored on purpose, so any brain model ends up matching the site.
// Settings live in js/config.js (MODEL_URL, MODEL_ROTATION, MODEL_FLIP, MODEL_DERIV_SCALE).
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { createUniforms, createBodyMaterials, FRAME } from "./brain-geometry.js?v=14";
import { CLOUD_VERT, CLOUD_FRAG } from "./brain-shaders.js?v=14";

const TARGET_LENGTH = 2.0;   // the longest side of the brain is scaled to this many scene units

export async function loadBrainModel(url, opts = {}) {
  const { rotation = [0, 0, 0], flip = false, derivScale = 1, onProgress, lightOnPhones = false } = opts;

  const loader = new GLTFLoader();
  const draco = new DRACOLoader();
  draco.setDecoderPath(new URL("../assets/vendor/three/addons/libs/draco/gltf/", import.meta.url).href);
  loader.setDRACOLoader(draco);
  loader.setMeshoptDecoder(MeshoptDecoder);
  let gltf;
  try { gltf = await loader.loadAsync(url, onProgress); }
  catch (e) { draco.dispose(); throw new Error(`Could not load "${url}" (${e?.message || e}). Check the file name and path, and that you opened the site from a local server.`); }
  draco.dispose();

  // 1. Put every mesh into one pivot, with all transforms baked into the vertices
  const root = gltf.scene;
  root.updateMatrixWorld(true);
  const pivot = new THREE.Group();
  const meshGeos = [], pointGeos = [];
  root.traverse((o) => {
    if (!o.isMesh && !o.isPoints) return;
    const g = o.geometry.clone();
    if (o.isPoints && g.attributes.normal && g.attributes.normal.isInterleavedBufferAttribute) {   // packed 8-bit normals -> plain floats
      const na = g.attributes.normal, nf = new Float32Array(na.count * 3);
      for (let i = 0; i < na.count; i++) { nf[i * 3] = na.getX(i); nf[i * 3 + 1] = na.getY(i); nf[i * 3 + 2] = na.getZ(i); }
      g.setAttribute("normal", new THREE.BufferAttribute(nf, 3));
    }
    g.applyMatrix4(o.matrixWorld);
    if (o.isPoints) {
      // Scan data: red = how deep this point sits in a groove (0 = crest of a gyrus, 1 = bottom of a sulcus); normals light the folds
      const c = g.attributes.color, n = g.attributes.position.count;
      const warm = new Float32Array(n), dens = new Float32Array(n), seed = new Float32Array(n), groove = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        groove[i] = c ? c.getX(i) : 0;
        dens[i] = 1;
        seed[i] = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      }
      ["color", "uv"].forEach((a) => g.deleteAttribute(a));
      if (!g.attributes.normal) g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.577), 3));
      g.setAttribute("aWarm", new THREE.BufferAttribute(warm, 1));
      g.setAttribute("aGroove", new THREE.BufferAttribute(groove, 1));
      g.setAttribute("aDens", new THREE.BufferAttribute(dens, 1));
      g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
      pointGeos.push(g);
    } else {
      if (!g.attributes.normal) g.computeVertexNormals();
      ["uv", "uv1", "color", "tangent"].forEach((a) => g.deleteAttribute(a));   // not needed, saves memory
      meshGeos.push(g);
    }
  });
  root.traverse((o) => { if (o.isMesh || o.isPoints) o.geometry.dispose(); });
  const isCloud = meshGeos.length === 0 && pointGeos.length > 0;
  const geometries = isCloud ? pointGeos : meshGeos;
  if (!geometries.length) throw new Error("The model contains no meshes or points.");

  // 2. Orientation: longest axis becomes front-to-back (x). Then apply your own rotation.
  const orient = new THREE.Matrix4();
  const box0 = new THREE.Box3();
  geometries.forEach((g) => { g.computeBoundingBox(); box0.union(g.boundingBox); });
  const s0 = box0.getSize(new THREE.Vector3());
  if (s0.y >= s0.x && s0.y >= s0.z) orient.makeRotationZ(Math.PI / 2);
  else if (s0.z >= s0.x && s0.z >= s0.y) orient.makeRotationY(Math.PI / 2);
  const user = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(
    THREE.MathUtils.degToRad(rotation[0]), THREE.MathUtils.degToRad(rotation[1] + (flip ? 180 : 0)), THREE.MathUtils.degToRad(rotation[2])));
  const m = new THREE.Matrix4().multiplyMatrices(user, orient);
  geometries.forEach((g) => g.applyMatrix4(m));

  // 3. Center and scale into the same frame the built-in brain uses
  const box = new THREE.Box3();
  geometries.forEach((g) => { g.computeBoundingBox(); box.union(g.boundingBox); });
  const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
  const k = TARGET_LENGTH / Math.max(size.x, size.y, size.z);
  const place = new THREE.Matrix4().makeTranslation(0, FRAME.centerY, 0)
    .multiply(new THREE.Matrix4().makeScale(k, k, k))
    .multiply(new THREE.Matrix4().makeTranslation(-center.x, -center.y, -center.z));
  geometries.forEach((g) => { g.applyMatrix4(place); g.computeBoundingSphere(); });

  // 4a. Point cloud: soft additive points (cool blue cortex, gold deep tissue)
  if (isCloud) {
    const uniforms = createUniforms();
    const mat = new THREE.ShaderMaterial({
      vertexShader: CLOUD_VERT, fragmentShader: CLOUD_FRAG, uniforms,
      transparent: false, depthWrite: true, depthTest: true,
    });
    geometries.forEach((g) => {
      // The points are stored in random order, so drawing the first part gives an even, lighter cloud for phones
      if (lightOnPhones) { g.setDrawRange(0, Math.floor(g.attributes.position.count * 0.45)); uniforms.uPtSize.value *= 1.5; }
      const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pivot.add(pts);
    });
    const fb = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(0, FRAME.centerY, 0), size.clone().multiplyScalar(k));
    const sp = new THREE.Sphere(); fb.getBoundingSphere(sp);
    return {
      group: pivot, uniforms, hitSphere: sp, isModel: true, isCloud: true,
      pose: { baseYaw: 0.12, sweep: 0.36 },   // a smaller sweep keeps the side profile readable
      dispose() { geometries.forEach((g) => g.dispose()); mat.dispose(); },
    };
  }

  // 4b. Surface mesh: glass material, back faces first so the far wall shows through
  const uniforms = createUniforms();
  uniforms.uDeriv.value = 1;
  uniforms.uDerivScale.value = derivScale;
  const { backMat, frontMat } = createBodyMaterials(uniforms);
  geometries.forEach((g) => { const mesh = new THREE.Mesh(g, backMat); mesh.renderOrder = 0; mesh.frustumCulled = false; pivot.add(mesh); });
  geometries.forEach((g) => { const mesh = new THREE.Mesh(g, frontMat); mesh.renderOrder = 1; mesh.frustumCulled = false; pivot.add(mesh); });

  // Embedded animation (if the model has one)
  let mixer = null;
  if (gltf.animations?.length) { mixer = new THREE.AnimationMixer(root); gltf.animations.forEach((c) => mixer.clipAction(c).play()); }

  const finalBox = new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(0, FRAME.centerY, 0), size.clone().multiplyScalar(k));
  const sphere = new THREE.Sphere(); finalBox.getBoundingSphere(sphere);

  return {
    group: pivot, uniforms, hitSphere: sphere, isModel: true,
    tick: (dt) => mixer?.update(dt),
    dispose() { geometries.forEach((g) => g.dispose()); backMat.dispose(); frontMat.dispose(); },
  };
}
