(() => {
  "use strict";
  const stage = document.querySelector(".opening-stage");
  const scene = document.querySelector(".scene");
  const field = scene.querySelector(".field");
  const shell = scene.querySelector(".fractures");
  const air = document.querySelector(".shafts");
  const veil = document.querySelector(".veil");
  const trigger = stage.querySelector(".begin-area");
  const status = document.querySelector('[role="status"]');
  const skipControl = document.querySelector("[data-skip]");
  const horizon = window.createHorizonScene(document.querySelector(".horizon"));
  const introduction = window.createIntroduction(document.querySelector(".introduction"));
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const params = new URLSearchParams(location.search);
  if (params.get("clean") === "1") document.body.dataset.clean = "";

  const TAU = Math.PI * 2;
  const initialRimPhase = -1.02;
  const fadeMs = 2560;
  const idleSpeed = TAU / (2 * fadeMs);
  const gatherMs = 400, sweepEnd = 2700, fullWhite = 3150, revealStart = 3280, end = 5050;
  const clamp = n => Math.max(0, Math.min(1, n));
  const smooth = n => { const t = clamp(n); return t * t * (3 - 2 * t); };
  let rim, triedRim = false;
  let fissures, shafts, effectsFailed = false;
  function prepareEffects() {
    if (effectsFailed) return;
    try {
      if (!fissures) fissures = window.createFractureRenderer(shell);
      if (!shafts) shafts = window.createShatterLight(air);
    } catch {
      effectsFailed = true;
    }
  }

  let geometry;
  function measure() {
    const box = field.getBoundingClientRect();
    const screen = air.getBoundingClientRect();
    const x = box.left + box.width / 2 - screen.left, y = box.top + box.height / 2 - screen.top;
    const radius = Math.min(box.width, box.height) * .36;
    const toCorner = Math.hypot(Math.max(x,screen.width-x), Math.max(y,screen.height-y));
    geometry = {x, y, midX:box.width/2, midY:box.height/2, radius, toCorner};
    const side = Math.ceil(toCorner * 3.4);
    veil.style.width = veil.style.height = side + "px";
    veil.style.left = x + "px"; veil.style.top = y + "px";
  }
  let variant = params.get("variant")?.toLowerCase() === "a" ? "a" : "b";
  let state = "idle", phase = initialRimPhase, startPhase = phase, elapsed = 0;
  let welcomeOpacity = 0;
  let lastTick = null, request = 0, manual = false;
  let introElapsed = 0;
  let lastRim = "";
  function idleOpacity(angle) {
    const turns = (angle - initialRimPhase) / TAU;
    const fraction = turns - Math.floor(turns);
    return 1 - Math.abs(2 * fraction - 1);
  }
  function setWelcomeOpacity(value) {
    const next = clamp(value);
    if (next === welcomeOpacity) return;
    welcomeOpacity = next;
    stage.style.setProperty("--welcome-opacity", String(next));
  }
  function lightWelcome(angle) {
    const x = Math.cos(angle), y = Math.sin(angle);
    stage.style.setProperty("--light-x", (50 + 51*x).toFixed(2) + "%");
    stage.style.setProperty("--light-y", (50 + 52*y).toFixed(2) + "%");
    stage.style.setProperty("--light-strength", (.91 - .07*y).toFixed(3));
  }
  function drawRim(angle, energy, targetMix = 0) {
    if (!triedRim) {
      triedRim = true;
      try { rim = window.createRimRenderer(field); } catch { /* Keep the CSS silhouette. */ }
    }
    const key = [angle,energy,targetMix,field.clientWidth,field.clientHeight,devicePixelRatio].join("/");
    if (rim && key !== lastRim) {
      rim.draw(angle,energy,Math.min(devicePixelRatio || 1,2),targetMix);
      lastRim = key;
      scene.dataset.rendered = "";
    }
  }
  function clearEffects() { shafts?.clear(); fissures?.clear(); }
  function syncControls() {
    scene.dataset.state = state;
    skipControl.hidden = state !== "idle";
    trigger.hidden = state !== "idle";
  }
  function draw(ms) {
    if (!geometry) measure();
    const {x,y,midX,midY,radius,toCorner} = geometry;
    if (ms < fullWhite) horizon.hide();
    if (ms < 0) {
      clearEffects(); veil.style.opacity = "0";
      lightWelcome(phase);
      setWelcomeOpacity(idleOpacity(phase));
      drawRim(phase,0);
      return;
    }
    if (ms <= gatherMs) {
      clearEffects(); veil.style.opacity = "0";
      drawRim(startPhase + idleSpeed*ms, 0, smooth(ms/gatherMs));
      return;
    }
    if (ms < fullWhite) {
      const time = (ms-gatherMs)/1000;
      const u = clamp((ms-gatherMs)/(sweepEnd-gatherMs));
      const sweep = u*u*(.79+.21*u);
      const release = smooth((ms-sweepEnd)/480);
      // The accepted glint and the newborn arc share a position while their radiance overlaps.
      const headAngle = sweep * (variant === "b" ? Math.PI : TAU);
      drawRim(Math.min(headAngle,.17),1-smooth(time/.32));
      prepareEffects();
      const step = {sweep,release,time,variant,radius};
      fissures?.draw({...step,cx:midX,cy:midY});
      shafts?.draw({...step,cx:x,cy:y,fractureLights:fissures?.getLights?.()});
      // Give the illuminated inner faces time to register before light reaches the room.
      const wave = smooth((ms-2835)/(fullWhite-2835));
      const scale = .39*radius/toCorner + (1-.39*radius/toCorner)*wave;
      veil.style.transform = "translate(-50%, -50%) scale("+scale+")";
      veil.style.opacity = String(smooth(wave*1.12));
      veil.style.setProperty("--saturation",String(smooth((ms-3040)/(fullWhite-3040))));
      return;
    }
    // The new layer becomes visible while every pixel is still white.
    clearEffects();
    horizon.show();
    horizon.setPlayback(!manual && !motion.matches);
    veil.style.transform = "translate(-50%, -50%)";
    veil.style.setProperty("--saturation","1");
    veil.style.opacity = String(1-smooth((ms-revealStart)/(end-revealStart)));
  }

  function enterAmbient() {
    state = "ambient"; elapsed = end;
    introElapsed = motion.matches ? introduction.duration : 0;
    setWelcomeOpacity(0);
    lastTick = null;
    status.textContent = motion.matches ? "Main navigation is ready." : "The black hole is glowing.";
    syncControls();
  }
  function renderCurrent() {
    if (state === "idle") draw(-1);
    else draw(elapsed);
    introduction.render(state === "ambient" ? introElapsed : 0, !manual);
  }
  function wake() { if (!request && !manual && !document.hidden) request = requestAnimationFrame(tick); }
  function advancePlayback(delta) {
    elapsed = Math.min(end, elapsed + delta);
    setWelcomeOpacity(welcomeOpacity - delta / fadeMs);
  }
  function tick(now) {
    request=0;
    if (document.hidden || manual) return;
    const delta = lastTick === null ? 0 : Math.max(0,now-lastTick);
    lastTick = now;
    if (state === "ambient") {
      if (introElapsed >= introduction.duration) { lastTick = null; return; }
      introElapsed = Math.min(introduction.duration, introElapsed + delta);
      introduction.render(introElapsed);
      if (introElapsed < introduction.duration) wake();
      else {
        lastTick = null;
        status.textContent = "Main navigation is ready.";
        syncControls();
        introduction.position(location.hash === "#home" ? "view" : "content");
        rememberReadingPosition();
      }
      return;
    }
    if (state === "idle" && !motion.matches) phase = (phase+delta*idleSpeed)%TAU;
    if (state === "playing") {
      advancePlayback(delta);
      if (elapsed === end) enterAmbient();
    }
    renderCurrent();
    if (state !== "idle" || !motion.matches) wake();
    else lastTick=null;
  }
  function start() {
    manual=false;
    introElapsed=0;
    introduction.render(0);
    window.scrollTo({top: 0, behavior: "instant"});
    horizon.hide();
    horizon.prewarm();
    prepareEffects();
    if (state === "idle") startPhase=Math.atan2(Math.sin(phase),Math.cos(phase));
    elapsed=0;
    if (motion.matches) {
      enterAmbient(); renderCurrent();
      introduction.position(location.hash === "#home" ? "view" : "content");
      rememberReadingPosition();
      return;
    }
    state="playing"; status.textContent=""; lastTick=performance.now();
    syncControls(); draw(0); wake();
  }
  trigger.addEventListener("click", start);
  skipControl.addEventListener("click",()=>{
    manual=false;
    enterAmbient(); renderCurrent(); wake();
  });
  motion.addEventListener("change",()=>{
    const wasReadable = document.querySelector(".introduction").hasAttribute("data-readable");
    if (motion.matches) enterAmbient();
    syncControls(); renderCurrent(); wake();
    if (motion.matches && !wasReadable) {
      introduction.position(location.hash === "#home" ? "view" : "content");
      rememberReadingPosition();
    }
  });
  document.addEventListener("visibilitychange",()=>{
    cancelAnimationFrame(request); request=0; lastTick=null;
    if (document.hidden) horizon.setPlayback(false);
    else { renderCurrent(); wake(); }
  });
  function resize() { measure(); lastRim=""; renderCurrent(); }
  new ResizeObserver(resize).observe(field);
  window.addEventListener("resize",resize);
  // Review exports use exactly the live composition and clock, including the arbitrary click phase.
  window.orbPreview = {async renderAt(ms, choice=variant, initialPhase=initialRimPhase) {
    const wasReadable = document.querySelector(".introduction").hasAttribute("data-readable");
    cancelAnimationFrame(request); request=0; manual=true;
    variant=choice==="b"?"b":"a"; startPhase=Math.atan2(Math.sin(initialPhase),Math.cos(initialPhase));
    phase=startPhase+Math.min(0,ms)*idleSpeed; elapsed=Math.min(end,Math.max(0,ms));
    state=ms<0?"idle":ms>=end?"ambient":"playing";
    introElapsed = Math.min(introduction.duration, Math.max(0, ms-end));
    if (ms >= 0) {
      lightWelcome(startPhase);
      setWelcomeOpacity(idleOpacity(startPhase) - ms / fadeMs);
    }
    syncControls(); renderCurrent();
    const readable = introElapsed >= introduction.duration;
    if (readable !== wasReadable) {
      introduction.position(readable && location.hash !== "#home" ? "content" : "view");
    }
    if (ms >= fullWhite) await horizon.seek((ms-fullWhite)/1000);
  }};
  const readingLayer = document.querySelector(".introduction");
  let readingKey = history.state?.homeReadingKey || "home-reading-" + crypto.randomUUID();
  let restoringHistory = false;
  let savedReadingPosition = history.state?.homeReadingY;
  try {
    const stored = sessionStorage.getItem(readingKey);
    if (stored !== null) savedReadingPosition = Number(stored);
  } catch { /* Browser storage can be disabled. */ }
  const restoreReading = Number.isFinite(savedReadingPosition) &&
    ["back_forward", "reload"].includes(performance.getEntriesByType("navigation")[0]?.type);
  function homeMode(hash = location.hash) {
    return hash === "#home" ? "view" : hash === "#home-content" ? "content" : null;
  }
  function enterHome(mode, {y, focus = false} = {}) {
    cancelAnimationFrame(request); request = 0; lastTick = null; manual = false;
    enterAmbient();
    introElapsed = introduction.duration;
    syncControls(); renderCurrent();
    if (mode === "restore" && Number.isFinite(y)) window.scrollTo({top: y, behavior: "instant"});
    else if (mode === "view" || mode === "content") introduction.position(mode, focus);
    wake();
  }
  measure();
  if (restoreReading) enterHome("restore", {y: savedReadingPosition});
  else if (homeMode()) enterHome(homeMode());
  else {
    if (motion.matches || params.get("scene") === "blackhole") enterAmbient();
    syncControls(); renderCurrent(); wake();
    if (introElapsed >= introduction.duration) introduction.position("content");
  }
  function rememberReadingPosition() {
    if (!manual && !restoringHistory && readingLayer.hasAttribute("data-readable")) {
      history.replaceState({...history.state, homeReadingKey: readingKey, homeReadingY: window.scrollY}, "");
      try { sessionStorage.setItem(readingKey, String(window.scrollY)); } catch {}
    }
  }
  if (readingLayer.hasAttribute("data-readable")) rememberReadingPosition();
  window.addEventListener("scroll", () => {
    if (manual || restoringHistory || !readingLayer.hasAttribute("data-readable")) return;
    try { sessionStorage.setItem(readingKey, String(window.scrollY)); } catch {}
  }, {passive: true});
  document.addEventListener("click", event => {
    const link = event.target.closest?.("a[href]");
    if (!link) return;
    rememberReadingPosition();
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
        link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
    const url = new URL(link.href, location.href);
    const mode = homeMode(url.hash);
    if (!mode || url.origin !== location.origin || url.pathname !== location.pathname || url.search !== location.search) return;
    event.preventDefault();
    if (url.hash !== location.hash) {
      readingKey = "home-reading-" + crypto.randomUUID();
      history.pushState({...history.state, homeReadingKey: readingKey, homeReadingY: 0}, "", url.href);
    }
    enterHome(mode, {focus: mode === "content"});
    rememberReadingPosition();
  }, true);
  window.addEventListener("popstate", event => {
    // Native scroll restoration occurs after popstate. Reveal first, then leave it alone.
    restoringHistory = true;
    readingKey = event.state?.homeReadingKey || "home-reading-" + crypto.randomUUID();
    enterHome("preserve");
    setTimeout(() => { restoringHistory = false; rememberReadingPosition(); }, 0);
  });
  window.addEventListener("hashchange", () => {
    if (restoringHistory || !homeMode()) return;
    readingKey = history.state?.homeReadingKey || "home-reading-" + crypto.randomUUID();
    enterHome(homeMode());
    rememberReadingPosition();
  });
  window.addEventListener("pagehide", rememberReadingPosition);
  if (state === "idle") {
    if ("requestIdleCallback" in window) requestIdleCallback(prepareEffects,{timeout:600});
    else setTimeout(prepareEffects,50);
  }
})();
