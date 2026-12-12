(() => {
  "use strict";

  const turn = Math.PI * 2;
  const clamp = value => Math.max(0, Math.min(1, value));
  function ease(value) {
    const t = clamp(value);
    return t * t * (3 - 2 * t);
  }

  // Degrees clockwise from three o'clock, tilt from the local normal, reach, and intensity.
  // The integer bearings coincide with the twelve through-shell fracture mouths.
  // The gaps belong to the composition: a few open fissures carry most of the escaping light.
  const apertures = [
    [0,     -0.12, 1.27, 0.86], [8.64,    0.30, 0.64, 0.33],
    [34,    -0.27, 1.12, 0.76], [49.32,   0.06, 0.61, 0.34],
    [65,    -0.45, 1.41, 0.92], [77.76,  -0.22, 0.71, 0.38],
    [103,    0.32, 0.94, 0.63], [142,     0.12, 0.57, 0.35],
    [171,   -0.27, 1.46, 0.91], [178.20, -0.16, 0.82, 0.47],
    [196,    0.40, 0.69, 0.46], [222,    -0.18, 1.14, 0.76],
    [231.12,-0.38, 0.68, 0.33], [250,     0.23, 1.48, 0.90],
    [286,    0.38, 0.68, 0.42], [311.76, -0.38, 1.06, 0.76],
    [318,   -0.14, 0.74, 0.47], [342,     0.29, 0.91, 0.62]
  ];

  // Smaller slits flank the fracture mouths in the split sweep. Offsets are
  // deliberately uneven so each dark plate preserves part of its silhouette.
  const splitSlits = [
    [0,   [-5.9, 2.6, 6.2],        -.09, 1.14],
    [34,  [-5.2, -2.1, 4.6, 10.7], -.21, 1.07],
    [65,  [-6.6, 2.5, 5.8],        -.31, 1.19],
    [103, [-8.1, -4.2, 3.3, 10.8],  .23,  .89],
    [142, [-6.0, 2.3, 7.4],         .12, 1.08],
    [171, [-7.2, -2.7, 4.4],       -.16, 1.16],
    [196, [-3.4, 3.1],              .32,  .91],
    [222, [-9.1, -4.0, 3.8, 6.5],  -.21, 1.13],
    [250, [-4.6, 2.4, 7.8],         .17, 1.26],
    [286, [-9.1, -3.3, 4.9],        .22,  .94],
    [318, [-7.3, -3.0, 2.1, 8.6],  -.24, 1.15],
    [342, [-3.9, 4.3, 7.5],         .20,  .90]
  ].flatMap(([degrees, offsets, tilt, reach], group) => offsets.map((offset, i) => {
    const angle = (degrees + offset + 360) % 360 / 360 * turn;
    const fraction = ((group*13+i*19)%31)/30;
    return {
      angle, travel: Math.min(angle, turn-angle),
      direction: angle + tilt + (fraction-.5)*.49,
      reach: reach*(.88+.97*fraction), width: .11+.32*((i+group*2)%5)/4,
      power: .60+.37*((i*3+group)%7)/6,
      texture: (i+group)%4, flip: (i+group)%3===1
    };
  }));

  // Each aperture casts its own fan. Slender knives and soft cones share an
  // optical origin while their widths, extinction distances and tilts differ.
  const fans = [
    [[-0.47,.090,.54,.75], [-.33,.025,1.2,.78], [-.08,.18,.75,.80], [.02,.019,1.5,1], [.24,.047,.94,.88], [.67,.095,.35,.56]],
    [[-.73,.057,.46,.58], [-.43,.15,.55,.84], [-.28,.034,1.35,.98], [-.04,.021,.90,.70], [.22,.097,.87,.71], [.54,.03,.55,.83]],
    [[-.59,.14,.40,.70], [-.38,.021,.90,.87], [-.05,.055,1.15,.96], [.07,.019,1.45,1], [.24,.18,.50,.64], [.54,.036,.85,.81]],
    [[-.62,.034,.63,.69], [-.19,.067,1.33,.98], [-.08,.17,.47,.80], [.15,.021,1.13,.94], [.40,.061,.64,.71], [.69,.032,.55,.70]]
  ];

  // Only the luminous span of each ray needs rasterization. Optical profiles
  // are shared across all four textures and never rebuilt during playback.
  const gaussian = Float32Array.from({length: 897}, (_, i) => Math.exp(-((i/256)**2)));
  const exposure = Uint8Array.from({length: 2049}, (_, i) => Math.round(255*(1-Math.exp(-1.28*i/256))));

  function makeFan(rays) {
    const texture = document.createElement("canvas");
    texture.width = 456;
    texture.height = 128;
    const ctx = texture.getContext("2d");
    const bitmap = ctx.createImageData(texture.width, texture.height);
    const half = texture.height / 2;
    const column = new Float32Array(texture.height);
    function addShaft(center, sigma, light) {
      if (light <= .001) return;
      const first = Math.max(0, Math.ceil(center-3.5*sigma-.5));
      const last = Math.min(texture.height-1, Math.floor(center+3.5*sigma-.5));
      const scale = 256/sigma;
      for (let y=first; y<=last; y++) {
        const offset = (y+.5-center)*scale;
        column[y] += light * gaussian[(offset<0 ? -offset : offset) | 0];
      }
    }
    for (let x = 0; x < texture.width; x++) {
      const t = (x+.5) / texture.width;
      const fanWidth = (0.019 + 0.94*t) * half;
      column.fill(0);
      addShaft(half, 1.25+fanWidth*.52, .43*Math.exp(-3.1*t)*(1-ease((t-.45)/.55)));
      const extinction = 1.40*Math.exp(-.87*t);
      for (const [slope, spread, brightness, end] of rays) {
        addShaft(half+slope*fanWidth, .59+spread*fanWidth*1.16,
          brightness * (1-ease((t/end-.35)/.65)) * extinction);
      }
      for (let y=0; y<texture.height; y++) {
        if (column[y] < .001) continue;
        const index = (y*texture.width + x)*4;
        bitmap.data[index] = bitmap.data[index+1] = bitmap.data[index+2] = 255;
        bitmap.data[index+3] = exposure[Math.min(2048, (column[y]*256+.5) | 0)];
      }
    }
    ctx.putImageData(bitmap, 0, 0);
    return texture;
  }

  function makeGlow() {
    const texture = document.createElement("canvas");
    texture.width = texture.height = 128;
    const ctx = texture.getContext("2d");
    const glow = ctx.createRadialGradient(64,64,0,64,64,64);
    for (const [position, opacity] of [[0,1], [.048,.96], [.12,.58], [.25,.23], [.49,.063], [.77,.014], [1,0]]) {
      glow.addColorStop(position, "rgba(255,255,255,"+opacity+")");
    }
    ctx.fillStyle = glow;
    ctx.fillRect(0,0,128,128);
    return texture;
  }

  window.createShatterLight = function createShatterLight(canvas) {
    const ctx = canvas.getContext("2d", {alpha: true});
    if (!ctx) return {draw() {}, clear() {}};
    const fanTextures = fans.map(makeFan);
    const glow = makeGlow();
    let dirty = false;

    function clear() {
      if (!dirty) return;
      ctx.setTransform(1,0,0,1,0,0);
      ctx.clearRect(0,0,canvas.width,canvas.height);
      dirty = false;
    }

    function paintGlow(x, y, tilt, width, height, opacity) {
      if (opacity <= .002) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(tilt);
      ctx.globalAlpha = clamp(opacity);
      ctx.drawImage(glow, -width/2, -height/2, width, height);
      ctx.restore();
    }

    function drawSeam(cx, cy, radius, arc, sign, gate, headGate) {
      if (arc < .0001) return;
      const length = sign*arc;
      // An angular gradient is evaluated along the short trailing section.
      // The tail stops at the ignition point even during the very first frames.
      ctx.lineCap = "round";
      ctx.globalAlpha = gate;
      ctx.lineWidth = Math.max(.85, radius*.0055);
      ctx.strokeStyle = "rgba(255,255,255,.40)";
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, length, sign < 0);
      ctx.stroke();
      const segments = 17;
      const trail = Math.min(arc, .66);
      for (let i=0; i<segments; i++) {
        const decay = 1-i/segments;
        ctx.lineWidth = Math.max(1, radius*.009)*(.57+.85*decay);
        ctx.globalAlpha = gate * decay*decay*.88;
        ctx.strokeStyle = "#fff";
        ctx.beginPath();
        ctx.arc(cx, cy, radius, length-sign*trail*(i+1)/segments,
          length-sign*trail*i/segments, sign < 0);
        ctx.stroke();
      }
      const hx = cx + Math.cos(length)*radius, hy = cy + Math.sin(length)*radius;
      paintGlow(hx,hy,length,radius*.45,radius*.43, headGate*.72);
      paintGlow(hx,hy,length,radius*.075,radius*.19,headGate*.98);
      paintGlow(hx,hy,length,radius*.22,Math.max(2,radius*.018),headGate*.74);
    }

    // A hot central spine only appears inside the four largest fans. Its short
    // white body rolls off into the existing long shafts without a hard tip.
    function paintCore(length, halfWidth, lift, opacity) {
      const falloff = ctx.createLinearGradient(0,0,length,0);
      for (const [stop, alpha] of [[0,1],[.34,1],[.65,.84],[.86,.32],[1,0]]) {
        falloff.addColorStop(stop, "rgba(255,255,255,"+alpha+")");
      }
      ctx.globalAlpha = clamp(opacity);
      ctx.fillStyle = falloff;
      ctx.beginPath();
      ctx.moveTo(0, -halfWidth*.58);
      ctx.lineTo(length*.22, lift*.22-halfWidth);
      ctx.lineTo(length, lift);
      ctx.lineTo(length*.41, lift*.41+halfWidth*.74);
      ctx.lineTo(0,halfWidth*.58);
      ctx.closePath();
      ctx.fill();
    }

    function paintAperture(index, front, travel, release, gate, geometry) {
      const [degrees, tilt, reach, power] = apertures[index];
      const angle = degrees/360*turn;
      const behind = front-travel;
      if (behind <= 0) return;
      const born = ease(behind/.12);
      const escape = ease(behind/.27);
      const fresh = Math.exp(-Math.max(0,behind-.16)*2.0);
      // Some apertures remain open. Others fade into the original black field.
      const hero = ease((power-.78)/.10);
      const sustained = .10 + .31*power*power + .61*hero;
      const energy = gate * born * power * (sustained + (1-sustained)*fresh + .59*release);
      if (energy < .006) return;
      const {cx, cy, radius, width, height} = geometry;
      const originX = cx + radius*Math.cos(angle), originY = cy + radius*Math.sin(angle);
      const direction = angle + tilt;
      const dx = Math.cos(direction), dy = Math.sin(direction);
      const toSide = Math.abs(dx) > .0001 ? ((dx>0 ? width : 0)-originX)/dx : Infinity;
      const toEnd = Math.abs(dy) > .0001 ? ((dy>0 ? height : 0)-originY)/dy : Infinity;
      const toEdge = Math.min(toSide, toEnd);
      const initialReach = Math.max(radius*.3, Math.min(toEdge*1.2, radius*1.75*reach));
      const rayLength = (.13+.87*escape) * (initialReach + release*Math.max(radius*.45, toEdge*1.55 - initialReach));
      const fanHeight = rayLength * (.25 + .12*(index%3)) * (1+.23*hero*escape+.48*release);
      const texture = fanTextures[index%fanTextures.length];
      ctx.save();
      ctx.translate(originX, originY);
      ctx.rotate(direction);
      if (index%3===1) ctx.scale(1,-1);
      ctx.globalAlpha = clamp(energy*(1+.58*hero+.20*fresh));
      ctx.drawImage(texture, 0, -fanHeight/2, rayLength, fanHeight);
      if (hero > 0) {
        // The inner half of the fan exceeds display white long before the
        // outer dust turns bright; a second exposure preserves that hierarchy.
        ctx.globalAlpha = clamp(energy*hero*(.82+.25*release));
        ctx.drawImage(texture, 0, -fanHeight*.29, rayLength*.60, fanHeight*.58);
        const coreLength = Math.min(rayLength*.77,radius*(.65+.42*release));
        const coreWidth = Math.max(1,radius*(.009+.008*release))*(.72+.28*escape);
        paintCore(coreLength,coreWidth,coreLength*(index%3-1)*.027,energy*hero*1.42);
      }
      ctx.restore();
      if (hero > 0) {
        const offset = radius*(.13+.06*release)*escape;
        paintGlow(originX+dx*offset,originY+dy*offset,direction,
          radius*(.88+.32*release),radius*(.34+.23*release),energy*hero*.95);
      }
      paintGlow(originX,originY,direction, radius*(.15+.25*power), radius*(.10+.16*power),energy*(.88+.37*hero));
    }

    function drawSlitFan(x, y, direction, length, width, energy, texture, flip) {
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(direction);
      if (flip) ctx.scale(1,-1);
      ctx.globalAlpha = clamp(energy);
      ctx.drawImage(fanTextures[texture], 0, -width/2, length, width);
      ctx.restore();
    }

    function paintSplitSlits(front, release, gate, geometry) {
      const {cx,cy,radius} = geometry;
      for (const slit of splitSlits) {
        const behind = front-slit.travel;
        if (behind <= 0) continue;
        const ignition = ease(behind/.105);
        const extent = ease(behind/.27);
        const recent = Math.exp(-Math.max(0,behind-.15)*1.65);
        const energy = gate*ignition*slit.power*(.68+.39*recent+.32*release);
        if (energy < .006) continue;
        const x = cx+radius*Math.cos(slit.angle), y = cy+radius*Math.sin(slit.angle);
        const length = radius*slit.reach*(.14+.86*extent)*(1+.69*release);
        const width = length*slit.width*(.78+.30*extent+.24*release);
        drawSlitFan(x,y,slit.direction,length,width,energy,slit.texture,slit.flip);
      }
    }

    function paintFractureLight(light, release, gate, geometry) {
      const {x,y,angle,energy} = light;
      const strength = gate*clamp(energy);
      if (strength < .007) return;
      const {cx,cy,radius} = geometry;
      const px = cx+x*radius, py = cy+y*radius;
      // The source coordinates remain fixed for each fissure as more sources
      // wake up. Its fan therefore keeps the same direction throughout a replay.
      const variety = .5+.5*Math.sin(angle*7.0+x*9.1+y*5.4);
      const heading = angle + (variety-.5)*.22;
      const projection = x*Math.cos(heading)+y*Math.sin(heading);
      const toRim = Math.max(0, Math.sqrt(Math.max(0,1-x*x-y*y+projection*projection))-projection);
      const opening = ease(energy/.70);
      const length = radius*(toRim+.59+1.17*variety)*(.13+.87*opening)*(1+.45*release);
      const width = length*(.080+.105*variety);
      const texture = Math.min(3,Math.floor(variety*4));
      drawSlitFan(px,py,heading,length,width,strength*(.83+.27*release),texture,variety<.5);
      paintGlow(px,py,heading,radius*.18,radius*.12,strength*.72);
    }

    function draw({sweep, release, time, variant, cx, cy, radius, fractureLights}) {
      clear();
      if (time <= 0 || radius <= 0 || (sweep <= 0 && release <= 0)) return;
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!width || !height) return;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.65, Math.sqrt(1900000 / (width*height)));
      const pixelsX = Math.max(1,Math.round(width*ratio)), pixelsY = Math.max(1,Math.round(height*ratio));
      if (canvas.width !== pixelsX) canvas.width = pixelsX;
      if (canvas.height !== pixelsY) canvas.height = pixelsY;
      ctx.setTransform(pixelsX/width,0,0,pixelsY/height,0,0);
      ctx.globalCompositeOperation = "lighter";
      const gate = ease(time/.12);
      const split = variant === "b";
      const arc = clamp(sweep) * (split ? Math.PI : turn);
      const geometry = {cx, cy, radius, width, height};
      if (split && arc>0) {
        paintSplitSlits(arc,clamp(release),gate,geometry);
        if (fractureLights) {
          for (const light of fractureLights) paintFractureLight(light,clamp(release),gate,geometry);
        }
      }
      for (let i=0; i<apertures.length; i++) {
        const angle = apertures[i][0]/360*turn;
        const travel = split ? Math.min(angle,turn-angle) : angle;
        paintAperture(i, arc, travel, clamp(release), gate, geometry);
      }
      const headGate = split ? gate * (.5+.5*ease(Math.min(arc,Math.PI-arc)/.16)) : gate;
      drawSeam(cx, cy, radius, arc, 1, gate, headGate);
      if (split) drawSeam(cx, cy, radius, arc, -1, gate, headGate);
      dirty = true;
    }
    return {draw, clear};
  };
})();
