# SLSU Psychology Program website (prototype)

HTML, CSS, vanilla JavaScript, Three.js. No build step, no backend.
Run it from a local server (ES modules do not load from file://):

    python3 -m http.server 8000     # then open http://localhost:8000

## What changed in this version
- White institutional header with larger SLSU seal and Psychology logo (no discs, no recoloring).
- Hero: 3D brain (see "The 3D brain"); a glass anatomical brain built in code (js/brain-geometry.js) is the backup.
  Interaction in js/three-scene.js: idle sweep + float, cursor lean, proximity glow with a travelling gold ring,
  smooth return on exit, light touch lean on phones (vertical scroll untouched), reduced-motion = one static frame.
  Fallback (no WebGL / context lost): assets/images/brain-hero.webp, a render of the same brain.
- About: text-only layout (introduction, three focus areas, motto). No image yet; see "Photographs" below.
- Curriculum accordion and career tabs kept (Home/End keys added); restyled.
- Fonts are self-hosted (assets/fonts, OFL). Rings SVG removed.

## Things to confirm or replace
- Official degree title: set PROGRAM_NAME in js/config.js.
- Curriculum: no course names are shown; each area says "Subjects: to be confirmed".
- All text tagged data-placeholder is draft. Add class="draft" to <body> to outline it.
- Photography: none was added (no licensed photos were available). To add real photos, place optimized
  files in assets/images/ and reference them. Prefer SLSU's own photos; otherwise Unsplash/Pexels (check license).
- Logos: palette tokens in css/variables.css are proposed, not official brand specs.

## The 3D brain
The hero uses assets/models/brain-points.glb, a reduced version (170,000 points, 2.7 MB) of the Sketchfab model
"Brain Point Cloud" by Terrie (https://sketchfab.com/terrielsimmons), licensed CC BY 4.0. The credit is in the footer: keep it.
- It is a scan point cloud, so it is drawn as glowing points: blue near the surface, gold in the deep tissue.
- To rebuild it (different point count): python3 tools/make-point-brain.py original.glb assets/models/brain-points.glb 170000
  (needs numpy and scipy; the original 33 MB file is not part of the site).
- To use another model, put a .glb in assets/models/ and set MODEL_URL in js/config.js. Meshes get a glass look,
  point clouds get the glow look. Use MODEL_ROTATION / MODEL_FLIP if it faces the wrong way. Set MODEL_URL = "" for the built-in brain.
- If the model fails to load, the built-in glass brain is used. Add ?debug to the address to see the model status on screen.
- assets/images/brain-hero.webp is the still shown before the 3D loads, with reduced motion, or without WebGL.
  It is a render of this model; re-render it if you change the model.

## Photographs (recommended for the About section)
Best: SLSU's own photos (authentic, no license questions; get consent for identifiable students). Otherwise Unsplash or Pexels (check license).
1. Primary, landscape 3:2, about 1600x1067, under 250 KB WebP: students in a seminar or small-group discussion, natural light.
2. Secondary, portrait 4:5, about 1000x1250: close-up of hands with a survey, notes, or a research task; or a quiet campus learning space.
3. Optional third: a one-to-one supportive conversation shot from behind or a side angle, with no clinical setting or therapy couch.
Keep one consistent look (cool daylight, similar color grade). Avoid staged corporate smiling groups, stock brain illustrations and medical imagery.

## Gyri and sulci
The scan has no usable fold detail (its colours are MRI slice bands and its surface is smooth), so `tools/make-point-brain.py` keeps the scan's
outer shell and silhouette and maps an anatomical fold template onto it (`tools/fold-template.npz`: Sylvian fissure, central sulcus, longitudinal
fissure and winding gyri). Each particle gets a groove value and a lighting normal; grooves are thinned out and darkened, ridges are brighter.
So the folds are anatomically styled, not measured from your scan. Particles are drawn as small lit beads (`CLOUD_VERT/FRAG` in `js/brain-shaders.js`).
Regenerate: `python3 tools/make-point-brain.py brain_point_cloud.glb assets/models/brain-points.glb [points]`
(env vars RELIEF, THIN and YLIFT tune relief strength, groove thinning and template alignment).
For measured folds, use a high-resolution brain surface scan (mesh or point cloud) and sample points on it with the same normals/groove approach.

## About photo
`assets/images/about-consultation.webp` (1600 w) and `-800.webp` are a placeholder by Vitaly Gariev on Unsplash (Unsplash License).
Replace both files (keep the names, or edit the `<img>` in `index.html`) when SLSU photographs are ready, and update the alt text and caption.
