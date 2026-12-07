(() => {
  const STORAGE_KEY = 'retrotitles-upscaler-settings';

  const PRESETS = {
    'arcade-hdr': {
      pipeline: 'webgl2',
      shader: 'cas',
      hdrMode: 'auto-hdr',
      hdrPeak: 65,
      sharpness: 68,
      vibrance: 24,
      scanlines: 0,
      contrast: 106,
      brightness: 102
    },
    'pixel-smooth': {
      pipeline: 'webgl2',
      shader: 'xbr',
      hdrMode: 'auto-hdr',
      hdrPeak: 40,
      sharpness: 45,
      vibrance: 18,
      scanlines: 0,
      contrast: 104,
      brightness: 100
    },
    'crt-trinitron': {
      pipeline: 'webgl2',
      shader: 'crt',
      hdrMode: 'hdr-vivid',
      hdrPeak: 78,
      sharpness: 52,
      vibrance: 28,
      scanlines: 58,
      contrast: 108,
      brightness: 108
    },
    'pixel-raw': {
      pipeline: 'webgl2',
      shader: 'nearest',
      hdrMode: 'off',
      hdrPeak: 0,
      sharpness: 0,
      vibrance: 0,
      scanlines: 0,
      contrast: 100,
      brightness: 100
    },
    'default-graphics': {
      pipeline: 'webgl2',
      shader: 'none',
      hdrMode: 'off',
      hdrPeak: 0,
      sharpness: 0,
      vibrance: 0,
      scanlines: 0,
      contrast: 100,
      brightness: 100
    },
    native: {
      pipeline: 'native',
      shader: 'bicubic',
      hdrMode: 'off',
      hdrPeak: 0,
      sharpness: 0,
      vibrance: 0,
      scanlines: 0,
      contrast: 100,
      brightness: 100
    }
  };

  const isIOSWebKit = () => {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    const touchPoints = navigator.maxTouchPoints || 0;
    return /iPad|iPhone|iPod/i.test(ua) ||
      (navigator.platform === 'MacIntel' && touchPoints > 1) ||
      (/Macintosh/i.test(ua) && touchPoints > 1 && /AppleWebKit/i.test(ua));
  };
  const isSafariWebKit = () => {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent || '';
    return isIOSWebKit() || (/Safari/i.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|Android/i.test(ua));
  };

  window.__retrotitlesIsIOSWebKit = isIOSWebKit;
  window.__retrotitlesIsSafariWebKit = isSafariWebKit;

  const IOS_DEFAULT_CONFIG = {
    preset: 'arcade-hdr',
    ...PRESETS['arcade-hdr'],
    fpsBoost: false,
    smoothStrength: 65,
    dprCap: '1x',
    perfHudMode: 'compact',
    autoSystemPresets: true
  };

  const DEFAULT_CONFIG = isIOSWebKit() ? IOS_DEFAULT_CONFIG : {
    preset: 'arcade-hdr',
    ...PRESETS['arcade-hdr'],
    fpsBoost: false,
    smoothStrength: 65,
    dprCap: 'native',
    perfHudMode: 'compact',
    autoSystemPresets: true
  };

  const VISUAL_KEYS = ['preset', 'pipeline', 'shader', 'hdrMode', 'hdrPeak', 'sharpness', 'vibrance', 'scanlines', 'contrast', 'brightness'];
  const GLOBAL_KEYS = ['fpsBoost', 'smoothStrength', 'dprCap', 'perfHudMode', 'autoSystemPresets'];

  const SYSTEM_DEFAULT_PRESETS = {
    nes: 'crt-trinitron',
    snes: 'crt-trinitron',
    segaMD: 'crt-trinitron',
    segaMS: 'crt-trinitron',
    segaCD: 'crt-trinitron',
    sega32x: 'crt-trinitron',
    segaSaturn: 'crt-trinitron',
    pce: 'crt-trinitron',
    pcfx: 'crt-trinitron',
    psx: 'crt-trinitron',
    n64: 'crt-trinitron',
    atari2600: 'crt-trinitron',
    atari5200: 'crt-trinitron',
    atari7800: 'crt-trinitron',
    coleco: 'crt-trinitron',
    arcade: 'crt-trinitron',
    mame: 'crt-trinitron',
    fbneo: 'crt-trinitron',
    '3do': 'crt-trinitron',
    jaguar: 'crt-trinitron',
    gb: 'pixel-raw',
    gbc: 'pixel-raw',
    gba: 'pixel-raw',
    nds: 'pixel-raw',
    psp: 'pixel-raw',
    lynx: 'pixel-raw',
    ngp: 'pixel-raw',
    ws: 'pixel-raw',
    vb: 'pixel-raw',
    segaGG: 'pixel-raw',
    rpgm: 'pixel-smooth',
    vn: 'arcade-hdr',
    renpy: 'arcade-hdr',
    unity: 'arcade-hdr',
    unreal: 'arcade-hdr',
    godot: 'arcade-hdr',
    v86: 'arcade-hdr'
  };

  const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const isSafeKey = k => typeof k === 'string' && k.length > 0 && !FORBIDDEN_KEYS.has(k);

  function pickKeys(obj, keys) {
    const out = {};
    for (const k of keys) {
      if (obj && Object.prototype.hasOwnProperty.call(obj, k) && obj[k] !== undefined) out[k] = obj[k];
    }
    return out;
  }

  function readStore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return { global: { ...DEFAULT_CONFIG }, systemPresets: {} };
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return { global: { ...DEFAULT_CONFIG }, systemPresets: {} };
      const sysMap = {};
      if (parsed.systemPresets && typeof parsed.systemPresets === 'object' && !Array.isArray(parsed.systemPresets)) {
        for (const [k, v] of Object.entries(parsed.systemPresets)) {
          if (isSafeKey(k) && v && typeof v === 'object' && !Array.isArray(v)) {
            sysMap[k] = pickKeys(v, VISUAL_KEYS);
          }
        }
      }
      const globalPart = parsed.global && typeof parsed.global === 'object' ? parsed.global : parsed;
      return {
        global: { ...DEFAULT_CONFIG, ...pickKeys(globalPart, [...VISUAL_KEYS, ...GLOBAL_KEYS]) },
        systemPresets: sysMap
      };
    } catch (e) {
      return { global: { ...DEFAULT_CONFIG }, systemPresets: {} };
    }
  }

  function writeStore(store) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        ...store.global,
        global: store.global,
        systemPresets: store.systemPresets
      }));
    } catch (e) {}
  }

  const VERT_SRC = `#version 300 es
    in vec2 aPos;
    in vec2 aUv;
    out vec2 vUv;
    void main() {
      vUv = aUv;
      gl_Position = vec4(aPos, 0.0, 1.0);
    }
  `;

  const FRAG_SRC = `#version 300 es
    precision highp float;

    uniform sampler2D uTex;
    uniform sampler2D uPrev;
    uniform float uPrevMix;
    uniform vec2 uSrcSize;
    uniform vec2 uDstSize;
    uniform int uShaderMode;   // 0=nearest, 1=bicubic, 2=cas, 3=xbr, 4=crt, 5=none
    uniform int uHdrMode;      // 0=off, 1=auto-hdr, 2=vivid, 3=cinema
    uniform float uSharpness;  // 0..1
    uniform float uHdrPeak;    // 0..1
    uniform float uVibrance;   // 0..1
    uniform float uScanlines;  // 0..1
    uniform float uContrast;   // 0.5..1.5
    uniform float uBrightness; // 0.5..1.5

    in vec2 vUv;
    out vec4 fragColor;

    vec3 fetchCur(vec2 uv) {
      return texture(uTex, clamp(uv, vec2(0.0), vec2(1.0))).rgb;
    }

    float luma(vec3 c) {
      return dot(c, vec3(0.2126, 0.7152, 0.0722));
    }

    // Catmull-Rom Bicubic weight
    float cubicWeight(float x) {
      x = abs(x);
      if (x <= 1.0) return 1.5 * x * x * x - 2.5 * x * x + 1.0;
      if (x < 2.0) return -0.5 * x * x * x + 2.5 * x * x - 4.0 * x + 2.0;
      return 0.0;
    }

    vec3 sampleBicubic(vec2 uv, vec2 texSize) {
      vec2 invSize = 1.0 / max(texSize, vec2(1.0));
      vec2 coord = uv * texSize - 0.5;
      vec2 base = floor(coord);
      vec2 f = coord - base;
      vec3 sum = vec3(0.0);
      float weightSum = 0.0;
      for (int y = -1; y <= 2; y++) {
        float wy = cubicWeight(float(y) - f.y);
        for (int x = -1; x <= 2; x++) {
          float wx = cubicWeight(float(x) - f.x);
          float w = wx * wy;
          vec2 sampleUv = (base + vec2(float(x), float(y)) + 0.5) * invSize;
          sum += fetchCur(sampleUv) * w;
          weightSum += w;
        }
      }
      return clamp(sum / max(weightSum, 0.0001), 0.0, 1.0);
    }

    // Contrast Adaptive Sharpening
    vec3 applyCAS(vec2 uv, vec2 texSize, vec3 baseColor, float amount) {
      vec2 px = 1.0 / max(texSize, vec2(1.0));
      vec3 n = fetchCur(uv + vec2(0.0, -px.y));
      vec3 s = fetchCur(uv + vec2(0.0, px.y));
      vec3 w = fetchCur(uv + vec2(-px.x, 0.0));
      vec3 e = fetchCur(uv + vec2(px.x, 0.0));
      vec3 mn = min(baseColor, min(min(n, s), min(w, e)));
      vec3 mx = max(baseColor, max(max(n, s), max(w, e)));
      vec3 amp = clamp(min(mn, 1.0 - mx) / max(mx, vec3(0.001)), 0.0, 1.0);
      amp = sqrt(amp);
      float peak = -1.0 / mix(7.5, 3.6, amount);
      vec3 weight = amp * peak;
      vec3 rcp = 1.0 / (1.0 + 4.0 * weight);
      vec3 result = (baseColor + (n + s + w + e) * weight) * rcp;
      return clamp(mix(baseColor, result, amount), 0.0, 1.0);
    }

    // Edge-Aware xBR-inspired pixel upscale
    vec3 sampleEdgeXBR(vec2 uv, vec2 texSize) {
      vec2 px = 1.0 / max(texSize, vec2(1.0));
      vec2 coord = uv * texSize;
      vec2 f = fract(coord) - 0.5;
      vec2 center = (floor(coord) + 0.5) * px;

      vec3 c  = fetchCur(center);
      vec3 t  = fetchCur(center + vec2(0.0, -px.y));
      vec3 b  = fetchCur(center + vec2(0.0, px.y));
      vec3 l  = fetchCur(center + vec2(-px.x, 0.0));
      vec3 r  = fetchCur(center + vec2(px.x, 0.0));
      vec3 tl = fetchCur(center + vec2(-px.x, -px.y));
      vec3 tr = fetchCur(center + vec2(px.x, -px.y));
      vec3 bl = fetchCur(center + vec2(-px.x, px.y));
      vec3 br = fetchCur(center + vec2(px.x, px.y));

      float dDiag1 = length(tl - br);
      float dDiag2 = length(tr - bl);
      float dEdgeTB = length(t - b);
      float dEdgeLR = length(l - r);

      vec3 smoothSample = sampleBicubic(uv, texSize);
      vec3 cornerBlend = c;
      if (dDiag1 + 0.08 < dDiag2 && length(t - l) < 0.25 && f.x < 0.0 && f.y < 0.0) {
        cornerBlend = mix(c, mix(t, l, 0.5), 0.65);
      } else if (dDiag2 + 0.08 < dDiag1 && length(t - r) < 0.25 && f.x > 0.0 && f.y < 0.0) {
        cornerBlend = mix(c, mix(t, r, 0.5), 0.65);
      } else if (dDiag2 + 0.08 < dDiag1 && length(b - l) < 0.25 && f.x < 0.0 && f.y > 0.0) {
        cornerBlend = mix(c, mix(b, l, 0.5), 0.65);
      } else if (dDiag1 + 0.08 < dDiag2 && length(b - r) < 0.25 && f.x > 0.0 && f.y > 0.0) {
        cornerBlend = mix(c, mix(b, r, 0.5), 0.65);
      } else if (min(dEdgeTB, dEdgeLR) > 0.16) {
        cornerBlend = mix(c, smoothSample, 0.45);
      }
      return clamp(mix(smoothSample, cornerBlend, 0.72), 0.0, 1.0);
    }

    // ACES Filmic Curve + Auto-HDR Highlight Expansion
    vec3 acesFilmic(vec3 x) {
      const float a = 2.51;
      const float b = 0.03;
      const float c = 2.43;
      const float d = 0.59;
      const float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    vec3 applyHDR(vec3 col, vec2 uv, vec2 texSize, int mode, float peak, float vibrance) {
      if (mode == 0 && vibrance <= 0.001) return col;

      float lum = luma(col);
      float maxC = max(col.r, max(col.g, col.b));
      float minC = min(col.r, min(col.g, col.b));
      float sat = maxC - minC;
      float vibWeight = (1.0 - sat) * vibrance * 0.9;
      col = mix(vec3(lum), col, 1.0 + vibWeight);

      if (mode == 0) return clamp(col, 0.0, 1.0);

      vec2 px = 1.5 / max(texSize, vec2(1.0));
      vec3 blur = (
        fetchCur(uv + vec2(px.x, 0.0)) +
        fetchCur(uv - vec2(px.x, 0.0)) +
        fetchCur(uv + vec2(0.0, px.y)) +
        fetchCur(uv - vec2(0.0, px.y))
      ) * 0.25;
      float glowMask = smoothstep(0.55, 1.0, luma(blur));

      // Fast sRGB -> linear approximation (avoids expensive per-channel pow calls)
      vec3 lin = col * (col * (0.305306011 * col + 0.682171111) + 0.012522878);
      float expand = 1.0 + peak * (mode == 2 ? 1.75 : 1.25);
      float highlightKnee = smoothstep(0.28, 1.0, lum);
      lin *= mix(0.96, expand, highlightKnee);

      if (mode == 2) {
        lin = lin * mix(vec3(1.0), lin, 0.06);
        lin += blur * blur * glowMask * (0.18 * peak);
      } else if (mode == 3) {
        lin *= vec3(1.03, 1.0, 0.96);
        lin += blur * blur * glowMask * (0.10 * peak);
      } else {
        lin += blur * blur * glowMask * (0.14 * peak);
      }

      vec3 mapped = acesFilmic(lin * 1.15);
      vec3 s1 = sqrt(max(mapped, vec3(0.0)));
      vec3 s2 = sqrt(s1);
      vec3 s3 = sqrt(s2);
      return clamp(0.662002687 * s1 + 0.684122060 * s2 - 0.323583601 * s3 - 0.022541147 * mapped, 0.0, 1.0);
    }

    vec3 applyCRT(vec3 col, vec2 uv, vec2 srcSize, vec2 dstSize, float strength) {
      if (strength <= 0.001) return col;
      float scanPhase = uv.y * srcSize.y * 3.14159265;
      float beam = 0.5 + 0.5 * cos(scanPhase * 2.0);
      float lum = luma(col);
      float scanDepth = mix(0.45, 0.14, lum) * strength;
      col *= (1.0 - scanDepth * (1.0 - beam));

      float maskX = mod(floor(uv.x * dstSize.x), 3.0);
      vec3 grille = vec3(
        maskX < 0.5 ? 1.08 : 0.90,
        (maskX >= 0.5 && maskX < 1.5) ? 1.08 : 0.90,
        maskX >= 1.5 ? 1.08 : 0.90
      );
      col *= mix(vec3(1.0), grille, 0.42 * strength);
      return clamp(col * (1.0 + 0.16 * strength), 0.0, 1.0);
    }

    void main() {
      vec2 uv = vUv;

      if (uShaderMode == 4 && uScanlines > 0.05) {
        vec2 cc = uv - 0.5;
        float dist = dot(cc, cc) * (0.045 * uScanlines);
        uv = uv + cc * dist;
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
          fragColor = vec4(0.0, 0.0, 0.0, 1.0);
          return;
        }
      }

      vec3 color;
      if (uShaderMode == 0) {
        vec2 nearestUv = (floor(uv * uSrcSize) + 0.5) / max(uSrcSize, vec2(1.0));
        color = fetchCur(nearestUv);
      } else if (uShaderMode == 1) {
        color = sampleBicubic(uv, uSrcSize);
      } else if (uShaderMode == 2) {
        vec3 base = (uDstSize.x > uSrcSize.x * 1.15) ? sampleBicubic(uv, uSrcSize) : fetchCur(uv);
        color = applyCAS(uv, uSrcSize, base, max(0.15, uSharpness));
      } else if (uShaderMode == 3) {
        color = sampleEdgeXBR(uv, uSrcSize);
        if (uSharpness > 0.05) {
          color = applyCAS(uv, uSrcSize, color, uSharpness * 0.45);
        }
      } else if (uShaderMode == 5) {
        color = fetchCur(uv);
      } else {
        color = sampleBicubic(uv, uSrcSize);
        if (uSharpness > 0.05) {
          color = applyCAS(uv, uSrcSize, color, uSharpness * 0.35);
        }
      }

      // Single-fetch motion-weighted temporal smoothing when display refresh exceeds game frame rate
      if (uPrevMix < 0.999) {
        vec3 prevColor = texture(uPrev, clamp(uv, vec2(0.0), vec2(1.0))).rgb;
        float lumDiff = abs(luma(color) - luma(prevColor));
        float adaptiveMix = clamp(uPrevMix + smoothstep(0.18, 0.55, lumDiff) * (1.0 - uPrevMix) * 0.65, 0.0, 1.0);
        color = mix(prevColor, color, adaptiveMix);
      }

      color = applyHDR(color, uv, uSrcSize, uHdrMode, uHdrPeak, uVibrance);

      color = (color - 0.5) * uContrast + 0.5;
      color *= uBrightness;
      color = clamp(color, 0.0, 1.0);

      if (uShaderMode == 4 || uScanlines > 0.02) {
        color = applyCRT(color, uv, uSrcSize, uDstSize, uShaderMode == 4 ? max(0.35, uScanlines) : uScanlines);
      }

      fragColor = vec4(color, 1.0);
    }
  `;

  function compileShader(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const err = gl.getShaderInfoLog(shader);
      gl.deleteShader(shader);
      throw new Error('Shader compile failed: ' + err);
    }
    return shader;
  }

  function detectDisplayTierHz(fps) {
    if (!fps || fps < 15) return 60;
    if (fps >= 132) return 144;
    if (fps >= 105) return 120;
    if (fps >= 78) return 90;
    return 60;
  }

  class WebGL2Upscaler {
    constructor() {
      this.store = readStore();
      this.activeSystem = '';
      this.config = { ...this.store.global };
      this.active = false;
      this.rafId = 0;
      this.hostCanvas = null;
      this.iframe = null;
      this.playerBox = null;
      this.gl = null;
      this.program = null;
      this.texture = null;
      this.texPrev = null;
      this.texAllocW = 0;
      this.texAllocH = 0;
      this.prevAllocW = 0;
      this.prevAllocH = 0;

      // Zero-readback frame timing & pacing state
      this.framesUploaded = 0;
      this.lastSrcSeq = -1;
      this.lastNewAt = 0;
      this.prevTickAt = 0;
      this.displayIntervalMs = 1000 / 60;
      this.gameIntervalMs = 1000 / 60;
      this.lastFrameTimeMs = 16.7;
      this.avgFrameTimeMs = 16.7;
      this.maxFrameTimeMs = 16.7;
      this.windowFrameTimes = [];
      this.droppedFrames = 0;
      this.droppedWarmup = 0;
      this.onePercentLowFps = 0;
      this.avgShaderPassMs = 0;

      // Resize/layout & DOM discovery caches
      this.boxWidth = 800;
      this.boxHeight = 600;
      this.resizeObserver = null;
      this.docObserver = null;
      this.observedDoc = null;
      this.cachedSourceCanvas = null;
      this.visibleCanvases = [];
      this.lastVisibleCanvases = [];
      this.compositeCanvas = null;
      this.compositeCtx = null;
      this.lastCanvasScanAt = 0;
      this.lastLayoutKey = '';
      this.lastCssStateKey = '';
      this.needsRedraw = true;
      this.lastRenderedMix = 1;

      this.uniforms = {};
      this.tainted = false;
      this.layeredDomFallback = false;
      this.contextLost = false;
      this.glPreserveDrawingBuffer = true;
      this.activeTexFilter = 0;
      this.savedElementStyles = new Map();
      this.svgFilterMatrix = null;
      this.svgScanlineEl = null;
      this.boundContextCanvas = null;
      this.lastSourceCanvas = null;
      this.pendingCapture = null;

      // Real FPS measurement counters (never inflated/faked)
      this.frameCount = 0;
      this.gameFrameDelta = 0;
      this.lastSeqForFps = -1;
      this.fpsWindowStart = performance.now();
      this.lastTelemetryEmitAt = 0;
      this.measuredFps = 0;
      this.measuredGameFps = 0;
      this.telemetry = {
        status: 'Idle',
        fps: 0,
        gameFps: 0,
        onePercentLowFps: 0,
        droppedFrames: 0,
        shaderPassMs: 0,
        frameTimeMs: 0,
        maxFrameTimeMs: 0,
        displayHz: 60,
        sourceWidth: 0,
        sourceHeight: 0,
        outputWidth: 0,
        outputHeight: 0,
        scale: '1.0x',
        colorSpace: 'srgb',
        mode: 'native',
        smoothingActive: false,
        perfHudMode: this.config.perfHudMode || 'compact'
      };
      this.listeners = new Set();
    }

    onTelemetry(cb) {
      this.listeners.add(cb);
      cb(this.telemetry);
      return () => this.listeners.delete(cb);
    }

    emitTelemetry(patch = {}, force = false) {
      const now = performance.now();
      const statusChanged = patch.status && patch.status !== this.telemetry.status;
      const modeChanged = patch.mode && patch.mode !== this.telemetry.mode;
      this.telemetry = { ...this.telemetry, ...patch };
      if (!force && !statusChanged && !modeChanged && now - this.lastTelemetryEmitAt < 200) {
        return;
      }
      this.lastTelemetryEmitAt = now;
      this.listeners.forEach(cb => {
        try { cb(this.telemetry); } catch (e) {}
      });
    }

    resolveEffectiveConfig(system = this.activeSystem) {
      const g = { ...DEFAULT_CONFIG, ...this.store.global };
      if (!isSafeKey(system) || !g.autoSystemPresets) return g;
      const saved = Object.prototype.hasOwnProperty.call(this.store.systemPresets, system) ? this.store.systemPresets[system] : null;
      if (saved && typeof saved === 'object') {
        if (saved.preset && Object.prototype.hasOwnProperty.call(PRESETS, saved.preset)) {
          return { ...g, ...PRESETS[saved.preset], ...pickKeys(saved, VISUAL_KEYS) };
        }
        return { ...g, ...pickKeys(saved, VISUAL_KEYS) };
      }
      const recPreset = Object.prototype.hasOwnProperty.call(SYSTEM_DEFAULT_PRESETS, system) ? SYSTEM_DEFAULT_PRESETS[system] : null;
      if (recPreset && PRESETS[recPreset]) {
        return { ...g, ...PRESETS[recPreset], preset: recPreset };
      }
      return g;
    }

    getSystemProfileInfo() {
      const sys = this.activeSystem;
      if (!isSafeKey(sys)) return { system: '', autoEnabled: Boolean(this.config.autoSystemPresets), source: 'global' };
      if (!this.config.autoSystemPresets) return { system: sys, autoEnabled: false, source: 'global' };
      if (Object.prototype.hasOwnProperty.call(this.store.systemPresets, sys)) return { system: sys, autoEnabled: true, source: 'saved' };
      if (Object.prototype.hasOwnProperty.call(SYSTEM_DEFAULT_PRESETS, sys)) return { system: sys, autoEnabled: true, source: 'recommended' };
      return { system: sys, autoEnabled: true, source: 'global' };
    }

    setActiveSystem(system) {
      const nextSys = String(system || '').trim();
      this.activeSystem = isSafeKey(nextSys) ? nextSys : '';
      this.config = this.resolveEffectiveConfig(this.activeSystem);
      this.needsRedraw = true;
      this.lastLayoutKey = '';
      this.lastCssStateKey = '';
      this.syncCaptureFlagToIframe();
      this.applyCssFilterFallback(true);
      return this.getConfig();
    }

    resetSystemPreset(system = this.activeSystem) {
      const target = String(system || '').trim();
      if (isSafeKey(target) && Object.prototype.hasOwnProperty.call(this.store.systemPresets, target)) {
        delete this.store.systemPresets[target];
        writeStore(this.store);
      }
      this.config = this.resolveEffectiveConfig(this.activeSystem);
      this.needsRedraw = true;
      this.lastLayoutKey = '';
      this.lastCssStateKey = '';
      this.syncCaptureFlagToIframe();
      this.applyCssFilterFallback(true);
      return this.getConfig();
    }

    getConfig() {
      return { ...this.config };
    }

    getPresets() {
      return PRESETS;
    }

    updateConfig(patch) {
      const previousBoost = Boolean(this.config.fpsBoost);
      const prevPerfHudMode = this.config.perfHudMode;
      const patchKeys = Object.keys(patch || {});
      const hasVisualChange = Boolean(patch.preset) || patchKeys.some(k => VISUAL_KEYS.includes(k));

      // Apply global performance/HUD/system-auto flags
      for (const gk of GLOBAL_KEYS) {
        if (patch[gk] !== undefined) {
          this.store.global[gk] = patch[gk];
        }
      }

      if (hasVisualChange) {
        const baseVisual = isSafeKey(this.activeSystem) && this.store.global.autoSystemPresets
          ? pickKeys(this.resolveEffectiveConfig(this.activeSystem), VISUAL_KEYS)
          : pickKeys(this.store.global, VISUAL_KEYS);

        let nextVisual;
        if (patch.preset && Object.prototype.hasOwnProperty.call(PRESETS, patch.preset)) {
          nextVisual = { ...baseVisual, ...PRESETS[patch.preset], preset: patch.preset };
        } else {
          nextVisual = { ...baseVisual, ...pickKeys(patch, VISUAL_KEYS), preset: 'custom' };
        }

        if (isSafeKey(this.activeSystem) && this.store.global.autoSystemPresets) {
          this.store.systemPresets[this.activeSystem] = nextVisual;
        } else {
          Object.assign(this.store.global, nextVisual);
        }
      }

      this.config = this.resolveEffectiveConfig(this.activeSystem);
      if (previousBoost !== Boolean(this.config.fpsBoost)) this.resetFrameHistory();
      this.needsRedraw = true;
      this.lastLayoutKey = '';
      this.lastCssStateKey = '';
      writeStore(this.store);
      this.syncCaptureFlagToIframe();
      this.applyCssFilterFallback(true);
      if (prevPerfHudMode !== this.config.perfHudMode) {
        this.emitTelemetry({ perfHudMode: this.config.perfHudMode }, true);
      }
      return this.getConfig();
    }

    syncCaptureFlagToIframe() {
      try {
        const win = this.iframe?.contentWindow;
        if (win) win.__rtCaptureEnabled = !this.tainted && !this.contextLost;
      } catch (e) {}
    }

    initWebGL(canvas) {
      if (this.gl && this.hostCanvas === canvas && !this.contextLost && !this.gl.isContextLost()) return true;
      this.hostCanvas = canvas;
      if (canvas && this.boundContextCanvas !== canvas) {
        this.boundContextCanvas = canvas;
        canvas.addEventListener('webglcontextlost', event => {
          event.preventDefault();
          this.contextLost = true;
          this.restoreSourceVisibility();
          this.syncCaptureFlagToIframe();
          this.applyCssFilterFallback(true);
        });
        canvas.addEventListener('webglcontextrestored', () => {
          this.contextLost = false;
          this.gl = null;
          if (this.active && this.hostCanvas === canvas && this.config.pipeline === 'webgl2') {
            this.initWebGL(canvas);
            this.syncCaptureFlagToIframe();
            this.needsRedraw = true;
          }
        });
      }
      this.contextLost = false;
      const safari = isSafariWebKit();
      const ios = isIOSWebKit();
      const gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        desynchronized: !safari,
        powerPreference: ios ? 'default' : 'high-performance',
        preserveDrawingBuffer: true
      });
      if (!gl) return false;
      this.glPreserveDrawingBuffer = Boolean(gl.getContextAttributes?.()?.preserveDrawingBuffer);
      this.activeTexFilter = 0;

      let colorSpace = 'srgb';
      try {
        if ('drawingBufferColorSpace' in gl && (!ios || this.config.hdrMode === 'cinema-p3')) {
          gl.drawingBufferColorSpace = 'display-p3';
          if (gl.drawingBufferColorSpace === 'display-p3') colorSpace = 'display-p3';
        }
      } catch (e) {}
      this.telemetry.colorSpace = colorSpace;

      try {
        const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
        const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
        const program = gl.createProgram();
        gl.attachShader(program, vs);
        gl.attachShader(program, fs);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
          throw new Error(gl.getProgramInfoLog(program));
        }
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        gl.useProgram(program);

        const quad = new Float32Array([
          -1, -1, 0, 1,
           1, -1, 1, 1,
          -1,  1, 0, 0,
           1,  1, 1, 0
        ]);
        const vbo = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);

        const aPos = gl.getAttribLocation(program, 'aPos');
        const aUv = gl.getAttribLocation(program, 'aUv');
        gl.enableVertexAttribArray(aPos);
        gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0);
        gl.enableVertexAttribArray(aUv);
        gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8);

        const makeTexture = unit => {
          const texture = gl.createTexture();
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(gl.TEXTURE_2D, texture);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          return texture;
        };
        const tex = makeTexture(0);
        const texPrev = makeTexture(1);
        gl.activeTexture(gl.TEXTURE0);

        this.gl = gl;
        this.program = program;
        this.texture = tex;
        this.texPrev = texPrev;
        this.texAllocW = 0;
        this.texAllocH = 0;
        this.prevAllocW = 0;
        this.prevAllocH = 0;
        this.resetFrameHistory();
        this.uniforms = {
          uTex: gl.getUniformLocation(program, 'uTex'),
          uPrev: gl.getUniformLocation(program, 'uPrev'),
          uPrevMix: gl.getUniformLocation(program, 'uPrevMix'),
          uSrcSize: gl.getUniformLocation(program, 'uSrcSize'),
          uDstSize: gl.getUniformLocation(program, 'uDstSize'),
          uShaderMode: gl.getUniformLocation(program, 'uShaderMode'),
          uHdrMode: gl.getUniformLocation(program, 'uHdrMode'),
          uSharpness: gl.getUniformLocation(program, 'uSharpness'),
          uHdrPeak: gl.getUniformLocation(program, 'uHdrPeak'),
          uVibrance: gl.getUniformLocation(program, 'uVibrance'),
          uScanlines: gl.getUniformLocation(program, 'uScanlines'),
          uContrast: gl.getUniformLocation(program, 'uContrast'),
          uBrightness: gl.getUniformLocation(program, 'uBrightness')
        };
        return true;
      } catch (err) {
        window.__retrotitlesLog?.('warn', 'WebGL2 upscaler init failed, falling back to native renderer: ' + err.message, 'upscaler');
        this.gl = null;
        return false;
      }
    }

    resetFrameHistory() {
      this.framesUploaded = 0;
      this.lastSrcSeq = -1;
      this.lastSeqForFps = -1;
      this.lastNewAt = 0;
      this.gameIntervalMs = 1000 / 60;
      this.needsRedraw = true;
      this.lastRenderedMix = 1;
      this.droppedWarmup = 0;
    }

    measurePlayerBox() {
      if (!this.playerBox) return;
      const pRect = this.playerBox.getBoundingClientRect();
      const cLeft = this.playerBox.clientLeft || 0;
      const cTop = this.playerBox.clientTop || 0;
      const fRect = this.iframe ? this.iframe.getBoundingClientRect() : pRect;
      const useFrame = fRect.width > 0 && fRect.height > 0;
      const target = useFrame ? fRect : pRect;
      if (target.width > 0 && target.height > 0) {
        this.boxOffsetX = useFrame ? (fRect.left - pRect.left - cLeft) : 0;
        this.boxOffsetY = useFrame ? (fRect.top - pRect.top - cTop) : 0;
        this.boxWidth = target.width;
        this.boxHeight = target.height;
        this.lastLayoutKey = '';
        this.needsRedraw = true;
      }
    }

    collectDocumentCanvases(doc, out = [], depth = 0) {
      if (!doc || depth > 2) return out;
      try {
        const canvases = doc.getElementsByTagName('canvas');
        for (let i = 0; i < canvases.length; i++) out.push(canvases[i]);
        const frames = doc.getElementsByTagName('iframe');
        for (let j = 0; j < frames.length; j++) {
          try {
            if (frames[j].contentDocument) this.collectDocumentCanvases(frames[j].contentDocument, out, depth + 1);
          } catch (e) {}
        }
      } catch (e) {}
      return out;
    }

    hasLayeredBackgroundMedia(src) {
      if (!src || this.visibleCanvases.length > 1) return false;
      const doc = src.ownerDocument;
      const view = doc?.defaultView;
      if (!doc || !view) return false;
      try {
        if (doc.querySelector('.ejs_parent')) return false;
        const srcRect = src.getBoundingClientRect();
        if (srcRect.width <= 0 || srcRect.height <= 0) return false;
        const srcArea = srcRect.width * srcRect.height;
        const media = doc.querySelectorAll('img, video');
        for (let i = 0; i < media.length; i++) {
          const el = media[i];
          if (el.hidden) continue;
          const st = view.getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) < 0.05) continue;
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) continue;
          if ((r.width * r.height) < srcArea * 0.35) continue;
          const overlapW = Math.max(0, Math.min(r.right, srcRect.right) - Math.max(r.left, srcRect.left));
          const overlapH = Math.max(0, Math.min(r.bottom, srcRect.bottom) - Math.max(r.top, srcRect.top));
          if (overlapW * overlapH >= srcArea * 0.3) return true;
        }
      } catch (e) {}
      return false;
    }

    refreshSourceCanvasCache(force = false) {
      if (!this.iframe) {
        this.cachedSourceCanvas = null;
        this.visibleCanvases = [];
        return null;
      }
      let doc;
      try { doc = this.iframe.contentDocument; } catch (e) { this.cachedSourceCanvas = null; this.visibleCanvases = []; return null; }
      if (!doc) { this.cachedSourceCanvas = null; this.visibleCanvases = []; return null; }

      if (doc !== this.observedDoc) {
        this.docObserver?.disconnect();
        this.observedDoc = doc;
        this.cachedSourceCanvas = null;
        this.visibleCanvases = [];
        if (typeof MutationObserver === 'function' && doc.documentElement) {
          this.docObserver = new MutationObserver(() => {
            this.lastCanvasScanAt = 0;
          });
          this.docObserver.observe(doc.documentElement, { childList: true, subtree: true });
        }
      }

      const now = performance.now();
      const cached = this.cachedSourceCanvas;
      if (!force && cached && cached.isConnected && cached.width > 0 && cached.height > 0 && cached.style.display !== 'none' && now - this.lastCanvasScanAt < 400) {
        return cached;
      }

      this.lastCanvasScanAt = now;
      const canvases = this.collectDocumentCanvases(doc);
      const visible = [];
      let best = null, bestArea = 0;
      for (let i = 0; i < canvases.length; i++) {
        const cv = canvases[i];
        const cvView = cv.ownerDocument?.defaultView || doc.defaultView;
        const area = (cv.width || 0) * (cv.height || 0);
        if (area <= 0 || cv.hidden || cv.style.display === 'none') continue;
        let z = 0;
        if (cvView && typeof cvView.getComputedStyle === 'function') {
          try {
            const st = cvView.getComputedStyle(cv);
            if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') continue;
            const parsedZ = Number(st.zIndex);
            if (Number.isFinite(parsedZ)) z = parsedZ;
          } catch (e) {}
        }
        try {
          const rect = cv.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) continue;
        } catch (e) {}
        visible.push({ cv, z, order: i });
        if (area > bestArea) {
          best = cv;
          bestArea = area;
        }
      }
      visible.sort((a, b) => (a.z - b.z) || (a.order - b.order));
      this.visibleCanvases = visible.map(item => item.cv);
      this.cachedSourceCanvas = best;
      this.layeredDomFallback = best ? this.hasLayeredBackgroundMedia(best) : false;
      return best;
    }

    getCompositeSeq(src) {
      const list = this.visibleCanvases;
      if (!list || list.length <= 1) {
        return src && typeof src.__rtFrameSeq === 'number' ? src.__rtFrameSeq : -1;
      }
      let any = false, sum = 0;
      for (let i = 0; i < list.length; i++) {
        const s = list[i]?.__rtFrameSeq;
        if (typeof s === 'number') {
          any = true;
          sum += s;
        }
      }
      return any ? sum : -1;
    }

    compositeVisibleCanvases(primary) {
      const list = this.visibleCanvases;
      if (!list || list.length <= 1) return primary;
      const w = Math.max(1, primary.width || 1);
      const h = Math.max(1, primary.height || 1);
      if (!this.compositeCanvas) {
        this.compositeCanvas = document.createElement('canvas');
        this.compositeCtx = this.compositeCanvas.getContext('2d');
      }
      if (!this.compositeCtx) return primary;
      if (this.compositeCanvas.width !== w || this.compositeCanvas.height !== h) {
        this.compositeCanvas.width = w;
        this.compositeCanvas.height = h;
      }
      const ctx = this.compositeCtx;
      ctx.clearRect(0, 0, w, h);
      let baseRect = null;
      try { baseRect = primary.getBoundingClientRect(); } catch (e) {}
      for (let i = 0; i < list.length; i++) {
        const cv = list[i];
        if (!cv || !cv.isConnected || cv.width <= 0 || cv.height <= 0 || cv.style.display === 'none') continue;
        if (cv === primary || !baseRect || baseRect.width <= 0 || baseRect.height <= 0) {
          ctx.drawImage(cv, 0, 0, w, h);
        } else {
          let r = null;
          try { r = cv.getBoundingClientRect(); } catch (e) {}
          if (r && r.width > 0 && r.height > 0) {
            const dx = ((r.left - baseRect.left) / baseRect.width) * w;
            const dy = ((r.top - baseRect.top) / baseRect.height) * h;
            const dw = (r.width / baseRect.width) * w;
            const dh = (r.height / baseRect.height) * h;
            ctx.drawImage(cv, dx, dy, dw, dh);
          } else {
            ctx.drawImage(cv, 0, 0, w, h);
          }
        }
      }
      return this.compositeCanvas;
    }

    restoreSourceVisibility() {
      const restoreCanvas = cv => {
        if (!cv) return;
        try {
          const saved = this.savedElementStyles?.get(cv);
          if (saved) {
            if (saved.opacity) cv.style.setProperty('opacity', saved.opacity, saved.opacityPrio || '');
            else cv.style.removeProperty('opacity');
            this.savedElementStyles.delete(cv);
          } else if (cv.style.opacity === '0.001') {
            cv.style.removeProperty('opacity');
          }
        } catch (e) {}
      };
      if (this.lastVisibleCanvases?.length) {
        for (let i = 0; i < this.lastVisibleCanvases.length; i++) {
          restoreCanvas(this.lastVisibleCanvases[i]);
        }
        this.lastVisibleCanvases = [];
      }
      if (this.savedElementStyles?.size) {
        for (const [el, saved] of this.savedElementStyles.entries()) {
          try {
            if (!el?.style) continue;
            if ('bgColor' in saved) {
              if (saved.bgColor) el.style.setProperty('background-color', saved.bgColor, saved.bgColorPrio || '');
              else el.style.removeProperty('background-color');
            }
            if ('bgImage' in saved) {
              if (saved.bgImage) el.style.setProperty('background-image', saved.bgImage, saved.bgImagePrio || '');
              else el.style.removeProperty('background-image');
            }
            if ('opacity' in saved) {
              if (saved.opacity) el.style.setProperty('opacity', saved.opacity, saved.opacityPrio || '');
              else el.style.removeProperty('opacity');
            }
          } catch (e) {}
        }
        this.savedElementStyles.clear();
      }
      if (this.lastSourceCanvas) {
        restoreCanvas(this.lastSourceCanvas);
        try {
          const doc = this.lastSourceCanvas.ownerDocument;
          if (doc?.documentElement?.dataset.rtTransparent === '1') {
            delete doc.documentElement.dataset.rtTransparent;
          }
        } catch (e) {}
        this.lastSourceCanvas = null;
      }
      if (this.iframe) {
        try { this.iframe.style.removeProperty('color-scheme'); } catch (e) {}
      }
      if (this.hostCanvas && !this.hostCanvas.hidden) {
        this.hostCanvas.hidden = true;
      }
      this.lastLayoutKey = '';
      this.lastCssStateKey = '';
    }

    syncOverlayTransparency(src) {
      try {
        const targets = (this.visibleCanvases && this.visibleCanvases.length) ? this.visibleCanvases : [src];
        this.lastVisibleCanvases = targets.slice();
        const saveAndClearBg = el => {
          if (!el?.style) return;
          if (!this.savedElementStyles.has(el)) {
            this.savedElementStyles.set(el, {
              bgColor: el.style.getPropertyValue('background-color'),
              bgColorPrio: el.style.getPropertyPriority('background-color'),
              bgImage: el.style.getPropertyValue('background-image'),
              bgImagePrio: el.style.getPropertyPriority('background-image')
            });
          }
          if (el.style.getPropertyValue('background-color') !== 'transparent' || el.style.getPropertyPriority('background-color') !== 'important') {
            el.style.setProperty('background-color', 'transparent', 'important');
          }
          if (el.style.getPropertyValue('background-image') !== 'none' || el.style.getPropertyPriority('background-image') !== 'important') {
            el.style.setProperty('background-image', 'none', 'important');
          }
        };

        for (let i = 0; i < targets.length; i++) {
          const cv = targets[i];
          if (!cv) continue;
          if (!this.savedElementStyles.has(cv)) {
            this.savedElementStyles.set(cv, {
              opacity: cv.style.getPropertyValue('opacity'),
              opacityPrio: cv.style.getPropertyPriority('opacity')
            });
          }
          if (cv.style.getPropertyValue('opacity') !== '0.001' || cv.style.getPropertyPriority('opacity') !== 'important') {
            cv.style.setProperty('opacity', '0.001', 'important');
          }
          let cur = cv.parentElement;
          while (cur) {
            saveAndClearBg(cur);
            if (cur === cv.ownerDocument?.documentElement) break;
            cur = cur.parentElement;
          }
        }
        const doc = src.ownerDocument;
        if (doc?.documentElement) {
          saveAndClearBg(doc.documentElement);
          if (doc.body) saveAndClearBg(doc.body);
          const gameEl = doc.getElementById('game');
          if (gameEl) saveAndClearBg(gameEl);
          doc.documentElement.dataset.rtTransparent = '1';
          if (this.iframe) {
            const view = doc.defaultView;
            const docScheme = (view && typeof view.getComputedStyle === 'function')
              ? (view.getComputedStyle(doc.documentElement).colorScheme || 'normal')
              : 'normal';
            if (this.iframe.style.colorScheme !== docScheme) {
              this.iframe.style.colorScheme = docScheme;
            }
          }
        }
      } catch (e) {}
    }

    ensureSvgFilterDom() {
      if (!this.svgFilterMatrix && typeof document !== 'undefined' && document.createElementNS) {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.id = 'rt-svg-upscale-defs';
        svg.setAttribute('aria-hidden', 'true');
        svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
        const defs = document.createElementNS(ns, 'defs');
        const filter = document.createElementNS(ns, 'filter');
        filter.id = 'rt-svg-upscale-filter';
        filter.setAttribute('color-interpolation-filters', 'sRGB');
        const conv = document.createElementNS(ns, 'feConvolveMatrix');
        conv.setAttribute('order', '3');
        conv.setAttribute('kernelMatrix', '0 0 0 0 1 0 0 0 0');
        conv.setAttribute('preserveAlpha', 'true');
        filter.appendChild(conv);
        defs.appendChild(filter);
        svg.appendChild(defs);
        (document.body || document.documentElement)?.appendChild(svg);
        this.svgFilterMatrix = conv;
      }
      if (!this.svgScanlineEl && this.playerBox && typeof document !== 'undefined') {
        const div = document.createElement('div');
        div.className = 'lp-svg-scanlines';
        div.hidden = true;
        div.setAttribute('aria-hidden', 'true');
        this.playerBox.appendChild(div);
        this.svgScanlineEl = div;
      }
    }

    applyCssFilterFallback(force = false) {
      if (!this.iframe) return;
      const filterEl = window.__retrotitlesLegacyFilter || 'none';
      const useNativeOrWebgl = this.config.pipeline === 'native' || (this.gl && !this.tainted && !this.layeredDomFallback && this.lastSourceCanvas && this.config.pipeline === 'webgl2');
      const stateKey = [
        useNativeOrWebgl ? 'direct' : 'css',
        filterEl,
        this.config.shader,
        this.config.contrast,
        this.config.brightness,
        this.config.vibrance,
        this.config.hdrMode,
        this.config.hdrPeak,
        this.config.sharpness,
        this.config.scanlines
      ].join('|');
      if (!force && stateKey === this.lastCssStateKey) return;
      this.lastCssStateKey = stateKey;

      if (useNativeOrWebgl) {
        this.iframe.style.filter = filterEl === 'none' ? '' : filterEl;
        if (this.svgScanlineEl) this.svgScanlineEl.hidden = true;
        return;
      }

      this.ensureSvgFilterDom();
      const parts = [];
      if (filterEl && filterEl !== 'none') parts.push(filterEl);
      const sharp = Math.max(0, Math.min(100, Number(this.config.sharpness) || 0)) / 100;
      const wantsSharpen = sharp > 0.04 && !['nearest', 'none'].includes(this.config.shader);
      if (wantsSharpen && this.svgFilterMatrix) {
        const k = +(sharp * 0.42).toFixed(3);
        const c = +(1 + 4 * k).toFixed(3);
        this.svgFilterMatrix.setAttribute('kernelMatrix', `0 ${-k} 0 ${-k} ${c} ${-k} 0 ${-k} 0`);
        parts.push('url(#rt-svg-upscale-filter)');
      }
      const contrast = (this.config.contrast || 100) / 100;
      const brightness = (this.config.brightness || 100) / 100;
      const peakMult = (this.config.hdrPeak || 0) / 100;
      const hdrSat = 1 + ((this.config.vibrance || 0) / 100) * 0.55 + (this.config.hdrMode !== 'off' ? 0.14 : 0);
      const hdrBright = brightness + (this.config.hdrMode === 'hdr-vivid' ? 0.08 * (0.5 + peakMult) : this.config.hdrMode !== 'off' ? 0.04 * (0.5 + peakMult) : 0);
      const hdrCont = contrast + (this.config.hdrMode === 'hdr-vivid' ? 0.10 : this.config.hdrMode !== 'off' ? 0.05 : 0);
      if (Math.abs(hdrBright - 1) > 0.01) parts.push(`brightness(${hdrBright.toFixed(2)})`);
      if (Math.abs(hdrCont - 1) > 0.01) parts.push(`contrast(${hdrCont.toFixed(2)})`);
      if (Math.abs(hdrSat - 1) > 0.01) parts.push(`saturate(${hdrSat.toFixed(2)})`);
      this.iframe.style.filter = parts.join(' ');

      if (this.svgScanlineEl) {
        const scan = this.config.shader === 'crt'
          ? Math.max(0.35, (this.config.scanlines || 0) / 100)
          : (this.config.scanlines || 0) / 100;
        this.svgScanlineEl.hidden = scan <= 0.02;
        if (!this.svgScanlineEl.hidden) {
          this.svgScanlineEl.style.opacity = String(Math.min(0.85, scan * 0.72));
        }
      }
    }

    computeTargetRect(srcWidth, srcHeight, src = null) {
      const availW = Math.max(1, this.boxWidth || 800);
      const availH = Math.max(1, this.boxHeight || 600);
      const display = window.__retrotitlesDisplaySettings || {};
      const pixelPerfect = display.integerScaling || display.displayScale === 'integer';
      const scaleMult = display.displayScale === '150' ? 1.5 : display.displayScale === '200' ? 2 : 1;

      const engineSys = this.activeSystem;
      const isWebEngine = ['vn', 'renpy', 'unity', 'rpgm', 'unreal', 'godot'].includes(engineSys);
      if (isWebEngine && src && (!display.aspectRatio || display.aspectRatio === 'auto') && (!display.displayScale || display.displayScale === 'fit') && !pixelPerfect) {
        try {
          if (src.ownerDocument === this.iframe?.contentDocument) {
            const sr = src.getBoundingClientRect();
            if (sr.width >= availW * 0.4 || sr.height >= availH * 0.4) {
              return {
                x: Math.round((this.boxOffsetX || 0) + sr.left),
                y: Math.round((this.boxOffsetY || 0) + sr.top),
                w: Math.max(1, Math.round(sr.width)),
                h: Math.max(1, Math.round(sr.height))
              };
            }
          }
        } catch (e) {}
      }

      let w, h;
      if (pixelPerfect) {
        const factor = Math.max(1, Math.floor(Math.min(availW / srcWidth, availH / srcHeight)));
        w = srcWidth * factor;
        h = srcHeight * factor;
      } else if (display.aspectRatio === 'stretch') {
        w = availW * scaleMult;
        h = availH * scaleMult;
      } else {
        const ratio = display.aspectRatio === '4:3' ? 4 / 3 : display.aspectRatio === '16:9' ? 16 / 9 : (srcWidth / Math.max(1, srcHeight));
        const fitW = Math.min(availW, availH * ratio);
        w = fitW * scaleMult;
        h = (fitW / ratio) * scaleMult;
      }
      return {
        x: Math.round((this.boxOffsetX || 0) + (availW - w) / 2),
        y: Math.round((this.boxOffsetY || 0) + (availH - h) / 2),
        w: Math.max(1, Math.round(w)),
        h: Math.max(1, Math.round(h))
      };
    }

    attach(playerBox, iframe, hostCanvas) {
      this.detach();
      this.playerBox = playerBox;
      this.iframe = iframe;
      this.hostCanvas = hostCanvas;
      this.tainted = false;
      this.active = true;
      this.fpsWindowStart = performance.now();
      this.prevTickAt = 0;
      this.frameCount = 0;
      this.gameFrameDelta = 0;
      this.windowFrameTimes.length = 0;
      this.droppedFrames = 0;
      this.droppedWarmup = 0;
      this.onePercentLowFps = 0;
      this.avgShaderPassMs = 0;
      this.measuredFps = 0;
      this.measuredGameFps = 0;
      this.lastTelemetryEmitAt = 0;
      this.resetFrameHistory();
      this.measurePlayerBox();
      this.syncCaptureFlagToIframe();

      if (typeof ResizeObserver === 'function' && playerBox) {
        this.resizeObserver = new ResizeObserver(() => this.measurePlayerBox());
        this.resizeObserver.observe(playerBox);
        if (iframe) this.resizeObserver.observe(iframe);
      }

      if (hostCanvas && this.config.pipeline === 'webgl2') this.initWebGL(hostCanvas);
      this.applyCssFilterFallback(true);

      const loop = now => {
        if (!this.active) return;
        this.tick(now);
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    }

    detach() {
      this.active = false;
      this.layeredDomFallback = false;
      if (this.rafId) cancelAnimationFrame(this.rafId);
      this.rafId = 0;
      this.resizeObserver?.disconnect();
      this.resizeObserver = null;
      this.docObserver?.disconnect();
      this.docObserver = null;
      this.observedDoc = null;
      this.cachedSourceCanvas = null;
      this.visibleCanvases = [];
      this.lastVisibleCanvases = [];
      this.compositeCanvas = null;
      this.compositeCtx = null;
      if (this.svgScanlineEl) this.svgScanlineEl.hidden = true;
      if (this.pendingCapture) {
        clearTimeout(this.pendingCapture.timer);
        this.pendingCapture.resolve(null);
        this.pendingCapture = null;
      }
      this.resetFrameHistory();
      this.restoreSourceVisibility();
      if (this.iframe) this.iframe.style.filter = window.__retrotitlesLegacyFilter || '';
      this.emitTelemetry({
        status: 'Standby',
        fps: 0,
        gameFps: 0,
        onePercentLowFps: 0,
        droppedFrames: 0,
        shaderPassMs: 0,
        frameTimeMs: 0,
        maxFrameTimeMs: 0,
        sourceWidth: 0,
        sourceHeight: 0,
        outputWidth: 0,
        outputHeight: 0,
        scale: '1.0x',
        mode: 'native',
        smoothingActive: false,
        perfHudMode: this.config.perfHudMode || 'compact'
      }, true);
    }

    updateMetrics(now, src) {
      this.frameCount++;
      this.droppedWarmup++;
      if (this.prevTickAt > 0) {
        const dt = now - this.prevTickAt;
        if (dt > 1 && dt < 250) {
          this.lastFrameTimeMs = dt;
          if (this.droppedWarmup > 15 && dt > this.displayIntervalMs * 1.65) {
            this.droppedFrames += Math.max(1, Math.round(dt / Math.max(4, this.displayIntervalMs)) - 1);
          }
          this.displayIntervalMs = this.displayIntervalMs * 0.9 + dt * 0.1;
          this.windowFrameTimes.push(dt);
          if (this.windowFrameTimes.length > 300) this.windowFrameTimes.shift();
        }
      }
      this.prevTickAt = now;

      const seq = this.getCompositeSeq(src);
      if (seq >= 0) {
        if (this.lastSeqForFps < 0) {
          this.lastSeqForFps = seq;
        } else if (seq !== this.lastSeqForFps) {
          this.gameFrameDelta++;
          this.lastSeqForFps = seq;
        }
      }

      const elapsed = now - this.fpsWindowStart;
      if (elapsed >= 400) {
        this.measuredFps = Math.round((this.frameCount * 1000) / elapsed);
        this.measuredGameFps = seq >= 0 ? Math.round((this.gameFrameDelta * 1000) / elapsed) : 0;

        const samples = this.windowFrameTimes;
        if (samples.length) {
          let sum = 0;
          let maxDt = 0;
          for (let i = 0; i < samples.length; i++) {
            sum += samples[i];
            if (samples[i] > maxDt) maxDt = samples[i];
          }
          this.avgFrameTimeMs = sum / samples.length;
          this.maxFrameTimeMs = maxDt;

          const sortedDesc = samples.slice().sort((a, b) => b - a);
          const lowCount = Math.max(1, Math.ceil(sortedDesc.length * 0.01));
          let lowSum = 0;
          for (let j = 0; j < lowCount; j++) lowSum += sortedDesc[j];
          const slowAvg = lowSum / lowCount;
          this.onePercentLowFps = slowAvg > 0 ? Math.max(1, Math.round(1000 / slowAvg)) : this.measuredFps;
        } else {
          this.avgFrameTimeMs = this.displayIntervalMs;
          this.maxFrameTimeMs = this.displayIntervalMs;
          this.onePercentLowFps = this.measuredFps;
        }

        this.frameCount = 0;
        this.gameFrameDelta = 0;
        this.fpsWindowStart = now;
      }
    }

    uploadTexture(gl, tex, src, allocW, allocH) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      if (allocW !== src.width || allocH !== src.height) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, src.width, src.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
        return true;
      }
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
      return false;
    }

    tick(now) {
      const src = this.refreshSourceCanvasCache(false);
      this.updateMetrics(now, src);

      const displayHz = detectDisplayTierHz(this.measuredFps || Math.round(1000 / Math.max(4, this.displayIntervalMs)));

      if (this.config.pipeline === 'native') {
        this.restoreSourceVisibility();
        this.applyCssFilterFallback();
        this.avgShaderPassMs = 0;
        this.emitTelemetry({
          status: 'Native Renderer',
          fps: this.measuredFps,
          gameFps: this.measuredGameFps,
          onePercentLowFps: this.onePercentLowFps,
          droppedFrames: this.droppedFrames,
          shaderPassMs: 0,
          frameTimeMs: this.avgFrameTimeMs,
          maxFrameTimeMs: this.maxFrameTimeMs,
          displayHz,
          sourceWidth: src?.width || 0,
          sourceHeight: src?.height || 0,
          outputWidth: src?.clientWidth || this.iframe?.clientWidth || 0,
          outputHeight: src?.clientHeight || this.iframe?.clientHeight || 0,
          scale: '1.0x',
          mode: 'native',
          smoothingActive: false,
          perfHudMode: this.config.perfHudMode || 'compact'
        });
        return;
      }

      if (this.config.pipeline === 'webgl2' && !this.gl && this.hostCanvas && !this.contextLost && !this.tainted) {
        if (!this.initWebGL(this.hostCanvas)) {
          this.tainted = true;
        }
      }

      if (this.contextLost || !src || !this.gl || this.gl.isContextLost?.() || this.tainted || this.layeredDomFallback || this.config.pipeline === 'svg-fallback') {
        this.restoreSourceVisibility();
        this.applyCssFilterFallback();
        this.avgShaderPassMs = 0;
        this.emitTelemetry({
          status: this.tainted ? 'SVG HDR Fallback (Protected)' : this.layeredDomFallback ? 'SVG HDR (Layered Scene)' : src ? 'SVG HDR Filter' : 'Waiting for frame…',
          fps: this.measuredFps,
          gameFps: this.measuredGameFps,
          onePercentLowFps: this.onePercentLowFps,
          droppedFrames: this.droppedFrames,
          shaderPassMs: 0,
          frameTimeMs: this.avgFrameTimeMs,
          maxFrameTimeMs: this.maxFrameTimeMs,
          displayHz,
          sourceWidth: src?.width || 0,
          sourceHeight: src?.height || 0,
          outputWidth: this.iframe?.clientWidth || 0,
          outputHeight: this.iframe?.clientHeight || 0,
          scale: '1.0x',
          mode: 'svg-fallback',
          smoothingActive: false,
          perfHudMode: this.config.perfHudMode || 'compact'
        });
        return;
      }

      if (src.width === 0 || src.height === 0) return;

      if (this.lastSourceCanvas !== src) {
        this.restoreSourceVisibility();
        this.lastSourceCanvas = src;
        this.resetFrameHistory();
        this.applyCssFilterFallback(true);
      }

      const rect = this.computeTargetRect(src.width, src.height, src);
      const dpr = this.config.dprCap === '1x' ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      const backingW = Math.max(1, Math.round(rect.w * dpr));
      const backingH = Math.max(1, Math.round(rect.h * dpr));
      const layoutKey = `${rect.x}|${rect.y}|${rect.w}|${rect.h}|${backingW}|${backingH}`;

      if (layoutKey !== this.lastLayoutKey) {
        this.lastLayoutKey = layoutKey;
        this.needsRedraw = true;
        this.hostCanvas.hidden = false;
        this.hostCanvas.style.left = rect.x + 'px';
        this.hostCanvas.style.top = rect.y + 'px';
        this.hostCanvas.style.width = rect.w + 'px';
        this.hostCanvas.style.height = rect.h + 'px';
        if (this.hostCanvas.width !== backingW || this.hostCanvas.height !== backingH) {
          this.hostCanvas.width = backingW;
          this.hostCanvas.height = backingH;
        }
      } else if (this.hostCanvas.hidden) {
        this.hostCanvas.hidden = false;
      }

      const gl = this.gl;
      const boost = Boolean(this.config.fpsBoost);
      const seq = this.getCompositeSeq(src);
      const hasSeq = seq >= 0;
      const isNewFrame = hasSeq
        ? (seq !== this.lastSrcSeq || this.framesUploaded === 0)
        : true;
      const passStart = performance.now();
      let didPassWork = false;

      if (isNewFrame) {
        didPassWork = true;
        if (hasSeq) this.lastSrcSeq = seq;
        if (this.lastNewAt > 0) {
          const gDt = now - this.lastNewAt;
          if (gDt > 4 && gDt < 100) {
            this.gameIntervalMs = this.gameIntervalMs * 0.8 + gDt * 0.2;
          }
        }
        this.lastNewAt = now;

        try {
          const uploadSrc = this.compositeVisibleCanvases(src);
          if (boost && this.framesUploaded >= 1) {
            const tmpTex = this.texture;
            this.texture = this.texPrev;
            this.texPrev = tmpTex;
            const tmpW = this.texAllocW;
            const tmpH = this.texAllocH;
            this.texAllocW = this.prevAllocW;
            this.texAllocH = this.prevAllocH;
            this.prevAllocW = tmpW;
            this.prevAllocH = tmpH;
          }
          gl.activeTexture(gl.TEXTURE0);
          if (this.uploadTexture(gl, this.texture, uploadSrc, this.texAllocW, this.texAllocH)) {
            this.texAllocW = uploadSrc.width;
            this.texAllocH = uploadSrc.height;
          }
          if (boost && this.framesUploaded === 0) {
            gl.activeTexture(gl.TEXTURE1);
            if (this.uploadTexture(gl, this.texPrev, uploadSrc, this.prevAllocW, this.prevAllocH)) {
              this.prevAllocW = uploadSrc.width;
              this.prevAllocH = uploadSrc.height;
            }
            gl.activeTexture(gl.TEXTURE0);
          }
          this.framesUploaded++;
          this.needsRedraw = true;
        } catch (err) {
          this.tainted = true;
          this.restoreSourceVisibility();
          this.syncCaptureFlagToIframe();
          this.applyCssFilterFallback(true);
          window.__retrotitlesLog?.('warn', 'WebGL2 frame upload failed, switching to fallback renderer: ' + (err?.message || err), 'upscaler');
          return;
        }
      }

      // Apply motion-weighted temporal smoothing ONLY when display refresh exceeds game render rate & strength > 0
      const strength = Math.max(0, Math.min(1, Number(this.config.smoothStrength ?? 65) / 100));
      const refreshExceedsGame = boost && strength > 0.01 && this.framesUploaded >= 2 && (this.gameIntervalMs > this.displayIntervalMs * 1.15);
      let frameMix = 1.0;
      if (refreshExceedsGame) {
        const span = Math.max(6, this.gameIntervalMs - this.displayIntervalMs * 0.45);
        const progress = Math.min(1, Math.max(0, (now - this.lastNewAt) / span));
        const startWeight = 1.0 - 0.65 * strength;
        frameMix = startWeight + (1.0 - startWeight) * progress;
      }

      if (!this.glPreserveDrawingBuffer) this.needsRedraw = true;
      const mixChanged = Math.abs(frameMix - this.lastRenderedMix) > 0.004;
      if (this.needsRedraw || mixChanged) {
        didPassWork = true;
        this.needsRedraw = false;
        this.lastRenderedMix = frameMix;

        const wantNearest = this.config.shader === 'nearest' ? gl.NEAREST : gl.LINEAR;
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        if (this.activeTexFilter !== wantNearest) {
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, wantNearest);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, wantNearest);
          if (this.texPrev) {
            gl.activeTexture(gl.TEXTURE1);
            gl.bindTexture(gl.TEXTURE_2D, this.texPrev);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, wantNearest);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, wantNearest);
            gl.activeTexture(gl.TEXTURE0);
          }
          this.activeTexFilter = wantNearest;
        }
        if (frameMix < 0.999) {
          gl.activeTexture(gl.TEXTURE1);
          gl.bindTexture(gl.TEXTURE_2D, this.texPrev);
          gl.activeTexture(gl.TEXTURE0);
        }
        gl.viewport(0, 0, backingW, backingH);
        gl.useProgram(this.program);

        const shaderMap = { nearest: 0, bicubic: 1, cas: 2, xbr: 3, crt: 4, none: 5 };
        const hdrMap = { off: 0, 'auto-hdr': 1, 'hdr-vivid': 2, 'cinema-p3': 3 };

        gl.uniform1i(this.uniforms.uTex, 0);
        gl.uniform1i(this.uniforms.uPrev, 1);
        gl.uniform1f(this.uniforms.uPrevMix, frameMix);
        gl.uniform2f(this.uniforms.uSrcSize, src.width, src.height);
        gl.uniform2f(this.uniforms.uDstSize, backingW, backingH);
        gl.uniform1i(this.uniforms.uShaderMode, shaderMap[this.config.shader] ?? 2);
        gl.uniform1i(this.uniforms.uHdrMode, hdrMap[this.config.hdrMode] ?? 1);
        gl.uniform1f(this.uniforms.uSharpness, (this.config.sharpness || 0) / 100);
        gl.uniform1f(this.uniforms.uHdrPeak, (this.config.hdrPeak || 0) / 100);
        gl.uniform1f(this.uniforms.uVibrance, (this.config.vibrance || 0) / 100);
        gl.uniform1f(this.uniforms.uScanlines, (this.config.scanlines || 0) / 100);
        gl.uniform1f(this.uniforms.uContrast, (this.config.contrast || 100) / 100);
        gl.uniform1f(this.uniforms.uBrightness, (this.config.brightness || 100) / 100);

        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

        if (this.pendingCapture && this.framesUploaded > 0) {
          const capture = this.pendingCapture;
          this.pendingCapture = null;
          clearTimeout(capture.timer);
          this.encodeCanvasThumbnail(this.hostCanvas, capture.maxWidth, capture.maxHeight)
            .then(capture.resolve)
            .catch(() => capture.resolve(null));
        }

        if (this.framesUploaded <= 2) {
          const glErr = gl.getError();
          if (glErr !== gl.NO_ERROR) {
            this.tainted = true;
            this.restoreSourceVisibility();
            this.syncCaptureFlagToIframe();
            this.applyCssFilterFallback(true);
            window.__retrotitlesLog?.('warn', 'WebGL2 upscaler draw error (' + glErr + '), restored native renderer.', 'upscaler');
            return;
          }
        }
      }

      if (this.framesUploaded > 0 && !this.tainted && !this.contextLost) {
        this.syncOverlayTransparency(src);
      }

      if (didPassWork) {
        const passDt = performance.now() - passStart;
        this.avgShaderPassMs = this.avgShaderPassMs > 0 ? (this.avgShaderPassMs * 0.8 + passDt * 0.2) : passDt;
      }

      const scaleFactor = (backingW / Math.max(1, src.width)).toFixed(1) + 'x';
      this.emitTelemetry({
        status: refreshExceedsGame ? `WebGL2 GPU · ${displayHz}Hz Frame Smoothing` : 'WebGL2 GPU Active',
        fps: this.measuredFps,
        gameFps: this.measuredGameFps,
        onePercentLowFps: this.onePercentLowFps,
        droppedFrames: this.droppedFrames,
        shaderPassMs: this.avgShaderPassMs,
        frameTimeMs: this.avgFrameTimeMs,
        maxFrameTimeMs: this.maxFrameTimeMs,
        displayHz,
        sourceWidth: src.width,
        sourceHeight: src.height,
        outputWidth: backingW,
        outputHeight: backingH,
        scale: scaleFactor,
        mode: 'webgl2',
        smoothingActive: refreshExceedsGame,
        perfHudMode: this.config.perfHudMode || 'compact'
      });
    }

    async encodeCanvasThumbnail(sourceCanvas, maxWidth = 480, maxHeight = 360) {
      if (!sourceCanvas || sourceCanvas.width <= 0 || sourceCanvas.height <= 0) return null;
      try {
        const probeW = 48, probeH = 36;
        const probe = document.createElement('canvas');
        probe.width = probeW;
        probe.height = probeH;
        const pCtx = probe.getContext('2d', { willReadFrequently: true });
        if (!pCtx) return null;
        pCtx.drawImage(sourceCanvas, 0, 0, probeW, probeH);
        const data = pCtx.getImageData(0, 0, probeW, probeH).data;
        let minLum = 255, maxLum = 0, lumSum = 0, opaqueCount = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 16) continue;
          opaqueCount++;
          const lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
          if (lum < minLum) minLum = lum;
          if (lum > maxLum) maxLum = lum;
          lumSum += lum;
        }
        if (opaqueCount < 20) return null;
        const avgLum = lumSum / opaqueCount;
        if (maxLum - minLum < 10 && avgLum < 14) return null;

        const scale = Math.min(1, maxWidth / sourceCanvas.width, maxHeight / sourceCanvas.height);
        const outW = Math.max(1, Math.round(sourceCanvas.width * scale));
        const outH = Math.max(1, Math.round(sourceCanvas.height * scale));
        const outCanvas = document.createElement('canvas');
        outCanvas.width = outW;
        outCanvas.height = outH;
        const outCtx = outCanvas.getContext('2d');
        if (!outCtx) return null;
        outCtx.fillStyle = '#080a0e';
        outCtx.fillRect(0, 0, outW, outH);
        outCtx.drawImage(sourceCanvas, 0, 0, outW, outH);

        const toBlob = type => new Promise(resolve => {
          try { outCanvas.toBlob(resolve, type, 0.86); }
          catch (e) { resolve(null); }
        });
        let blob = await toBlob('image/webp');
        if (!blob || !blob.size || blob.type !== 'image/webp') {
          blob = await toBlob('image/png');
        }
        if (!blob || !blob.size || blob.size > 4 * 1024 * 1024) return null;
        return blob;
      } catch (e) {
        return null;
      }
    }

    captureFrameBlob({ maxWidth = 480, maxHeight = 360 } = {}) {
      if (!this.active) return Promise.resolve(null);
      const useWebglCapture = Boolean(
        this.config.pipeline === 'webgl2'
        && this.gl
        && !this.tainted
        && !this.contextLost
        && this.hostCanvas
        && !this.hostCanvas.hidden
        && this.framesUploaded > 0
      );
      if (useWebglCapture) {
        if (this.pendingCapture) {
          clearTimeout(this.pendingCapture.timer);
          this.pendingCapture.resolve(null);
        }
        return new Promise(resolve => {
          const timer = setTimeout(() => {
            if (this.pendingCapture && this.pendingCapture.resolve === resolve) {
              this.pendingCapture = null;
            }
            const src = this.refreshSourceCanvasCache(true);
            if (src) {
              this.encodeCanvasThumbnail(this.compositeVisibleCanvases(src), maxWidth, maxHeight).then(resolve).catch(() => resolve(null));
            } else {
              resolve(null);
            }
          }, 350);
          this.pendingCapture = { resolve, maxWidth, maxHeight, timer };
          this.needsRedraw = true;
        });
      }
      const src = this.refreshSourceCanvasCache(true);
      if (!src) return Promise.resolve(null);
      return this.encodeCanvasThumbnail(this.compositeVisibleCanvases(src), maxWidth, maxHeight);
    }
  }

  window.__retrotitlesUpscaler = new WebGL2Upscaler();
})();
