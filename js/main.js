import { APPLY_URL, PROGRAM_NAME } from "./config.js?v=14";
import { initNavigation } from "./navigation.js?v=14";
import { initScroll } from "./scroll.js?v=14";

initNavigation();
initScroll();

/* Program name comes from config.js so the official degree title can be set in one place */
document.querySelectorAll("[data-program-name]").forEach((el) => (el.textContent = PROGRAM_NAME));
document.title = `${PROGRAM_NAME} | Southern Leyte State University`;
document.querySelectorAll("[data-program-name-lines]").forEach((el) => {
  const words = PROGRAM_NAME.split(" ");
  const last = words.pop();
  el.replaceChildren(words.join(" "), document.createElement("br"), last);
});

/* Apply buttons: open the official link if configured, otherwise the demo dialog */
const dialog = document.getElementById("apply-dialog");
document.querySelectorAll("[data-apply]").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (APPLY_URL) { window.open(APPLY_URL, "_blank", "noopener"); return; }
    dialog?.showModal();
  });
});
dialog?.querySelectorAll("[data-close-dialog]").forEach((el) => el.addEventListener("click", () => dialog.close()));
dialog?.addEventListener("click", (e) => { if (e.target === dialog) dialog.close(); });   // click on backdrop

/* Career tabs (arrow keys move between tabs) */
const tablist = document.querySelector("[data-tabs]");
if (tablist) {
  const tabs = [...tablist.querySelectorAll('[role="tab"]')];
  const select = (tab, focus = false) => {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute("aria-controls")).hidden = !on;
    });
    if (focus) tab.focus();
  };
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => select(t));
    t.addEventListener("keydown", (e) => {
      const move = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (move) { e.preventDefault(); select(tabs[(i + move + tabs.length) % tabs.length], true); }
      else if (e.key === "Home") { e.preventDefault(); select(tabs[0], true); }
      else if (e.key === "End") { e.preventDefault(); select(tabs[tabs.length - 1], true); }
    });
  });
}

/* Footer year */
document.querySelectorAll("[data-year]").forEach((el) => (el.textContent = new Date().getFullYear()));

/* 3D hero: loaded lazily after the page is ready. If WebGL is missing, data-saver is on,
   or anything fails, the static brain image stays in place and the page still works. */
const heroScene = document.querySelector("[data-hero-scene]");
const webglAvailable = () => {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(window.WebGLRenderingContext && (canvas.getContext("webgl2") || canvas.getContext("webgl")));
  } catch { return false; }
};
if (heroScene && webglAvailable() && !navigator.connection?.saveData) {
  const load = () => import("./three-scene.js?v=14")
    .then((scene) => scene.initHeroScene(heroScene))
    .catch((error) => console.warn("3D hero unavailable, using the static brain image.", error));
  const schedule = () => ("requestIdleCallback" in window ? requestIdleCallback(load, { timeout: 2500 }) : setTimeout(load, 400));
  document.readyState === "complete" ? schedule() : window.addEventListener("load", schedule, { once: true });
}
