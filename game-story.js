// Treat the silent gameplay loops like GIFs while leaving narrated videos under native controls.
(() => {
  const loops = [...document.querySelectorAll("video[data-story-loop]")];
  if (!loops.length) return;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const visible = new Set();

  function update() {
    for (const video of loops) {
      if (visible.has(video) && !document.hidden && !reduced.matches) {
        if (video.paused) video.play().catch(() => {});
      } else if (!video.paused) {
        video.pause();
      }
    }
  }
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) visible.add(entry.target);
      else visible.delete(entry.target);
    }
    update();
  });
  loops.forEach((video) => observer.observe(video));
  reduced.addEventListener("change", update);
  document.addEventListener("visibilitychange", update);
})();
