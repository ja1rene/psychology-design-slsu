// Site settings you may want to change.

// Set APPLY_URL to the official application page when one exists.
// While it is empty, every "Apply now" button opens the demo dialog.
export const APPLY_URL = "";

// The exact degree title is not confirmed yet, so the site uses the safe general name.
// When the official title is approved, set it here (for example "Bachelor of Science in Psychology").
// Every element marked data-program-name, and the page title, will update.
export const PROGRAM_NAME = "Psychology Program";

// ---- Your own 3D brain (.glb) ----
// Leave MODEL_URL empty to use the built-in brain. To use your own model:
//   1. Put the file in assets/models/ (for example assets/models/brain.glb).
//   2. Set MODEL_URL below to "assets/models/brain.glb".
//   3. If the brain faces the wrong way or lies on its side, change MODEL_ROTATION / MODEL_FLIP.
// If the file cannot be loaded, the built-in brain is used automatically.
export const MODEL_URL = "assets/models/brain-points.glb";
export const MODEL_ROTATION = [0, 0, 0];   // extra rotation in degrees [x, y, z], applied after auto-orientation
export const MODEL_FLIP = false;           // true = turn the model 180 degrees (frontal lobe on the other side)
export const MODEL_DERIV_SCALE = 1;        // gold-vein amount on a loaded model: lower = fewer veins, higher = more
export const MODEL_ON_MOBILE = true;       // phones load the model too, with fewer points
