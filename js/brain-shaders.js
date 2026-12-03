// GLSL for the anatomical brain: a glass-like body, gold veins that follow the sulci,
// gold fibre roots under the brainstem, and small gold nodes on the cortex.
// Colors are passed in as uniforms from brain-geometry.js (see PALETTE there).

/* Cerebrum, cerebellum and brainstem share one material (drawn twice: back faces, then front). */
export const BRAIN_VERT = /* glsl */`
  attribute float aGroove;   // 0..1, how deep inside a sulcus this vertex is (baked on the CPU)
  attribute float aGate;     // 0..1, which regions are allowed to carry travelling pulses
  varying vec3 vN; varying vec3 vV; varying vec3 vL;
  varying float vGroove; varying float vGate;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * normal);
    vV = -mv.xyz;
    vL = position;
    vGroove = aGroove; vGate = aGate;
    gl_Position = projectionMatrix * mv;
  }`;

export const BRAIN_FRAG = /* glsl */`
  uniform vec3 uDeep, uBlue, uSky, uGold, uHit, uCursorDir;
  uniform float uTime, uMotion, uBack, uProx, uRipple, uDeriv, uDerivScale;
  varying vec3 vN; varying vec3 vV; varying vec3 vL;
  varying float vGroove; varying float vGate;

  void main() {
    vec3 N = normalize(vN);
    if (uBack > 0.5) N = -N;
    vec3 V = normalize(vV);
    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float fres = pow(1.0 - ndv, 2.2);

    // Fixed studio lights (in view space, so the brain turns under them)
    vec3 key = normalize(vec3(-0.45, 0.8, 0.55));
    vec3 rim = normalize(vec3(0.85, 0.15, -0.35));
    float dKey = max(dot(N, key), 0.0);
    float dRim = pow(max(dot(N, rim), 0.0), 2.0);
    float spec = pow(max(dot(N, normalize(key + V)), 0.0), 64.0);

    // Veins: baked per vertex on the built-in brain; derived from surface curvature on a loaded model
    float curv = length(fwidth(N)) * uDerivScale;
    float groove = mix(vGroove, smoothstep(0.14, 0.7, curv), uDeriv);
    float gate = mix(vGate, smoothstep(-0.2, 0.5, sin(vL.x * 3.1 + vL.y * 2.3 + vL.z * 1.7)), uDeriv);

    // Cursor light: a soft highlight that leans toward the visitor's pointer
    vec3 cl = normalize(uCursorDir);
    float dCur = max(dot(N, cl), 0.0);
    float specC = pow(max(dot(N, normalize(cl + V)), 0.0), 36.0);

    // Proximity: veins near the cursor's point on the brain glow, and a slow ring travels outward
    float d = distance(vL, uHit);
    float near = uProx * exp(-d * d / (2.0 * 0.30 * 0.30));
    float ring = uProx * uMotion * exp(-pow((d - uRipple) / 0.085, 2.0)) * smoothstep(1.7, 0.35, uRipple);

    // Glass body
    vec3 col = mix(uDeep, uBlue, 0.1 + 0.6 * dKey);
    col += uSky * (fres * 1.0 + dRim * 0.4);
    col += vec3(0.72, 0.86, 1.0) * spec * 0.6;
    col *= 1.0 - 0.55 * groove;
    col += uBlue * (near * 0.35 + dCur * uProx * 0.28) + vec3(0.8, 0.9, 1.0) * specC * uProx * 0.35;

    // Gold veins that follow the sulci. A slow band sweeps through the "gated" regions only.
    float wave = 0.5 + 0.5 * sin(dot(vL, vec3(1.7, 0.9, 0.6)) * 5.2 - uTime * 0.8);
    float pulse = pow(wave, 9.0) * gate * uMotion;
    float lines = pow(groove, 4.5);
    float vein = lines * (1.5 + 1.6 * pulse + 2.0 * near + 2.6 * ring);
    col += uGold * vein + vec3(1.0, 0.92, 0.7) * lines * lines * (0.25 + pulse * 0.4 + near * 0.4);

    float a = 0.58 + 0.34 * fres + spec * 0.3 + groove * 0.22 + near * 0.12;
    if (uBack > 0.5) { col *= 0.4; a *= 0.4; }
    gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  }`;

