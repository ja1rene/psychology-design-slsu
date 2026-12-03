// Scroll behaviour: progress bar, hero parallax, and one-time reveals.
// Everything here is skipped when the visitor prefers reduced motion,
// and the page content is fully visible if this script never runs.
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

/* Groups of elements that reveal in sequence. Each item gets an index (--i)
   used for a short stagger delay (see .js [data-reveal] in style.css). */
const REVEAL_GROUPS = [
  ".about-head > *", ".focus-list li", ".motto-plate",
  ".curriculum-intro > *", ".pillars > .pillar",
  ".careers-head > *", ".career-stage", ".career-tabs",
  ".cta-inner > h2", ".cta-actions",
  ".footer-grid > *",
];

function initReveal() {
  if (reduceMotion.matches || !("IntersectionObserver" in window)) return;
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("is-visible");
      observer.unobserve(entry.target);          // reveal once; scrolling back up leaves content as is
    });
  }, { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });

  REVEAL_GROUPS.forEach((selector) => {
    const parents = new Map();
    document.querySelectorAll(selector).forEach((el) => {
      const key = el.parentElement;
      const index = parents.get(key) ?? 0;
      parents.set(key, index + 1);
      el.dataset.reveal = "";
      el.style.setProperty("--i", index);
      observer.observe(el);
    });
  });
}

function initProgressAndParallax() {
  const bar = document.querySelector("[data-progress]");
  const parallax = document.querySelector("[data-parallax]");
  const hero = document.getElementById("home");
  let ticking = false;

  const update = () => {
    const y = window.scrollY;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    if (bar) bar.style.transform = `scaleX(${max > 0 ? Math.min(y / max, 1) : 0})`;
    if (parallax && hero && !reduceMotion.matches) {
      const progress = Math.min(y / hero.offsetHeight, 1);          // 0 at top, 1 when hero has scrolled away
      parallax.style.transform = `translate3d(0, ${y * 0.08}px, 0) scale(${1 - progress * 0.05})`;
      parallax.style.opacity = String(1 - progress * 0.6);
    }
    ticking = false;
  };
  window.addEventListener("scroll", () => {
    if (!ticking) { requestAnimationFrame(update); ticking = true; }
  }, { passive: true });
  window.addEventListener("resize", update);
  update();
}

export function initScroll() {
  initProgressAndParallax();
  initReveal();
}
