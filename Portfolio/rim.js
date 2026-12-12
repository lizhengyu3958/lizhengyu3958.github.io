/* phase is in radians, clockwise from the rightmost point of the sphere. */
(() => {
  'use strict';

  const TAU = 2 * Math.PI;
  const radiusFraction = 0.36;
  const vertexSource = `
    attribute vec2 aPosition;
    void main() { gl_Position = vec4(aPosition, 0.0, 1.0); }
  `;

  const fragmentSource = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    uniform vec2 uResolution;
    uniform float uPhase;
    uniform float uIgnition;
    uniform float uTargetMix;
    uniform float uPixelWidth;

    float gaussian(float x) { return exp(-x*x); }
    float sector(vec2 a, float angle, float tightness) {
      return exp(-tightness * (1.0 - dot(a, vec2(cos(angle), sin(angle)))));
    }
    float noiseHash(vec2 p) {
      vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
      q += dot(q, q.yzx + 33.33);
      return fract((q.x + q.y) * q.z);
    }
    float softNoise(vec2 p) {
      vec2 i = floor(p), f = fract(p);
      f = f*f*(3.0-2.0*f);
      return mix(mix(noiseHash(i), noiseHash(i+vec2(1.0, 0.0)), f.x),
                 mix(noiseHash(i+vec2(0.0, 1.0)), noiseHash(i+1.0), f.x), f.y);
    }
    float silverAt(vec2 p, vec2 dir, float d, float angle, float ignition) {
      vec2 drift = vec2(cos(angle), sin(angle));
      float head = sector(dir, angle, mix(28.0, 165.0, ignition));
      float tail = sector(dir, angle - 0.32*(1.0-ignition), 4.5);
      float opposite = sector(dir, angle + 2.86, 6.0);
      float fixedTop = sector(dir, -2.19, 2.8);
      float fixedBase = sector(dir, 0.98, 4.8);
      float broad = 0.82*tail + 0.33*fixedTop + 0.20*fixedBase + 0.17*opposite;
      float flux = 0.027 + 0.66*head + 0.70*broad;
      float coarseness = softNoise(dir*8.0 + 0.60*drift);
      float grain = softNoise(dir*60.0 - drift);
      float edge = d - 0.0017*(grain-0.5) - 0.002*(coarseness-0.5);
      float px = uPixelWidth;

      // An optically thin rim, with a narrow falloff onto the dark face.
      float feather = mix(0.61, 1.0, coarseness);
      float coreWidth = max(0.0027, 0.70*px);
      float core = gaussian(edge/coreWidth) * flux * (0.96 + 0.44*grain);
      float inward = exp(min(edge, 0.0) / (0.009 + 0.006*tail));
      float outward = exp(-max(edge, 0.0) / (0.017 + 0.013*coarseness));
      float shoulder = inward*outward * flux * feather * 0.58;

      // Two skimming filaments part and meet along the brightest crescent.
      float split = 0.004 + 0.014*coarseness*coarseness;
      float outerFilament = gaussian((edge-split) / max(0.0025, 0.75*px))
                          * (0.12+0.23*grain) * broad;
      float innerFilament = gaussian((edge + 0.006+0.005*grain) / max(0.0024, 0.65*px))
                          * 0.15 * (head + opposite) * feather;

      float mist = softNoise(dir*23.0 + vec2(5.0*d, -9.0*d) + 0.55*drift);
      float air = gaussian(max(edge, 0.0)/(0.061 + 0.032*coarseness))
                * smoothstep(-0.005, 0.015, edge)
                * (0.042 + 0.14*mist) * (0.23*fixedTop + 0.88*tail + 0.18*opposite);

      // The final point shines from the surface; its halo falls mostly outside.
      vec2 toSpark = p - drift;
      float sparkDistance = length(toSpark);
      float glint = ignition * (1.75*gaussian(sparkDistance / max(0.012, 1.35*px))
                    + 0.84*exp(-sparkDistance/0.047));
      float radiant = (core + shoulder + outerFilament + innerFilament + air + glint)
                    * smoothstep(-0.105, -0.042, d);
      return 1.0-exp(-radiant);
    }
    void main() {
      float radius = min(uResolution.x, uResolution.y) * 0.36;
      vec2 p = (gl_FragCoord.xy - uResolution*0.5) / radius;
      p.y = -p.y;
      float r = length(p), d = r - 1.0;
      if (d < -0.105 || d > 0.32) {
        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
        return;
      }
      vec2 dir = p/r;
      float silver = silverAt(p, dir, d, uPhase, uIgnition);
      if (uTargetMix > 0.0) {
        // Blend the two lit images, so coincident highlights keep their exposure.
        silver = mix(silver, silverAt(p, dir, d, 0.0, 1.0), uTargetMix);
      }
      gl_FragColor = vec4(vec3(silver), 1.0);
    }
  `;

  function createProgram(gl) {
    const program = gl.createProgram();
    const shaders = [];
    try {
      for (const [kind, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
        const shader = gl.createShader(kind);
        shaders.push(shader);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
          throw new Error(gl.getShaderInfoLog(shader));
        }
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(gl.getProgramInfoLog(program));
      }
      return program;
    } catch (error) {
      gl.deleteProgram(program);
      throw error;
    } finally {
      shaders.forEach(shader => gl.deleteShader(shader));
    }
  }

  function shaderPainter(gl) {
    const program = createProgram(gl);
    const vertices = gl.createBuffer();
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
    const attribute = gl.getAttribLocation(program, 'aPosition');
    gl.enableVertexAttribArray(attribute);
    gl.vertexAttribPointer(attribute, 2, gl.FLOAT, false, 0, 0);
    const resolution = gl.getUniformLocation(program, 'uResolution');
    const phase = gl.getUniformLocation(program, 'uPhase');
    const ignition = gl.getUniformLocation(program, 'uIgnition');
    const targetMix = gl.getUniformLocation(program, 'uTargetMix');
    const pixelWidth = gl.getUniformLocation(program, 'uPixelWidth');
    return {
      draw(width, height, cssRadius, angle, amount, mix) {
        gl.viewport(0, 0, width, height);
        gl.uniform2f(resolution, width, height);
        gl.uniform1f(phase, angle);
        gl.uniform1f(ignition, amount);
        gl.uniform1f(targetMix, mix);
        gl.uniform1f(pixelWidth, 1 / cssRadius);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      },
      dispose() {
        gl.deleteBuffer(vertices);
        gl.deleteProgram(program);
      }
    };
  }

  // A 2D path uses the same angular illumination on devices without WebGL.
  function canvasPainter(context) {
    const sector = (delta, focus) => Math.exp(-focus * (1 - Math.cos(delta)));
    let target = null, targetCssRadius = 0;

    function paintRing(ctx, width, height, cssRadius, angle, amount) {
      const radius = Math.min(width, height) * radiusFraction;
      const ratio = radius / cssRadius;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, width, height);
      ctx.translate(width/2, height/2);
      const segments = Math.ceil(Math.max(80, cssRadius));
      const step = TAU/segments;
      for (const [spread, strength] of [[0.035, 0.07], [0.012, 0.24], [0.0032, 1.05]]) {
        ctx.lineWidth = Math.max(1.15*ratio, 2*radius*spread);
        for (let i = 0; i < segments; i++) {
          const t = i*step, middle = t + step/2;
          const head = sector(middle - angle, 28 + amount*137);
          const intensity = 0.027 + 0.66*head + 0.57*sector(middle-angle+0.32*(1-amount), 4.5)
                          + 0.23*sector(middle+2.19, 2.8) + 0.14*sector(middle-0.98,4.8)
                          + 0.12*sector(middle-angle-2.86, 6);
          const gray = Math.round(255 * (1 - Math.exp(-strength*intensity)));
          ctx.strokeStyle = 'rgb('+gray+','+gray+','+gray+')';
          ctx.beginPath();
          ctx.arc(0, 0, radius, t, t + step + 0.001);
          ctx.stroke();
        }
      }
      if (amount > 0) {
        const x = radius*Math.cos(angle), y = radius*Math.sin(angle);
        const size = Math.max(5*ratio, radius*0.09);
        const glow = ctx.createRadialGradient(x,y,0,x,y,size);
        glow.addColorStop(0, 'rgba(255,255,255,'+amount+')');
        glow.addColorStop(0.14, 'rgba(245,245,245,'+amount*0.70+')');
        glow.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = glow;
        ctx.fillRect(x-size, y-size, 2*size, 2*size);
      }
    }

    return {
      draw(width, height, cssRadius, angle, amount, targetMix) {
        paintRing(context, width, height, cssRadius, angle, amount);
        if (targetMix <= 0) return;
        // The fixed ignition picture only changes when the canvas is resized.
        if (!target || target.width !== width || target.height !== height || targetCssRadius !== cssRadius) {
          target = document.createElement('canvas');
          target.width = width;
          target.height = height;
          targetCssRadius = cssRadius;
          paintRing(target.getContext('2d', {alpha: false}), width, height, cssRadius, 0, 1);
        }
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.globalAlpha = targetMix;
        context.drawImage(target, 0, 0);
        context.globalAlpha = 1;
      },
      dispose() { target = null; }
    };
  }

  window.createRimRenderer = function createRimRenderer(canvas) {
    let painter = null, fallback = null, lastDraw = null;
    let gl = null;
    try {
      gl = canvas.getContext('webgl', {alpha: false, antialias: false, depth: false, stencil: false});
      if (gl) painter = shaderPainter(gl);
    } catch { /* A native 2D painter is available below. */ }

    function setupFallback() {
      if (painter) painter.dispose();
      if (gl) {
        // A canvas with a WebGL context cannot be rebound to a 2D context.
        fallback = canvas.cloneNode(false);
        fallback.removeAttribute('id');
        fallback.style.pointerEvents = 'none';
        canvas.after(fallback);
        canvas.style.visibility = 'hidden';
      }
      const context = (fallback || canvas).getContext('2d', {alpha: false});
      if (!context) {
        if (fallback) fallback.remove();
        fallback = null;
        canvas.style.visibility = '';
        throw new Error('Canvas rendering is unavailable');
      }
      painter = canvasPainter(context);
    }
    if (!painter) setupFallback();

    function draw(phaseRadians, ignitionProgress, devicePixelRatio = window.devicePixelRatio || 1, targetMix = 0) {
      lastDraw = [phaseRadians, ignitionProgress, devicePixelRatio, targetMix];
      if (!painter) return;
      const current = fallback || canvas;
      const cssWidth = canvas.clientWidth, cssHeight = canvas.clientHeight;
      if (!cssWidth || !cssHeight) return;
      const ratio = Math.max(0.5, Math.min(devicePixelRatio, 2, 1536/Math.max(cssWidth,cssHeight)));
      const width = Math.round(cssWidth*ratio), height = Math.round(cssHeight*ratio);
      if (current.width !== width) current.width = width;
      if (current.height !== height) current.height = height;
      painter.draw(width, height, Math.min(cssWidth, cssHeight)*radiusFraction,
        phaseRadians, Math.max(0,Math.min(1,ignitionProgress)), targetMix);
    }
    function onLoss(event) {
      event.preventDefault();
      if (!fallback) setupFallback();
      if (lastDraw) draw(...lastDraw);
    }
    function onRestore() {
      try {
        const restored = shaderPainter(gl);
        if (painter) painter.dispose();
        painter = restored;
        if (fallback) fallback.remove();
        fallback = null;
        canvas.style.visibility = '';
        if (lastDraw) draw(...lastDraw);
      } catch { /* Keep the active 2D rendition until the next context restoration. */ }
    }
    canvas.addEventListener('webglcontextlost', onLoss);
    canvas.addEventListener('webglcontextrestored', onRestore);
    return {
      draw,
      dispose() {
        canvas.removeEventListener('webglcontextlost', onLoss);
        canvas.removeEventListener('webglcontextrestored', onRestore);
        if (painter) painter.dispose();
        if (fallback) fallback.remove();
        canvas.style.visibility = '';
        painter = null;
      }
    };
  };
})();
