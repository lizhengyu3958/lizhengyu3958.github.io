(() => {
  "use strict";

  window.createHorizonScene = function createHorizonScene(layer) {
    const video = layer.querySelector(".disk");
    const poster = layer.querySelector("img");
    const portrait = matchMedia("(orientation: portrait)");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let format, ready, visible = false, running = false, rate = 1;
    let playEpoch = 0, decoded = false;
    function play() {
      if (!visible || !running || document.hidden || reduced.matches) return;
      const epoch = ++playEpoch;
      video.playbackRate = rate;
      const attempt = video.play();
      attempt?.then(() => {
        if (epoch === playEpoch && visible && running && !document.hidden && decoded) {
          video.dataset.frameReady = "";
        }
      }).catch(() => { /* Muted playback may be restricted; keep the loaded poster. */ });
    }
    function selectMedia() {
      const next = portrait.matches ? "tall" : "wide";
      if (next === format) return;
      format = next;
      decoded = false;
      const epoch = ++playEpoch;
      delete video.dataset.frameReady;
      video.preload = reduced.matches ? "none" : visible ? "auto" : "metadata";
      video.src = "./media/horizon-" + format + ".mp4";
      ready = new Promise(resolve => {
        const done = event => {
          video.removeEventListener("loadeddata", done);
          video.removeEventListener("error", done);
          resolve(event.type === "loadeddata");
        };
        video.addEventListener("loadeddata", done);
        video.addEventListener("error", done);
      });
      video.load();
      if (epoch === playEpoch) play();
    }
    video.addEventListener("loadeddata", () => {
      decoded = true;
      if (visible && !reduced.matches) video.dataset.frameReady = "";
    });
    video.addEventListener("error", () => {
      decoded = false;
      delete video.dataset.frameReady;
    });
    function prewarm() {
      if (reduced.matches || video.error) return;
      if (video.preload !== "auto") {
        video.preload = "auto";
        if (video.readyState < 2) video.load();
      }
    }
    function show() {
      if (visible) return;
      visible = true;
      document.body.dataset.horizon = "";
      if (decoded && !reduced.matches) video.dataset.frameReady = "";
    }
    function setPlayback(shouldRun, nextRate = 1) {
      const next = Boolean(shouldRun && visible && !document.hidden && !reduced.matches);
      if (next === running && rate === nextRate) return;
      running = next;
      rate = nextRate;
      if (running) { prewarm(); play(); }
      else { ++playEpoch; video.pause(); }
    }
    function hide() {
      if (!visible) return;
      visible = false;
      setPlayback(false);
      delete document.body.dataset.horizon;
      delete video.dataset.frameReady;
      if (video.readyState >= 1) video.currentTime = 0;
    }
    async function seek(seconds) {
      setPlayback(false);
      prewarm();
      await poster.decode().catch(() => {});
      const canSeek = !reduced.matches && (decoded || await ready);
      if (canSeek && video.duration > 0) {
        const target = seconds % video.duration;
        if (video.seeking || Math.abs(video.currentTime-target) > .002) {
          await new Promise(resolve => {
            const finish = () => {
              video.removeEventListener("seeked", finish);
              video.removeEventListener("error", finish);
              clearTimeout(timer);
              resolve();
            };
            const timer = setTimeout(finish, 1500);
            video.addEventListener("seeked", finish);
            video.addEventListener("error", finish);
            video.currentTime = target;
          });
        }
        if (video.seeking || Math.abs(video.currentTime - target) > .05) {
          throw new Error("The disk video could not seek to the requested preview frame.");
        }
        video.dataset.frameReady = "";
      }
    }
    portrait.addEventListener("change", selectMedia);
    reduced.addEventListener("change", () => {
      if (reduced.matches) { setPlayback(false); delete video.dataset.frameReady; }
    });
    selectMedia();
    return {show, hide, seek, prewarm, setPlayback};
  };
})();
