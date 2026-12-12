(() => {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");

  function rotate(sequence) {
    const frames = [...sequence.children];
    const banner = sequence.dataset.sequence === "banner";
    const link = sequence.closest("a");
    let index = 0;
    let visible = false;
    let hovered = false;
    let focused = false;
    let timer;

    function playCurrent() {
      const video = frames[index].querySelector("video");
      if (!video) return;
      if (!video.hasAttribute("src")) video.src = video.dataset.src;
      video.play().catch(() => {});
    }

    function advance() {
      frames[index].querySelector("video")?.pause();
      frames[index].removeAttribute("data-current");
      index = (index + 1) % frames.length;
      frames[index].setAttribute("data-current", "");
      sequence.removeAttribute("data-dark");
      playCurrent();
      schedule();
    }

    function schedule() {
      if (frames.length < 2) return;
      timer = setTimeout(() => {
        if (banner) {
          sequence.setAttribute("data-dark", "");
          timer = setTimeout(advance, 380);
        } else advance();
      }, banner ? 4400 : 3000);
    }

    function sync() {
      clearTimeout(timer);
      sequence.removeAttribute("data-dark");
      if (!visible || document.hidden || reduced.matches || focused || hovered) {
        frames[index].querySelector("video")?.pause();
        return;
      }
      playCurrent();
      schedule();
    }

    if (link) {
      link.addEventListener("pointerenter", (e) => { hovered = e.pointerType === "mouse"; sync(); });
      link.addEventListener("pointerleave", () => { hovered = false; sync(); });
      link.addEventListener("focus", () => { focused = true; sync(); });
      link.addEventListener("blur", () => { focused = false; sync(); });
    }
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    }).observe(sequence);
    reduced.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
  }
  document.querySelectorAll("[data-sequence]").forEach(rotate);
})();
