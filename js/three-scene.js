// Hero 3D scene: the anatomical brain plus its idle and cursor-responsive behaviour.
// The brain itself is built in brain-geometry.js; this file owns the renderer, the
// animation loop and every interaction.
//
// Interaction layers (all smoothed with exponential damping, never snapped):
//   A. Idle ........ slow side-to-side sweep, gentle float, drifting highlights, quiet pulses in the veins.
//   B. Cursor ...... the brain leans toward the pointer; position shifts a little toward it.
//   C. Proximity ... when the pointer is near, the veins close to it brighten, a soft ring of gold
//                    travels outward along them, and a highlight leans toward the cursor.
//   D. Exit ........ everything eases back to idle (no abrupt change).
//   E. Touch ....... idle motion plus a light horizontal lean while a finger is on the brain;
//                    vertical swipes still scroll the page.
//   Reduced motion . one static frame, no loop, no pointer response, no pulses.
import * as THREE from "three";
import { buildBrain, QUALITY, fitCamera } from "./brain-geometry.js?v=14";
import { MODEL_URL, MODEL_ROTATION, MODEL_FLIP, MODEL_DERIV_SCALE, MODEL_ON_MOBILE } from "./config.js?v=14";

const CONFIG = {
  baseYaw: 0.22,         // start pose (also the pose of the static fallback image)
  sweep: 0.5,            // radians of idle side-to-side sweep (about 29 degrees each way)
  sweepSpeed: 0.26,      // radians/second of the sweep clock (period ~24 s)
  floatAmount: 0.035,    // idle vertical drift
  lean: { yaw: 0.34, pitch: 0.16, shift: 0.07 },
  proximity: { inner: 0.55, outer: 1.25 },   // pointer distance from brain center, in half-widths of the hero visual
  damping: { rotate: 2.6, shift: 2.2, proxIn: 4, proxOut: 1.5, light: 4 },
  staticYaw: 0.22,       // reduced-motion pose
};

const damp = (cur, target, lambda, dt) => cur + (target - cur) * (1 - Math.exp(-lambda * dt));
const smoothstep = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

