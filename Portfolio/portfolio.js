(() => {
  "use strict";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const behavior = () => (reduced.matches ? "instant" : "smooth");

  // Keep focused/touched content still, then resume after interaction settles.
  function observeMotion(root, update) {
    let visible = false,
      hovering = false,
      focused = false,
      touching = false,
      settling = false,
      settleTimer = 0;
    function sync() {
      const onScreen = visible && !document.hidden;
      update({
        onScreen,
        running: onScreen && !reduced.matches && !hovering && !focused && !touching && !settling,
      });
    }
    function hold() {
      settling = true;
      clearTimeout(settleTimer);
      settleTimer = setTimeout(() => {
        settling = false;
        sync();
      }, 1600);
      sync();
    }
    root.addEventListener("pointerenter", (event) => {
      if (event.pointerType === "mouse") {
        hovering = true;
        sync();
      }
    });
    root.addEventListener("pointerleave", () => {
      hovering = false;
      sync();
    });
    root.addEventListener("focusin", (event) => {
      if (event.target.matches(":focus-visible")) {
        focused = true;
        sync();
      }
    });
    root.addEventListener("focusout", () => {
      queueMicrotask(() => {
        focused = root.contains(document.activeElement) && document.activeElement.matches(":focus-visible");
        if (!focused) hold();
      });
    });
    root.addEventListener("pointerdown", (event) => {
      if (event.pointerType !== "mouse") {
        touching = true;
        sync();
      }
    });
    function release(event) {
      if (event.pointerType !== "mouse" && touching) {
        touching = false;
        hold();
      }
    }
    document.addEventListener("pointerup", release);
    document.addEventListener("pointercancel", release);
    root.addEventListener("keydown", () => {
      focused = root.contains(document.activeElement);
      sync();
    });
    root.addEventListener(
      "wheel",
      (event) => {
        if (event.deltaX || event.shiftKey) {
          hold();
        }
      },
      { passive: true },
    );
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    }).observe(root);
    reduced.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    sync.hold = hold;
    return sync;
  }
  function play(video) {
    if (!video.getAttribute("src") && video.dataset.src)
      video.src = video.dataset.src;
    if (video.paused) video.play().catch(() => {});
  }

  function setupRail(root) {
    const track = root.querySelector("[data-track]");
    if (!track) return;
    const controls = root.querySelector("[data-controls]");
    const thumbs = root.hasAttribute("data-thumbs");
    const film = root.classList.contains("filmstrip");
    const originals = [...track.children];
    const clips = [...track.querySelectorAll("video")];
    const pairs = clips.map((clip) => [clip]);
    const clones = [];
    const visibleClips = new Set();
    const previous = controls?.querySelector("[data-prev]");
    const next = controls?.querySelector("[data-next]");
    let overflow = false,
      running = false,
      frame = 0,
      lastTime = 0,
      position = 0,
      endpointSince = null,
      direction = 1,
      period = 0;
    track.setAttribute("aria-live", "off");

    function matchTime(source, target) {
      if (
        source.readyState &&
        target.readyState &&
        Math.abs(source.currentTime - target.currentTime) > 0.12
      ) {
        try { target.currentTime = source.currentTime; } catch (_) {}
      }
    }
    function updateClips() {
      for (const pair of pairs) {
        const source = pair.find((clip) => visibleClips.has(clip));
        for (const clip of pair) {
          if (running && source) {
            // The hidden twin keeps playing, so a seam never restarts a video.
            if (clip !== source) matchTime(source, clip);
            play(clip);
          } else clip.pause();
        }
      }
    }
    const clipObserver = clips.length
      ? new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) visibleClips.add(entry.target);
            else visibleClips.delete(entry.target);
          }
          updateClips();
        },
        { root: track, threshold: 0.05 },
      )
      : null;
    clips.forEach((clip) => clipObserver.observe(clip));

    function copyFilm() {
      for (const original of originals) {
        const clone = original.cloneNode(true);
        // Keep pointer navigation native, with one accessible link per project.
        clone.dataset.filmClone = "";
        clone.setAttribute("aria-hidden", "true");
        clone.addEventListener("mousedown", (event) => event.preventDefault());
        for (const element of [clone, ...clone.querySelectorAll("*")]) {
          element.removeAttribute("id");
          if (element.matches("a,button,input,select,textarea,video,[tabindex]"))
            element.tabIndex = -1;
        }
        const sourceVideos = [...original.querySelectorAll("video")];
        [...clone.querySelectorAll("video")].forEach((clip, i) => {
          const source = sourceVideos[i];
          clip.muted = true;
          // Clones are made after the page's lazy-poster observer was created.
          if (clip.dataset.poster) clip.poster = clip.dataset.poster;
          const pair = pairs.find((entry) => entry[0] === source);
          pair.push(clip);
          clip.addEventListener("loadedmetadata", () => matchTime(source, clip));
          clipObserver.observe(clip);
        });
        track.append(clone);
        clones.push(clone);
      }
    }
    function removeFilmCopy() {
      if (period) track.scrollLeft %= period;
      for (const clone of clones) {
        for (const clip of clone.querySelectorAll("video")) {
          clip.pause();
          clipObserver.unobserve(clip);
          visibleClips.delete(clip);
        }
        clone.remove();
      }
      clones.length = 0;
      pairs.forEach((pair) => pair.splice(1));
      period = 0;
    }
    function updateButtons() {
      if (previous) previous.setAttribute("aria-disabled", String(!overflow || track.scrollLeft <= 1));
      if (next)
        next.setAttribute("aria-disabled", String(!overflow || track.scrollLeft >= track.scrollWidth - track.clientWidth - 1));
    }
    function tick(now) {
      if (!running) return;
      const delta = Math.min(lastTime ? now - lastTime : 0, 80) * 0.028;
      if (film && period) {
        position = (position + delta) % period;
      } else {
        const limit = Math.max(0, track.scrollWidth - track.clientWidth);
        const atEdge = direction > 0 ? position >= limit - 0.3 : position <= 0.3;
        if (atEdge) {
          position = direction > 0 ? limit : 0;
          if (endpointSince === null) endpointSince = now;
          if (now - endpointSince >= 1200) {
            direction *= -1;
            endpointSince = null;
          }
        } else {
          position = Math.max(0, Math.min(limit, position + direction * delta));
        }
      }
      track.scrollLeft = position;
      lastTime = now;
      frame = requestAnimationFrame(tick);
    }
    const sync = thumbs
      ? null
      : observeMotion(root, (state) => {
          running = state.running && overflow;
          cancelAnimationFrame(frame);
          lastTime = 0;
          endpointSince = null;
          position = track.scrollLeft;
          if (running) frame = requestAnimationFrame(tick);
          updateClips();
        });
    function measure() {
      if (film && originals.length) {
        const first = originals[0].getBoundingClientRect();
        const last = originals.at(-1).getBoundingClientRect();
        const style = getComputedStyle(track);
        const width = last.right - first.left + parseFloat(style.paddingLeft || 0) + parseFloat(style.paddingRight || 0);
        overflow = width > track.clientWidth + 2;
        if (overflow && !reduced.matches && !clones.length) copyFilm();
        if ((!overflow || reduced.matches) && clones.length) removeFilmCopy();
        if (clones.length) {
          period = clones[0].getBoundingClientRect().left - first.left;
          if (track.scrollLeft >= period) track.scrollLeft %= period;
        }
      } else overflow = track.scrollWidth > track.clientWidth + 2;
      if (controls) controls.hidden = !overflow;
      updateButtons();
      sync?.();
    }
    function step(direction) {
      sync?.hold();
      const max = track.scrollWidth - track.clientWidth;
      const target = Math.max(0, Math.min(max, track.scrollLeft + direction * track.clientWidth * 0.85));
      track.scrollTo({ left: target, behavior: behavior() });
    }
    previous?.addEventListener("click", () => step(-1));
    next?.addEventListener("click", () => step(1));
    track.addEventListener("scroll", () => {
      updateButtons();
      // Let native touch/trackpad momentum finish before the motor resumes.
      if (!running && overflow && !thumbs) sync?.hold();
    }, { passive: true });
    new ResizeObserver(measure).observe(track);
    if (film) reduced.addEventListener("change", measure);
    measure();
  }

  function setupSlider(root) {
    const slides = [...root.querySelectorAll("[data-slide]")];
    const picks = [...root.querySelectorAll("[data-pick]")];
    if (!slides.length) return;
    const controls = root.querySelector("[data-controls]");
    let index = 0,
      timer = 0,
      onScreen = false,
      running = false,
      playWhenVisible = true;
    function video() {
      return slides[index].querySelector("video");
    }
    function fullscreen() {
      return Boolean(
        document.fullscreenElement || video()?.webkitDisplayingFullscreen,
      );
    }
    function schedule() {
      clearTimeout(timer);
      if (!running || fullscreen()) return;
      const clip = video();
      if (clip && !clip.paused && !clip.ended) return;
      timer = setTimeout(() => show(index + 1), 7200);
    }
    function syncVideo() {
      const clip = video();
      if (clip) {
        if (!onScreen && !clip.paused) {
          playWhenVisible = true;
          clip.pause();
        }
        if (onScreen && playWhenVisible && !reduced.matches) {
          playWhenVisible = false;
          play(clip);
        }
      }
      schedule();
    }
    function show(next) {
      const previous = video();
      index = (next + slides.length) % slides.length;
      if (previous && previous !== video()) previous.pause();
      slides.forEach((slide, i) => {
        slide.hidden = i !== index;
        slide.classList.toggle("soft-enter", i === index);
      });
      picks.forEach((pick) =>
        pick.setAttribute("aria-pressed", String(Number(pick.dataset.pick) === index)),
      );
      const pick = picks.find((pick) => Number(pick.dataset.pick) === index);
      // Only detailed-gallery thumbnails scroll into view; feature dots do not.
      const track = pick?.closest("[data-track]");
      if (track && !pick.closest(".feature-dots")) {
        const
          box = pick.getBoundingClientRect(),
          area = track.getBoundingClientRect();
        if (box.left < area.left || box.right > area.right)
          track.scrollBy({
            left: box.left - area.left - (area.width - box.width) / 2,
            behavior: "instant",
          });
      }
      if (video()?.ended) video().currentTime = 0;
      playWhenVisible = true;
      syncVideo();
    }
    if (controls) controls.hidden = false;
    controls
      ?.querySelector("[data-prev]")
      ?.addEventListener("click", () => show(index - 1));
    controls
      ?.querySelector("[data-next]")
      ?.addEventListener("click", () => show(index + 1));
    picks.forEach((pick) => pick.addEventListener("click", () => show(Number(pick.dataset.pick))));
    root.addEventListener("keydown", (event) => {
      if (
        !["ArrowLeft", "ArrowRight"].includes(event.key) ||
        event.target.closest("video")
      )
        return;
      event.preventDefault();
      const fromSlide = event.target.closest("[data-slide]"),
        fromPick = event.target.closest("[data-pick]");
      show(index + (event.key === "ArrowLeft" ? -1 : 1));
      if (fromPick) picks.find((pick) => Number(pick.dataset.pick) === index)?.focus({ preventScroll: true });
      if (fromSlide) slides[index].focus({ preventScroll: true });
    });
    for (const clip of root.querySelectorAll("video")) {
      clip.addEventListener("playing", schedule);
      clip.addEventListener("ended", () => {
        if (clip === video() && running && !fullscreen()) show(index + 1);
      });
      clip.addEventListener("error", schedule);
      clip.addEventListener("webkitendfullscreen", schedule);
    }
    document.addEventListener("fullscreenchange", schedule);
    observeMotion(root, (state) => {
      onScreen = state.onScreen;
      running = state.running;
      syncVideo();
    });
    reduced.addEventListener("change", () => {
      if (reduced.matches) {
        playWhenVisible = false;
        video()?.pause();
      }
    });
  }
  // Leave bandwidth available to the orb until the reading panel is approached.
  const posters = new IntersectionObserver(
    (entries) => {
      for (const entry of entries)
        if (entry.isIntersecting) {
          entry.target.poster = entry.target.dataset.poster;
          posters.unobserve(entry.target);
        }
    },
    { rootMargin: "240px" },
  );
  document
    .querySelectorAll("video[data-poster]")
    .forEach((video) => posters.observe(video));
  document.querySelectorAll("[data-rail]").forEach(setupRail);
  document.querySelectorAll("[data-slider]").forEach(setupSlider);

  const origin = document.querySelector(".origin-loop");
  if (origin) {
    let visible = false;
    function sync() {
      if (visible && !reduced.matches && !document.hidden) play(origin);
      else origin.pause();
    }
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    }).observe(origin);
    document.addEventListener("visibilitychange", sync);
    reduced.addEventListener("change", sync);
  }
})();
