(() => {
  "use strict";

  const groups = [...document.querySelectorAll("[data-anim-a]")];
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  if (!groups.length || reduced.matches) return;

  const home = document.querySelector("#home-content");
  const homeLayer = home?.closest(".introduction");
  const roleFilm = home?.querySelector(".role-feature .filmstrip");
  const pending = new Set(groups);
  for (const group of pending) group.dataset.revealState = "pending";

  let frame = 0;
  let previousY = window.scrollY;
  let restoring = ["back_forward", "reload"].includes(performance.getEntriesByType("navigation")[0]?.type);

  function show(group, animate) {
    pending.delete(group);
    if (animate) group.dataset.revealState = "playing";
    else group.removeAttribute("data-reveal-state");
  }

  function revealFragment() {
    if (!location.hash) return;
    let target;
    try { target = document.getElementById(decodeURIComponent(location.hash.slice(1))); }
    catch { return; }
    if (!target || target === home || target === homeLayer?.closest("main")) return;
    for (const group of groups) {
      if (target.contains(group) || group.contains(target)) show(group, false);
    }
  }

  function scan() {
    frame = 0;
    if (homeLayer && !homeLayer.hasAttribute("data-readable")) return;

    const y = window.scrollY;
    const height = window.innerHeight;
    const jumped = Math.abs(y - previousY) > height * .7;
    previousY = y;
    const skipAnimation = restoring || jumped;
    restoring = false;
    if (home && home.getBoundingClientRect().top >= -3) return;

    for (const group of pending) {
      const kind = group.dataset.animA;
      const box = (kind === "role-film" && roleFilm ? roleFilm : group).getBoundingClientRect();
      const threshold = skipAnimation ? height : height * (kind === "role-title" ? .72 : .63);
      if (box.top > threshold) continue;
      show(group, !skipAnimation && box.bottom > 0);
    }
  }

  function schedule() {
    if (pending.size && !frame) frame = requestAnimationFrame(scan);
  }

  function restore() {
    restoring = true;
    revealFragment();
    schedule();
  }

  // Focus and linked sections should be readable as soon as navigation arrives.
  document.addEventListener("focusin", (event) => {
    for (const group of groups) {
      if (group.contains(event.target)) show(group, false);
    }
  });
  addEventListener("scroll", schedule, { passive: true });
  addEventListener("resize", schedule);
  addEventListener("hashchange", restore);
  addEventListener("popstate", restore);
  addEventListener("pageshow", (event) => { if (event.persisted) restore(); });
  reduced.addEventListener("change", () => {
    if (reduced.matches) for (const group of groups) show(group, false);
  });
  const sheet = document.querySelector(".reading-sheet");
  if (sheet) new ResizeObserver(schedule).observe(sheet);
  if (homeLayer) new MutationObserver(() => {
    // Entering the Home panel is not a reading scroll.
    previousY = window.scrollY;
    schedule();
  }).observe(homeLayer, { attributes: true, attributeFilter: ["data-readable"] });
  revealFragment();
  schedule();
})();
