(() => {
  "use strict";

  window.createIntroduction = function createIntroduction(layer) {
    const header = layer.querySelector(".intro-header");
    const sheet = layer.querySelector(".reading-sheet");
    const setNavigationActive = window.createPortfolioNavigation(header);
    const greeting = layer.querySelector(".greeting");
    const name = layer.querySelector(".intro-name");
    // All times start at the first unobscured black-hole frame.
    const shadeStart = 1800;
    const shadeDuration = 1000;
    const textDuration = 650;
    const hiStart = shadeStart + shadeDuration + 400;
    const nameStart = hiStart + textDuration + 400;
    const layoutStart = nameStart + textDuration + 800;
    const layoutDuration = 1000;
    const duration = layoutStart + layoutDuration;
    const ramp = (ms, start, length) => Math.max(0, Math.min(1, (ms - start) / length));


    function render(ms, interactive = true) {
      const readable = ms >= duration;
      if (readable !== layer.hasAttribute("data-readable")) {
        document.title = readable ? "ZHENGYU | Home" : "ZHENGYU | Intro";
      }
      layer.hidden = ms <= shadeStart;
      layer.toggleAttribute("data-readable", readable);
      layer.toggleAttribute("data-crossfading", ms >= layoutStart && !readable);
      sheet.inert = !readable;
      header.inert = !readable;
      setNavigationActive(readable && interactive);
      if (layer.hidden) return;

      const shade = .8 * ramp(ms, shadeStart, shadeDuration);
      const layout = ramp(ms, layoutStart, layoutDuration);
      const hi = ramp(ms, hiStart, textDuration) * (1 - layout);
      const identity = ramp(ms, nameStart, textDuration) * (1 - layout);
      const surround = shade - .6 * layout;
      const panel = shade + .1 * layout;
      // A scrolling sheet over the fixed scrim must still produce the original composite opacity.
      layer.style.setProperty("--surround-shade", surround);
      layer.style.setProperty("--sheet-shade", (panel - surround) / (1 - surround));
      layer.style.setProperty("--hi-opacity", hi);
      layer.style.setProperty("--name-opacity", identity);
      layer.style.setProperty("--layout-progress", layout);
      greeting.setAttribute("aria-hidden", String(hi === 0));
      name.setAttribute("aria-hidden", String(identity === 0));
    }

    // Position only on a navigation or reveal boundary, never on resize or repaint.
    function position(mode = "content", focus = false) {
      const top = mode === "view" ? 0 : sheet.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({top, behavior: "instant"});
      if (focus && mode === "content") sheet.querySelector("h1")?.focus({preventScroll: true});
    }

    return {duration, render, position};
  };
})();
