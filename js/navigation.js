// Sticky header state, active-section highlight, mobile menu, smooth anchor scrolling.
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

export function initNavigation() {
  const header = document.querySelector("[data-header]");
  const nav = document.querySelector("[data-nav]");
  const toggle = document.querySelector("[data-nav-toggle]");
  const links = [...document.querySelectorAll(".nav-link[data-section]")];
  if (!header || !nav || !toggle) return;

  // Solid header after leaving the top of the page
  const onScroll = () => header.classList.toggle("is-scrolled", window.scrollY > 24);
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  // Mobile menu
  const setMenu = (open) => {
    toggle.setAttribute("aria-expanded", String(open));
    nav.classList.toggle("is-open", open);
    header.classList.toggle("is-open", open);
  };
  toggle.addEventListener("click", () => setMenu(toggle.getAttribute("aria-expanded") !== "true"));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") setMenu(false); });
  nav.addEventListener("click", (e) => { if (e.target.closest("a, button")) setMenu(false); });

  // Smooth scrolling for in-page links
  document.addEventListener("click", (e) => {
    const link = e.target.closest('a[href^="#"]');
    if (!link || link.getAttribute("aria-disabled") === "true") return;
    const id = link.getAttribute("href");
    const target = id.length > 1 ? document.querySelector(id) : null;
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth", block: "start" });
    history.replaceState(null, "", id);
  });

  // About us is reserved for the future page
  document.querySelector("[data-about]")?.addEventListener("click", (e) => e.preventDefault());

  // Highlight the link for the section currently in view
  const sections = links.map((l) => document.getElementById(l.dataset.section)).filter(Boolean);
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      links.forEach((l) => {
        const active = l.dataset.section === entry.target.id;
        l.classList.toggle("is-active", active);
        active ? l.setAttribute("aria-current", "true") : l.removeAttribute("aria-current");
      });
    });
  }, { rootMargin: "-45% 0px -50% 0px" });
  sections.forEach((s) => observer.observe(s));
}
