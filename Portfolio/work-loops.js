// Silent motion studies start in view. Native controls also work with reduced motion.
(() => {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  for (const clip of document.querySelectorAll("video[data-work-loop]")) {
    let inView = false;
    let active = false;
    let resume = true;

    function sync() {
      const visible = inView && !document.hidden;
      if (visible === active) return;
      if (visible) {
        if (resume && !reduced.matches) clip.play().catch(() => {});
      } else {
        resume = !clip.paused;
        clip.pause();
      }
      active = visible;
    }

    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      sync();
    });
    observer.observe(clip);
    document.addEventListener("visibilitychange", sync);
    reduced.addEventListener("change", () => {
      if (reduced.matches) clip.pause();
      else if (active && resume) clip.play().catch(() => {});
    });
  }
})();