/* Thin gold fibres hanging below the brainstem */
export const FIBRE_VERT = /* glsl */`
  attribute float aT; attribute float aPhase;
  varying float vT; varying float vPhase;
  void main() {
    vT = aT; vPhase = aPhase;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

export const FIBRE_FRAG = /* glsl */`
  uniform vec3 uGold; uniform float uTime, uMotion, uProx;
  varying float vT; varying float vPhase;
  void main() {
    float p = fract(uTime * 0.12 + vPhase);
    float pulse = exp(-pow((vT - p) / 0.12, 2.0)) * uMotion;
    float a = pow(1.0 - vT, 0.7) * (0.5 + 0.25 * uProx) + pulse * 0.55;
    gl_FragColor = vec4(uGold * (0.9 + pulse * 0.5), clamp(a, 0.0, 1.0));
  }`;

/* Small gold nodes on the cortex (like the scattered lights on the reference) */
export const NODE_VERT = /* glsl */`
  attribute float aSize; attribute float aPhase; attribute vec3 aNormal;
  uniform float uScale; uniform float uPixelRatio;
  varying float vFace; varying float vPhase;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vFace = dot(normalize(normalMatrix * aNormal), normalize(-mv.xyz));
    vPhase = aPhase;
    gl_PointSize = aSize * uScale * uPixelRatio * (4.6 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }`;

export const NODE_FRAG = /* glsl */`
  uniform vec3 uGold; uniform float uTime, uMotion, uProx;
  varying float vFace; varying float vPhase;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float glow = pow(smoothstep(0.5, 0.0, d), 2.2);
    float face = smoothstep(-0.1, 0.4, vFace);
    float tw = 1.0 - uMotion * 0.3 * (0.5 + 0.5 * sin(uTime * 1.1 + vPhase * 6.2831));
    gl_FragColor = vec4(mix(uGold, vec3(1.0, 0.95, 0.8), glow * 0.5), glow * face * tw * (0.85 + uProx * 0.4));
  }`;

/* Point-cloud brain: thousands of individual, lit particles. Each carries a surface normal (so the folds catch light)
   and a groove value (0 on a gyrus, 1 at the bottom of a sulcus). Ridges are brighter and a touch larger, grooves are
   darker, smaller and thinned out, so the cortex reads as folded anatomy made of particles. */
export const CLOUD_VERT = /* glsl */`
  attribute float aGroove; attribute float aSeed;
  uniform float uPxPerUnit, uDist, uPtSize, uTime, uMotion, uProx, uRipple;
  uniform vec3 uHit;
  varying float vGroove; varying float vNear; varying float vRing; varying float vWave; varying float vSeed; varying float vDepth;
  varying vec3 vN; varying vec3 vV;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float d = distance(position, uHit);
    vNear = uProx * exp(-d * d / (2.0 * 0.3 * 0.3));
    vRing = uProx * uMotion * exp(-pow((d - uRipple) / 0.09, 2.0)) * smoothstep(1.7, 0.35, uRipple);
    float wave = 0.5 + 0.5 * sin(dot(position, vec3(1.7, 0.9, 0.6)) * 5.2 - uTime * 0.8);
    vWave = pow(wave, 70.0) * uMotion;
    vGroove = aGroove; vSeed = aSeed;
    vN = normalize(normalMatrix * normal);
    vV = -mv.xyz;
    vDepth = smoothstep(uDist + 0.7, uDist - 0.7, -mv.z);             // far side of the brain recedes
    float size = uPtSize * (1.1 - 0.3 * smoothstep(0.2, 0.9, aGroove)) * (1.0 + 0.35 * vNear + 0.3 * vRing);
    gl_PointSize = max(size * uPxPerUnit / -mv.z, 1.6);
    gl_Position = projectionMatrix * mv;
  }`;

export const CLOUD_FRAG = /* glsl */`
  uniform vec3 uDeep, uBlue, uSky; uniform float uTime, uMotion;
  varying float vGroove; varying float vNear; varying float vRing; varying float vWave; varying float vSeed; varying float vDepth;
  varying vec3 vN; varying vec3 vV;
  void main() {
    vec2 pc = gl_PointCoord - 0.5;
    float r2 = dot(pc, pc);
    if (r2 > 0.25) discard;
    float bead = sqrt(max(0.25 - r2, 0.0)) * 2.0;                      // each particle shaded like a tiny sphere
    vec3 N = normalize(vN), V = normalize(vV);
    vec3 key = normalize(vec3(-0.5, 0.8, 0.55));
    vec3 rim = normalize(vec3(0.9, 0.25, -0.35));
    float lam = max(dot(N, key), 0.0);
    float rimL = pow(1.0 - max(dot(N, V), 0.0), 2.6) + 0.5 * pow(max(dot(N, rim), 0.0), 2.0);
    float spec = pow(max(dot(N, normalize(key + V)), 0.0), 48.0);
    float ridge = 1.0 - smoothstep(0.1, 0.85, vGroove);
    vec3 cobalt = vec3(0.10, 0.33, 0.86), glow = vec3(0.42, 0.70, 1.0);   // electric blue, as in the hero
    vec3 col = mix(cobalt * 0.55, cobalt * 1.25, pow(lam, 0.8));
    col = mix(col, glow, 0.35 * pow(lam, 3.0) * ridge);
    col += glow * (rimL * 0.35 + spec * 0.35) * (0.4 + 0.6 * ridge);      // highlights sit on the gyri
    col *= 0.16 + 0.84 * ridge;                                            // grooves fall into shadow
    col *= 0.82 + 0.3 * bead;
    col *= 1.0 + 0.16 * sin(vSeed * 71.0);                                 // slight brightness variation, so particles stay individual
    col *= mix(0.45, 1.0, vDepth);
    col += glow * (0.22 * vWave + 0.25 * vNear + 0.45 * vRing) * (0.35 + 0.65 * ridge);
    gl_FragColor = vec4(col, 1.0);
  }`;
