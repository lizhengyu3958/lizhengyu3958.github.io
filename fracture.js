/* Shared hemisphere plate seams, lit from the advancing rim in camera space. */
(() => {
  "use strict";

  const clamp = value => Math.max(0, Math.min(1, value));
  const sweepSeconds = 2.3;
  const doubleFrontSpeed = 2.25; // Projected sphere radii per second along a fissure.

  function timeAtRim(fraction) {
    // Inverse of the rim head's acceleration curve. This also permits seeking.
    if (fraction <= 0) return 0;
    let low = 0, high = 1;
    for (let i = 0; i < 18; i++) {
      const t = (low + high) * .5;
      if (t * t * (.79 + .21 * t) < fraction) low = t;
      else high = t;
    }
    return ((low + high) * .5) * sweepSeconds;
  }

  function unpackEdge([from, to, strength, mode, packed], doubleHead) {
    const samples = [];
    let distance = 0;
    for (let i = 0; i < packed.length; i += 3) {
      const x = packed[i] / 10000, y = packed[i + 1] / 10000;
      const z = Math.sqrt(Math.max(0, 1 - x*x - y*y));
      const last = samples[samples.length - 1];
      if (last) distance += doubleHead
        ? Math.hypot(x-last.x, y-last.y)
        : Math.hypot(x-last.x, y-last.y, z-last.z);
      samples.push({x, y, z, width: packed[i + 2] / 100, distance});
    }
    for (let i = 0; i < samples.length; i++) {
      const a = samples[Math.max(0, i - 1)], b = samples[Math.min(samples.length - 1, i + 1)];
      const span = Math.max(.00001, Math.hypot(b.x-a.x, b.y-a.y));
      samples[i].nx = (a.y - b.y) / span;
      samples[i].ny = (b.x - a.x) / span;
    }
    const secondsPerUnit = doubleHead
      ? 1 / doubleFrontSpeed
      : .57 + .12*(1-strength/100) + (mode === "tip" ? .10 : 0);
    return {
      from, to, strength: strength / 100, twoWay: mode === "side",
      samples, distance, secondsPerUnit, duration: distance * secondsPerUnit,
      band: strength > 70 ? 0 : strength > 44 ? 1 : 2
    };
  }

  function splitAtMeeting(edge, fromTime, toTime) {
    // Two fronts can meet between baked vertices. Insert their exact meeting
    // point on the existing straight segment so its middle never lights early.
    const position = (toTime - fromTime + edge.duration) / (2 * edge.secondsPerUnit);
    if (position <= 1e-7 || position >= edge.distance - 1e-7) return;
    const after = edge.samples.findIndex(p => p.distance >= position);
    const a = edge.samples[after-1], b = edge.samples[after];
    if (position-a.distance < 1e-7 || b.distance-position < 1e-7) return;
    const fraction = (position - a.distance) / (b.distance - a.distance);
    const mix = key => a[key] + (b[key] - a[key]) * fraction;
    edge.samples.splice(after, 0, {
      x: mix("x"), y: mix("y"), z: mix("z"), width: mix("width"),
      nx: mix("nx"), ny: mix("ny"), distance: position
    });
  }

  function propagation(mouths, edges, doubleHead) {
    const count = 1 + Math.max(...edges.flatMap(edge => [edge.from, edge.to]));
    const arrival = new Float64Array(count).fill(Infinity);
    const neighbors = Array.from({length: count}, () => []);
    for (const edge of edges) {
      neighbors[edge.from].push([edge.to, edge.duration]);
      if (edge.twoWay) neighbors[edge.to].push([edge.from, edge.duration]);
    }
    for (const [node, angle] of mouths) {
      const fraction = doubleHead ? Math.min(angle, 360-angle)/180 : angle/360;
      arrival[node] = timeAtRim(fraction) + (doubleHead ? 0 : .046);
    }
    // Directed radial cuts keep every untouched limb contact dark, even when
    // a faster neighboring branch has already met its inner tip.
    const visited = new Set();
    for (let i = 0; i < count; i++) {
      let next = -1, earliest = Infinity;
      for (let j = 0; j < count; j++) {
        if (!visited.has(j) && arrival[j] < earliest) { next = j; earliest = arrival[j]; }
      }
      if (next < 0) break;
      visited.add(next);
      for (const [other, duration] of neighbors[next]) {
        arrival[other] = Math.min(arrival[other], earliest + duration);
      }
    }
    if (doubleHead) {
      for (const edge of edges) {
        if (edge.twoWay) splitAtMeeting(edge, arrival[edge.from], arrival[edge.to]);
      }
    }
    const onsets = edges.map(edge => edge.samples.map(point => {
      const elapsed = point.distance * edge.secondsPerUnit;
      return Math.min(
        arrival[edge.from] + elapsed,
        edge.twoWay ? arrival[edge.to] + edge.duration - elapsed : Infinity
      );
    }));
    const ends = Array.from({length: count}, () => []);
    edges.forEach((edge, index) => {
      const ticks = onsets[index];
      ends[edge.from].push([index, ticks[0]]);
      ends[edge.to].push([index, ticks[ticks.length-1]]);
    });
    const rimNodes = new Set(mouths.map(([node]) => node));
    function support(node, index) {
      if (rimNodes.has(node)) return -Infinity;
      return Math.min(...ends[node].filter(([other]) => other !== index).map(([, t]) => t));
    }
    return edges.map((edge, index) => ({
      ticks: onsets[index], joinFrom: support(edge.from, index), joinTo: support(edge.to, index)
    }));
  }

  function tipBetween(a, b, t) {
    const mix = key => a[key] + (b[key] - a[key]) * t;
    return {x: mix("x"), y: mix("y"), nx: mix("nx"), ny: mix("ny"), radius: 0, sheen: 1};
  }

  function aperture(point, age, strength, pressureWave) {
    const interior = point.z * point.z;
    const pressure = pressureWave * (.43 + .57 * interior);
    const heating = clamp(age * 8);
    const growth = (.0023 + .0017 * Math.min(1, age * .83) + .0043 * heating * interior)
                 + .104 * pressure ** 1.16;
    const variation = point.width * (.90 + .10 * Math.sin(point.x*11.7 + point.y*5.1));
    const radius = growth * strength * variation * Math.sqrt(clamp(age * 21));
    const sheen = .86 + .36 * (point.nx * .52 - point.ny * .85);
    return {x: point.x, y: point.y, nx: point.nx, ny: point.ny, radius, sheen};
  }

  // Slits open asymmetrically. Scattered light favors one plate's bevel;
  // the central spine remains finer than either shoulder of the fissure.
  const profiles = [
    [4.1, 5.45], [1.85, 2.7], [1.24, 1.89], [.83, 1.41],
    [.54, 1.01], [.28, .68], [.15, .43], [.065, .24]
  ];
  const paint = [
    ["rgba(238,240,246,.34)", "rgba(217,223,230,.26)", "rgba(195,202,214,.17)"],
    ["rgba(159,164,174,.07)", "rgba(156,162,173,.06)", "rgba(145,150,162,.04)"],
    ["rgba(184,190,204,.12)", "rgba(172,180,194,.10)", "rgba(164,170,185,.07)"],
    ["rgba(211,216,226,.20)", "rgba(201,209,224,.16)", "rgba(188,195,211,.12)"],
    ["rgba(232,235,244,.34)", "rgba(224,229,240,.27)", "rgba(211,216,230,.19)"],
    ["rgba(249,250,254,.50)", "rgba(241,244,250,.40)", "rgba(227,233,245,.31)"],
    ["rgba(255,255,255,.76)", "rgba(249,251,255,.66)", "rgba(240,244,252,.56)"],
    ["rgba(255,255,255,.99)", "rgba(255,255,255,.9)", "rgba(254,254,255,.77)"]
  ];

  function addRibbon(paths, piece) {
    if (piece.length < 2) return;
    for (let layer = 0; layer < profiles.length; layer++) {
      const [left, right] = profiles[layer], path = paths[layer];
      const first = piece[0];
      path.moveTo(first.x - first.nx*first.radius*left, first.y - first.ny*first.radius*left);
      for (let i = 1; i < piece.length; i++) {
        const p = piece[i], width = p.radius * left;
        path.lineTo(p.x - p.nx*width, p.y - p.ny*width);
      }
      const last = piece[piece.length - 1];
      const cap = last.radius * Math.min(left, right);
      path.quadraticCurveTo(last.x + last.ny*cap, last.y - last.nx*cap,
        last.x + last.nx*last.radius*right*last.sheen, last.y + last.ny*last.radius*right*last.sheen);
      for (let i = piece.length - 1; i >= 0; i--) {
        const p = piece[i], width = p.radius * right * p.sheen;
        path.lineTo(p.x + p.nx*width, p.y + p.ny*width);
      }
      const startCap = first.radius * Math.min(left, right);
      path.quadraticCurveTo(first.x - first.ny*startCap, first.y + first.nx*startCap,
        first.x - first.nx*first.radius*left, first.y - first.ny*first.radius*left);
      path.closePath();
    }
  }

  function visibleRuns(edge, schedule, time, pressureWave, paths, newbornWidth) {
    const {ticks: onsets, joinFrom, joinTo} = schedule;
    const initialJoin = clamp((time-joinFrom)*12);
    const finalJoin = clamp((time-joinTo)*12);
    let piece = [];
    for (let i = 0; i < edge.samples.length; i++) {
      const source = edge.samples[i], age = time - onsets[i];
      if (i > 0 && (age >= 0) !== (time >= onsets[i - 1])) {
        const fraction = clamp((time - onsets[i - 1]) / (onsets[i] - onsets[i - 1]));
        piece.push(tipBetween(edge.samples[i - 1], source, fraction));
        if (age < 0) { addRibbon(paths, piece); piece = []; }
      }
      if (age >= 0) {
        const lip = aperture(source, age, edge.strength, pressureWave);
        if (newbornWidth) {
          // Resolve a subpixel newborn cut at the contact, then let the baked
          // opening overtake this brief spine. An unreached tip has zero width.
          const flash = Math.min(1, age*180) * Math.exp(-age*5);
          lip.radius = Math.max(lip.radius, newbornWidth*(.64+.36*edge.strength)*flash);
        }
        // A free tip pinches to nothing until another fracture reaches it.
        // Once joined, both incident edges can expose the full cut face.
        const taper = Math.min(1, initialJoin + source.distance/.12,
          finalJoin + (edge.distance-source.distance)/.14);
        lip.radius *= taper;
        piece.push(lip);
      }
    }
    addRibbon(paths, piece);
  }

  const models = {};
  for (const variant of ["a", "b"]) {
    const doubleHead = variant === "b";
    const edges = window.orbFractureData.edges.map(raw => unpackEdge(raw, doubleHead));
    models[variant] = {edges, arrivals: propagation(window.orbFractureData.mouths, edges, doubleHead)};
  }

  function selectLightSources({edges, arrivals}) {
    // Snap each lighting position to a sample on a substantial cut. The same
    // points survive replay, resize and seeking, independent of the active set.
    const targets = [
      [.90, .015], [.58, .14], [.57, -.43], [.36, .48],
      [.24, -.13], [.22, -.67], [-.28, -.55], [-.67, -.22],
      [-.27, -.12], [-.48, .42], [-.15, .68], [.70, .46]
    ];
    const selected = [];
    for (const [x, y] of targets) {
      let best = null, nearest = Infinity;
      edges.forEach((edge, index) => {
        if (edge.strength < .49) return;
        edge.samples.forEach((sample, i) => {
          const distance = Math.hypot(sample.x-x, sample.y-y);
          if (distance >= nearest || Math.hypot(sample.x, sample.y) < .2) return;
          if (selected.some(p => Math.hypot(p.x-sample.x, p.y-sample.y) < .17)) return;
          const bearing = Math.atan2(sample.y, sample.x);
          const tangent = Math.atan2(-sample.nx, sample.ny);
          best = {
            x: sample.x, y: sample.y, angle: bearing + .32*Math.sin(tangent-bearing),
            onset: arrivals[index].ticks[i], strength: Math.min(1, .58+.41*edge.strength)
          };
          nearest = distance;
        });
      });
      if (best) selected.push(best);
    }
    return selected;
  }

  const innerSources = selectLightSources(models.b);

  window.createFractureRenderer = canvas => {
    const ctx = canvas.getContext("2d", {alpha: true});
    if (!ctx) throw new Error("A 2D canvas is required for the shell");
    // Diffuse light at quarter resolution. Direct, antialiased edges stay at
    // display resolution. Both versions render the identical baked fractures.
    const aura = document.createElement("canvas");
    const blurred = document.createElement("canvas");
    const lightCtx = aura.getContext("2d"), softCtx = blurred.getContext("2d");
    let hasInk = false;
    let lights = [];
    function clear() {
      lights = [];
      if (hasInk) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        hasInk = false;
      }
    }
    function draw({sweep, release, time, variant, cx, cy, radius}) {
      clear();
      if (!(sweep > 0 && time > 0 && radius > 0)) return;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 2, 1280 / Math.max(w,h));
      const width = Math.max(1, Math.round(w*ratio)), height = Math.max(1, Math.round(h*ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const small = Math.min(.53, 240 / Math.max(w,h));
      const sw = Math.max(1, Math.round(w*small)), sh = Math.max(1, Math.round(h*small));
      if (aura.width !== sw || aura.height !== sh) {
        aura.width = blurred.width = sw;
        aura.height = blurred.height = sh;
      }
      const pressureWave = clamp(release) ** .48;
      const doubleHead = variant === "b";
      const {edges, arrivals: onsets} = models[doubleHead ? "b" : "a"];
      // B stays on the same motion clock through the release. A retains its
      // original accelerated bridge fracture after the rim closes.
      const clock = doubleHead ? time
        : sweep >= 1 ? time + .65*pressureWave : Math.min(time, timeAtRim(sweep) + .001);
      if (doubleHead) {
        for (const source of innerSources) {
          const age = clock - source.onset;
          if (age <= 0) continue;
          const ramp = clamp(age/.14);
          const energy = source.strength * ramp*ramp*(3-2*ramp);
          lights.push({x: source.x, y: source.y, angle: source.angle, energy});
        }
      }
      const newbornWidth = doubleHead ? Math.min(.007, .95 / radius) : 0;
      const paths = Array.from({length: 3}, () => profiles.map(() => new Path2D()));
      for (let i = 0; i < edges.length; i++) {
        const ticks = onsets[i].ticks;
        if (clock < Math.min(ticks[0], ticks[ticks.length - 1])) continue;
        visibleRuns(edges[i], onsets[i], clock, pressureWave, paths[edges[i].band], newbornWidth);
      }
      lightCtx.setTransform(1, 0, 0, 1, 0, 0);
      lightCtx.clearRect(0, 0, sw, sh);
      lightCtx.setTransform(radius*small, 0, 0, radius*small, cx*small, cy*small);
      for (let band = 0; band < 3; band++) {
        lightCtx.fillStyle = paint[0][band];
        lightCtx.fill(paths[band][0]);
      }
      softCtx.filter = "none";
      softCtx.clearRect(0, 0, sw, sh);
      // A wide scatter pass illuminates neighboring plate faces from behind
      // the opening. The lamp image contains only seams that have ruptured.
      if (pressureWave > 0) {
        softCtx.globalAlpha = .76 * pressureWave;
        softCtx.filter = "blur(" + Math.max(2, radius * small * (.082 + .072*pressureWave)) + "px)";
        softCtx.drawImage(aura, 0, 0);
      }
      softCtx.globalAlpha = 1;
      softCtx.filter = "blur(" + Math.max(.8, radius * small * (.022 + .031*pressureWave)) + "px)";
      softCtx.drawImage(aura, 0, 0);
      // The cut faces resolve through a thin soft penumbra. Only the exposed
      // interior spine retains a sharply focused edge.
      lightCtx.setTransform(1, 0, 0, 1, 0, 0);
      lightCtx.clearRect(0, 0, sw, sh);
      lightCtx.setTransform(radius*small, 0, 0, radius*small, cx*small, cy*small);
      for (let layer = 1; layer < 5; layer++) {
        for (let band = 2; band >= 0; band--) {
          lightCtx.fillStyle = paint[layer][band];
          lightCtx.fill(paths[band][layer]);
        }
      }
      softCtx.filter = "blur(" + Math.max(.22, radius * small * (.0025 + .014*pressureWave)) + "px)";
      softCtx.drawImage(aura, 0, 0);
      ctx.setTransform(radius*ratio, 0, 0, radius*ratio, cx*ratio, cy*ratio);
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI*2);
      ctx.clip();
      ctx.globalCompositeOperation = "source-over";
      ctx.drawImage(blurred, -cx/radius, -cy/radius, w/radius, h/radius);
      for (let layer = 5; layer < profiles.length; layer++) {
        for (let band = 2; band >= 0; band--) {
          ctx.fillStyle = paint[layer][band];
          ctx.fill(paths[band][layer]);
        }
      }
      ctx.restore();
      hasInk = true;
    }
    return {draw, clear, getLights: () => lights};
  };
})();