export async function initHeroScene(host) {
  const mount = host.querySelector("[data-parallax]") ?? host;
  const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const small = window.matchMedia("(max-width: 700px)").matches;
  const quality = coarse || small ? QUALITY.mobile : QUALITY.desktop;
  let reduceMotion = reduceQuery.matches;

  // Renderer: throws if WebGL is unavailable (the caller keeps the static brain image)
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: !coarse, powerPreference: "high-performance", preserveDrawingBuffer: new URLSearchParams(location.search).has("debug") });
  let pixelRatio = Math.min(window.devicePixelRatio || 1, quality.pixelRatio);
  renderer.setPixelRatio(pixelRatio);
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.setAttribute("aria-hidden", "true");
  canvas.className = "hero-canvas";
  mount.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  // Your own model if one is configured (and allowed on this device); otherwise the built-in brain
  const debug = new URLSearchParams(location.search).has("debug");   // add ?debug to the address to see model status on screen
  let badge = null;
  const say = (text) => {
    console.info("[brain]", text);
    if (!debug) return;
    if (!badge) {
      badge = document.createElement("div");
      badge.style.cssText = "position:fixed;left:12px;bottom:12px;z-index:99;max-width:min(90vw,520px);padding:8px 12px;background:#000c;color:#fff;font:13px/1.4 system-ui;border-radius:6px";
      document.body.appendChild(badge);
    }
    badge.textContent = text;
  };
  let brain = null;
  if (MODEL_URL && (!(coarse || small) || MODEL_ON_MOBILE)) {
    try {
      const { loadBrainModel } = await import("./brain-model.js?v=14");
      say(`Loading ${MODEL_URL} ...`);
      brain = await loadBrainModel(MODEL_URL, {
        lightOnPhones: coarse || small,
        rotation: MODEL_ROTATION, flip: MODEL_FLIP, derivScale: MODEL_DERIV_SCALE,
        onProgress: (e) => e.total && say(`Loading ${MODEL_URL}: ${Math.round((e.loaded / e.total) * 100)}% of ${(e.total / 1e6).toFixed(1)} MB`),
      });
      say("Custom brain model loaded.");
    } catch (error) {
      console.warn("Custom brain model unavailable, using the built-in brain.", error);
      say(`Custom model failed: ${error.message}`);
      // Keep the static image (a render of the intended brain) rather than swapping to a different-looking brain
      renderer.dispose(); canvas.remove();
      throw error;
    }
  } else if (MODEL_URL) {
    say("Custom model skipped on this device (phones keep the built-in brain).");
  } else {
    say("MODEL_URL is empty in js/config.js, so the built-in brain is used.");
  }
  if (!brain) brain = buildBrain(quality);
  const { group, uniforms } = brain;
  scene.add(group);
  uniforms.uPixelRatio.value = pixelRatio;

  /* State ---------------------------------------------------------------- */
  const s = {
    t: reduceMotion ? 2.4 : 0,
    yawOff: 0, pitchOff: 0, shiftX: 0, shiftY: 0, prox: 0,
    targetYaw: 0, targetPitch: 0, targetShiftX: 0, targetShiftY: 0, targetProx: 0,
    pointerInside: false, ndcX: 0, ndcY: 0,
    hit: new THREE.Vector3(0, 0, 1), targetHit: new THREE.Vector3(0, 0, 1),
    cursorDir: new THREE.Vector3(0, 0.2, 1), targetCursorDir: new THREE.Vector3(0, 0.2, 1),
  };
  const ray = new THREE.Raycaster();
  const inv = new THREE.Matrix4(), localRay = new THREE.Ray(), hitPoint = new THREE.Vector3(), tmp = new THREE.Vector3();

  const setStaticPose = () => {
    group.rotation.set(0.04, brain.pose?.baseYaw ?? CONFIG.staticYaw, 0);
    group.position.set(0, 0, 0);
    uniforms.uMotion.value = 0; uniforms.uTime.value = 2.4; uniforms.uProx.value = 0;
  };

  /* Sizing --------------------------------------------------------------- */
  const resize = () => {
    const w = host.clientWidth || 1, h = host.clientHeight || 1;
    renderer.setSize(w, h, false);
    fitCamera(camera, w / h);
    uniforms.uScale.value = w / 560;
    uniforms.uPxPerUnit.value = (h * pixelRatio) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    uniforms.uDist.value = camera.position.z;
    if (!running) draw();
  };

  /* Pointer -------------------------------------------------------------- */
  // Where is the pointer relative to the brain? Used for lean + proximity.
  const updatePointerTargets = (clientX, clientY, allowProximity) => {
    const r = host.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const nx = (clientX - cx) / (r.width / 2), ny = (clientY - cy) / (r.height / 2);
    const dist = Math.hypot(nx, ny);
    const reach = 1 - smoothstep(1.2, 2.8, dist);                       // weak far away, strong close
    s.targetYaw = Math.max(-1, Math.min(1, nx)) * CONFIG.lean.yaw * reach;
    s.targetPitch = Math.max(-1, Math.min(1, ny)) * CONFIG.lean.pitch * reach;
    const prox = allowProximity ? 1 - smoothstep(CONFIG.proximity.inner, CONFIG.proximity.outer, dist) : 0;
    s.targetProx = prox;
    s.targetShiftX = Math.max(-1, Math.min(1, nx)) * CONFIG.lean.shift * prox;   // gentle magnetic pull
    s.targetShiftY = -Math.max(-1, Math.min(1, ny)) * CONFIG.lean.shift * prox;
    // Aim the cursor light and find the point of the brain under the pointer
    s.ndcX = ((clientX - r.left) / r.width) * 2 - 1;
    s.ndcY = -(((clientY - r.top) / r.height) * 2 - 1);
    s.targetCursorDir.set(s.ndcX * 1.4, s.ndcY * 1.4 + 0.2, 1);
  };
  const clearPointer = () => {
    s.pointerInside = false;
    s.targetYaw = s.targetPitch = s.targetShiftX = s.targetShiftY = s.targetProx = 0;
    s.targetCursorDir.set(0, 0.2, 1);
  };
  const onPointerMove = (e) => {
    if (e.pointerType === "touch") return;
    s.pointerInside = true;
    updatePointerTargets(e.clientX, e.clientY, true);
  };
  const onPointerLeaveDoc = () => clearPointer();
  // Touch: lean only while a finger rests on the brain; vertical scrolling is left to the browser (touch-action: pan-y)
  const onTouch = (e) => {
    if (e.pointerType !== "touch" || reduceMotion) return;
    s.pointerInside = true;
    updatePointerTargets(e.clientX, e.clientY, false);
    s.targetPitch = 0;
  };
  const onTouchEnd = () => clearPointer();

  const bindPointer = () => {
    if (coarse) {
      host.addEventListener("pointermove", onTouch, { passive: true });
      host.addEventListener("pointerdown", onTouch, { passive: true });
      ["pointerup", "pointercancel", "pointerleave"].forEach((n) => host.addEventListener(n, onTouchEnd, { passive: true }));
    } else {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
      document.documentElement.addEventListener("pointerleave", onPointerLeaveDoc);
      window.addEventListener("blur", onPointerLeaveDoc);
    }
  };
  const unbindPointer = () => {
    host.removeEventListener("pointermove", onTouch);
    host.removeEventListener("pointerdown", onTouch);
    ["pointerup", "pointercancel", "pointerleave"].forEach((n) => host.removeEventListener(n, onTouchEnd));
    window.removeEventListener("pointermove", onPointerMove);
    document.documentElement.removeEventListener("pointerleave", onPointerLeaveDoc);
    window.removeEventListener("blur", onPointerLeaveDoc);
  };

  // Which point of the brain is the pointer aiming at? A ray against a bounding sphere is
  // cheap and accurate enough to steer the glow; if the ray misses, use the nearest point.
  const aimAtBrain = () => {
    ray.setFromCamera({ x: s.ndcX, y: s.ndcY }, camera);
    group.updateMatrixWorld();
    inv.copy(group.matrixWorld).invert();
    localRay.copy(ray.ray).applyMatrix4(inv);
    const sphere = brain.hitSphere;
    if (localRay.intersectSphere(sphere, hitPoint)) {
      s.targetHit.copy(hitPoint);
    } else {
      localRay.closestPointToPoint(sphere.center, tmp);
      s.targetHit.copy(tmp).sub(sphere.center).setLength(sphere.radius).add(sphere.center);
    }
  };

  /* Animation ------------------------------------------------------------ */
  let running = false, visible = true, rafId = 0, last = 0, frames = 0, slowMs = 0;

  const update = (dt) => {
    s.t += dt;
    const t = s.t;
    brain.tick?.(dt);
    const D = CONFIG.damping;

    // Lean + shift (damped), proximity eases in faster than it fades out
    s.yawOff = damp(s.yawOff, s.targetYaw, D.rotate, dt);
    s.pitchOff = damp(s.pitchOff, s.targetPitch, D.rotate, dt);
    s.shiftX = damp(s.shiftX, s.targetShiftX, D.shift, dt);
    s.shiftY = damp(s.shiftY, s.targetShiftY, D.shift, dt);
    s.prox = damp(s.prox, s.targetProx, s.targetProx > s.prox ? D.proxIn : D.proxOut, dt);
    if (s.prox > 0.01 && s.pointerInside) aimAtBrain();
    s.hit.x = damp(s.hit.x, s.targetHit.x, 6, dt); s.hit.y = damp(s.hit.y, s.targetHit.y, 6, dt); s.hit.z = damp(s.hit.z, s.targetHit.z, 6, dt);
    s.cursorDir.lerp(s.targetCursorDir, 1 - Math.exp(-D.light * dt));

    // Idle: slow sweep, breathing pitch, tiny roll, float. The sweep is a sine, so it eases in and out at each end.
    const sweep = Math.sin(t * CONFIG.sweepSpeed) * (brain.pose?.sweep ?? CONFIG.sweep);
    group.rotation.y = (brain.pose?.baseYaw ?? CONFIG.baseYaw) + sweep + s.yawOff;
    group.rotation.x = 0.04 + Math.sin(t * 0.37) * 0.03 + s.pitchOff;
    group.rotation.z = Math.sin(t * 0.31 + 1) * 0.015;
    group.position.set(s.shiftX, Math.sin(t * 0.7) * CONFIG.floatAmount + s.shiftY, 0);

    uniforms.uTime.value = t;
    uniforms.uProx.value = s.prox;
    uniforms.uRipple.value = (t * 0.55) % 2.0;
    uniforms.uHit.value.copy(s.hit);
    uniforms.uCursorDir.value.copy(s.cursorDir);
  };
  const draw = () => {
    if (reduceMotion) setStaticPose(); else update(0);
    renderer.render(scene, camera);
  };
  const frame = (now) => {
    rafId = requestAnimationFrame(frame);
    const rawDt = (now - last) / 1000; last = now;
    const dt = Math.min(rawDt, 0.05);
    update(dt);
    renderer.render(scene, camera);
    // Self-protection: if the first seconds are slow, lower the resolution once
    if (++frames > 30 && frames <= 150) slowMs += rawDt * 1000;
    if (frames === 150 && slowMs / 120 > 34 && pixelRatio > 1) {
      pixelRatio = 1; renderer.setPixelRatio(1); uniforms.uPixelRatio.value = 1; resize();
    }
  };
  const start = () => {
    if (running || reduceMotion || !visible || document.hidden) return;
    running = true; last = performance.now(); rafId = requestAnimationFrame(frame);
  };
  const stop = () => { cancelAnimationFrame(rafId); running = false; };

  // Only animate while the hero is on screen and the tab is active
  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) start(); else { stop(); clearPointer(); }
  }, { threshold: 0.02 });
  io.observe(host);
  const onVisibility = () => (document.hidden ? stop() : start());
  document.addEventListener("visibilitychange", onVisibility);
  const ro = new ResizeObserver(resize);
  ro.observe(host);

  // Reduced motion can change while the page is open
  const onMotionPref = () => {
    reduceMotion = reduceQuery.matches;
    if (reduceMotion) { stop(); unbindPointer(); clearPointer(); draw(); }
    else { uniforms.uMotion.value = 1; bindPointer(); start(); }
  };
  reduceQuery.addEventListener?.("change", onMotionPref);

  // Fall back to the static brain image if the GPU context is lost
  const onLost = (e) => { e.preventDefault(); stop(); host.classList.remove("is-3d"); };
  canvas.addEventListener("webglcontextlost", onLost);

  const dispose = () => {
    stop(); io.disconnect(); ro.disconnect(); unbindPointer();
    document.removeEventListener("visibilitychange", onVisibility);
    reduceQuery.removeEventListener?.("change", onMotionPref);
    canvas.removeEventListener("webglcontextlost", onLost);
    brain.dispose(); renderer.dispose(); canvas.remove();
    host.classList.remove("is-3d");
  };
  window.addEventListener("pagehide", dispose, { once: true });

  if (!reduceMotion) bindPointer();
  resize();
  draw();
  requestAnimationFrame(() => host.classList.add("is-3d"));   // cross-fades the canvas over the static image
  start();
  return { dispose };
}
