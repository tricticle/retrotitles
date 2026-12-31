import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import net from 'node:net';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const ROOT = process.cwd();

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function verifyStaticAndRuntimeAssets() {
  const requiredFiles = [
    'index.html', 'launcher.css', 'launcher.js', 'worker-engine.js', 'compatibility.js', 'controls-manager.js',
    'setup-manager.js', 'file-manager.js', 'save-manager.js', 'backup-manager.js',
    'pwa.js', 'sw.js', 'icons.js', 'jszip.min.js', 'manifest.webmanifest', 'favicon.svg', 'server.js',
    'src/assets/images/gamehub_hero_console_1795946685963.jpg',
    'src/assets/images/cover_arcade_cabinet_1795946686892.jpg',
    'src/assets/images/cover_cartridge_classic_1795946687035.jpg',
    'src/assets/images/cover_handheld_pocket_1795946688256.jpg',
    'runtime/ruffle/ruffle.js',
    'runtime/pyodide/pyodide.js', 'runtime/pyodide/pyodide.asm.js', 'runtime/pyodide/pyodide.asm.wasm', 'runtime/pyodide/python_stdlib.zip', 'runtime/pyodide/pyodide-lock.json',
    'runtime/live2d/live2dcubismcore.min.js', 'runtime/live2d/live2d.min.js', 'runtime/live2d/pixi-live2d-display.min.js',
    'runtime/audio/ogg-vorbis-decoder.min.js',
    'runtime/emulatorjs/data/loader.js', 'runtime/emulatorjs/data/emulator.min.js', 'runtime/emulatorjs/data/emulator.min.css',
    'runtime/emulatorjs/data/src/shaders.js', 'runtime/emulatorjs/data/cores/cores.json',
    'runtime/emulatorjs/data/compression/extract7z.js',
    'runtime/emulatorjs/data/cores/snes9x-wasm.data', 'runtime/emulatorjs/data/cores/mgba-wasm.data',
    'runtime/emulatorjs/data/cores/pcsx_rearmed-wasm.data', 'runtime/emulatorjs/data/cores/ppsspp-thread-wasm.data',
    'runtime/emulatorjs/data/cores/dosbox_pure-thread-wasm.data'
  ];

  for (const rel of requiredFiles) {
    const full = path.join(ROOT, rel);
    assert.ok(fs.existsSync(full), `Missing required asset: ${rel}`);
    assert.ok(fs.statSync(full).size > 0, `Empty required asset: ${rel}`);
  }

  // Validate manifest.webmanifest JSON and referenced icons
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  assert.ok(manifest.name && manifest.start_url, 'Manifest missing name/start_url');
  for (const icon of manifest.icons || []) {
    const iconPath = path.join(ROOT, String(icon.src || '').replace(/^\.\//, ''));
    assert.ok(fs.existsSync(iconPath), `Manifest icon missing on disk: ${icon.src}`);
  }

  // Validate sw.js SHELL_FILES match files on disk
  const swText = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const shellMatch = swText.match(/const\s+SHELL_FILES\s*=\s*\[([\s\S]*?)\];/);
  assert.ok(shellMatch, 'Could not locate SHELL_FILES in sw.js');
  const shellPaths = Array.from(shellMatch[1].matchAll(/['"]([^'"]+)['"]/g), m => m[1]);
  for (const entry of shellPaths) {
    if (entry === './') continue;
    const rel = entry.replace(/^\.\//, '');
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `sw.js SHELL_FILES missing asset: ${entry}`);
  }

  // Validate index.html inline diagnostic script compiles cleanly
  const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const firstScriptMatch = indexHtml.match(/<script>\s*\(\(\)\s*=>\s*\{[\s\S]*?\}\)\(\);\s*<\/script>/);
  assert.ok(firstScriptMatch, 'Missing diagnostic inline script in index.html');
  const inlineJs = firstScriptMatch[0].replace(/^<script>|<\/script>$/g, '');
  new vm.Script(inlineJs, { filename: 'index-inline-diagnostics.js' });

  console.log(`PASS static/runtime checks (${requiredFiles.length} assets, manifest, sw.js SHELL_FILES, index.html inline JS)`);
}

async function verifyServerEndpoints() {
  const port = await getFreePort();
  const child = spawn(process.execPath, ['server.js'], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let stderr = '';
  child.stderr.on('data', chunk => { stderr += chunk.toString(); });

  try {
    const baseUrl = `http://127.0.0.1:${port}`;
    let ready = false;
    for (let i = 0; i < 40; i++) {
      try {
        const res = await fetch(`${baseUrl}/`);
        if (res.ok) { ready = true; break; }
      } catch (e) {}
      await new Promise(r => setTimeout(r, 150));
    }
    assert.ok(ready, `server.js did not become ready on port ${port}: ${stderr}`);

    // Shell endpoints
    for (const reqPath of ['/', '/index.html', '/launcher.css', '/launcher.js', '/sw.js', '/manifest.webmanifest']) {
      const res = await fetch(`${baseUrl}${reqPath}`);
      assert.equal(res.status, 200, `Expected 200 for ${reqPath}`);
      assert.equal(res.headers.get('cross-origin-opener-policy'), 'same-origin');
      assert.equal(res.headers.get('cross-origin-embedder-policy'), 'require-corp');
      assert.equal(res.headers.get('cross-origin-resource-policy'), 'same-origin');
    }

    // Runtime & cross-origin readable assets
    const runtimeProbes = [
      ['/jszip.min.js', 'text/javascript'],
      ['/runtime/ruffle/ruffle.js', 'text/javascript'],
      ['/runtime/pyodide/pyodide.asm.wasm', 'application/wasm'],
      ['/runtime/emulatorjs/data/cores/snes9x-wasm.data', 'application/octet-stream'],
      ['/runtime/audio/ogg-vorbis-decoder.min.js', 'text/javascript'],
      ['/runtime/live2d/live2dcubismcore.min.js', 'text/javascript']
    ];
    for (const [reqPath, expectedMime] of runtimeProbes) {
      const res = await fetch(`${baseUrl}${reqPath}`);
      assert.equal(res.status, 200, `Expected 200 for ${reqPath}`);
      assert.equal(res.headers.get('cross-origin-resource-policy'), 'cross-origin');
      assert.equal(res.headers.get('access-control-allow-origin'), '*');
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      assert.ok(ct.includes(expectedMime), `Expected ${expectedMime} for ${reqPath}, got ${ct}`);
    }

    // Sensitive files must be blocked (404)
    for (const blocked of ['/server.js', '/package.json', '/.gitignore', '/node_modules/express/package.json']) {
      const res = await fetch(`${baseUrl}${blocked}`);
      assert.equal(res.status, 404, `Blocked path ${blocked} returned ${res.status}`);
    }

    console.log('PASS server HTTP, MIME, COOP/COEP/CORP, and security blocklist checks');
  } finally {
    child.kill('SIGTERM');
    await new Promise(r => child.once('exit', r));
  }
}

function verifyCrossPlatformEngines() {
  const profiles = {
    desktop: {
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
      platform: 'Win32',
      maxTouchPoints: 0
    },
    android: {
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
      platform: 'Linux armv8l',
      maxTouchPoints: 5
    },
    ios: {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
      platform: 'iPhone',
      maxTouchPoints: 5
    }
  };

  for (const [name, nav] of Object.entries(profiles)) {
    const storage = new Map();
    const win = {
      location: { href: 'https://retrotitles.local/' },
      isSecureContext: true,
      crossOriginIsolated: true,
      localStorage: {
        getItem: k => (storage.has(k) ? storage.get(k) : null),
        setItem: (k, v) => storage.set(k, String(v)),
        removeItem: k => storage.delete(k)
      },
      navigator: { ...nav, getGamepads: () => [] },
      matchMedia: () => ({ matches: name !== 'desktop' }),
      performance: { now: () => Date.now() },
      document: {
        createElement: () => ({ style: {}, getContext: () => null, addEventListener: () => {} }),
        getElementById: () => null,
        documentElement: { dataset: {} }
      },
      addEventListener: () => {},
      removeEventListener: () => {},
      requestAnimationFrame: () => 0,
      cancelAnimationFrame: () => {},
      URL,
      Blob,
      DOMParser: class {},
      MutationObserver: class {}
    };
    win.window = win;
    const ctx = vm.createContext({ ...win, console, setTimeout, clearTimeout, setInterval, clearInterval });
    for (const file of ['compatibility.js', 'controls-manager.js', 'setup-manager.js']) {
      vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), ctx, { filename: file });
    }

    const comp = win.__retrotitlesCompatibility;
    assert.equal(comp.findRpgMakerIndex(['www/index.html', 'www/data/System.json', 'www/js/rpg_core.js']), 'www/index.html');
    assert.equal(comp.findRpgMakerIndex(['index.html', 'data/System.json', 'js/rmmz_core.js']), 'index.html');
    assert.equal(comp.isDesktopRpgMaker(['Game.exe', 'Game.rgss3a']), true);
    assert.equal(comp.inspectGodotWeb(['index.html', 'game.pck', 'game.wasm'])?.name, 'Godot Web');
    assert.equal(comp.detectLive2dMarkers(['char/model.moc3', 'char/model.model3.json']).cubism4, true);
    assert.equal(comp.detectLive2dMarkers(['char/model.moc', 'char/model.model.json']).cubism2, true);

    const cm = win.__retrotitlesControls;
    const p1 = cm.resolvePlayerMapping({}, 'snes', 'snes', 0);
    assert.ok(p1.a && p1.b && p1.up && p1.start);
    const n64vg = cm.buildEjsVirtualGamepadSettings('n64', 'both');
    assert.ok(n64vg.some(b => b.id === 'l' && b.location === 'top'));
    assert.ok(n64vg.some(b => b.id === 'r' && b.location === 'top'));

  }

  console.log('PASS cross-platform Desktop, Android, and iOS Safari engine unit checks');
}

async function verifyAudioPatch() {
  const launcherSrc = fs.readFileSync(path.join(ROOT, 'launcher.js'), 'utf8');
  const startMarker = 'const AUDIO_PATCH_FN = function (oggDecoderUrl) {';
  const endMarker = '\n};\n\nconst addCtl =';
  const startIdx = launcherSrc.indexOf(startMarker);
  assert.ok(startIdx >= 0, 'Could not find AUDIO_PATCH_FN in launcher.js');
  const endIdx = launcherSrc.indexOf(endMarker, startIdx);
  assert.ok(endIdx > startIdx, 'Could not find end of AUDIO_PATCH_FN in launcher.js');
  const fnExpr = launcherSrc.slice(startIdx + 'const AUDIO_PATCH_FN = '.length, endIdx + 2);

  const makeOggBytes = () => new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0x00, 0x02, 0x00, 0x00]);
  const makeHarness = ({ canPlayVorbis, nativeImpl, wasmImpl, fetchImpl }) => {
    class MockElement { setAttribute() {} }
    class MockHTMLMediaElement extends MockElement {
      constructor() { super(); this._src = ''; }
      get src() { return this._src; }
      set src(v) { this._src = String(v || ''); }
      getAttribute(k) { return k === 'src' ? this._src : ''; }
      load() {}
      play() { return Promise.resolve(); }
    }
    class MockAudioContext {
      constructor() { this.state = 'running'; this.destination = {}; }
      createBuffer(ch, len, sr) {
        return { numberOfChannels: ch, length: len, sampleRate: sr, copyToChannel() {}, getChannelData: () => new Float32Array(len) };
      }
      createBufferSource() { return { connect() {}, start() {} }; }
      resume() { return Promise.resolve(); }
      decodeAudioData(buf, ok, err) { return nativeImpl(buf, ok, err); }
    }
    const win = {
      addEventListener() {},
      document: {
        createElement: tag => tag === 'audio'
          ? { canPlayType: type => (canPlayVorbis === true && type.includes('vorbis') ? 'probably' : (canPlayVorbis === 'maybe' ? 'maybe' : '')) }
          : {},
        head: { appendChild() {} },
        documentElement: { appendChild() {} }
      },
      AudioContext: MockAudioContext,
      HTMLMediaElement: MockHTMLMediaElement,
      Element: MockElement,
      Audio: function (src) { const el = new MockHTMLMediaElement(); if (src) el.src = src; return el; },
      fetch: fetchImpl || (() => Promise.reject(new Error('offline'))),
      URL,
      Blob,
      'ogg-vorbis-decoder': {
        OggVorbisDecoder: class {
          constructor() { this.ready = Promise.resolve(); }
          decodeFile(bytes) { return wasmImpl(bytes); }
          reset() { return Promise.resolve(); }
        }
      }
    };
    win.window = win;
    const ctx = vm.createContext({ ...win, Uint8Array, ArrayBuffer, DataView, Promise, Set, Error, console, setTimeout, clearTimeout });
    const patchFn = vm.runInContext('(' + fnExpr + ')', ctx, { filename: 'audio-patch.js' });
    patchFn('https://retrotitles.local/runtime/audio/ogg-vorbis-decoder.min.js');
    return { ctx: new win.AudioContext(), win, MockHTMLMediaElement };
  };

  // 1. Native Ogg supported -> uses native first; falls back to WASM on failure
  {
    let nativeCalls = 0, wasmCalls = 0;
    const { ctx } = makeHarness({
      canPlayVorbis: true,
      nativeImpl: () => { nativeCalls++; return Promise.resolve({ tag: 'native-ok' }); },
      wasmImpl: () => { wasmCalls++; return Promise.resolve({ samplesDecoded: 4, sampleRate: 44100, channelData: [new Float32Array(4)] }); }
    });
    const out = await ctx.decodeAudioData(makeOggBytes().buffer);
    assert.equal(out.tag, 'native-ok');
    assert.equal(nativeCalls, 1);
    assert.equal(wasmCalls, 0);
  }
  {
    let nativeCalls = 0, wasmCalls = 0;
    const { ctx } = makeHarness({
      canPlayVorbis: true,
      nativeImpl: () => { nativeCalls++; return Promise.reject(new Error('native failed')); },
      wasmImpl: () => { wasmCalls++; return Promise.resolve({ samplesDecoded: 8, sampleRate: 44100, channelData: [new Float32Array(8)] }); }
    });
    const out = await ctx.decodeAudioData(makeOggBytes().buffer);
    assert.equal(out.length, 8);
    assert.equal(nativeCalls, 1);
    assert.equal(wasmCalls, 1);
  }

  // 2. Native Ogg NOT supported (even if canPlayType('audio/ogg') returns 'maybe') -> WASM first, falls back to native (e.g. Opus-in-Ogg)
  {
    let nativeCalls = 0, wasmCalls = 0;
    const { ctx } = makeHarness({
      canPlayVorbis: 'maybe',
      nativeImpl: () => { nativeCalls++; return Promise.resolve({ tag: 'native-opus' }); },
      wasmImpl: () => { wasmCalls++; return Promise.reject(new Error('unsupported codec opus')); }
    });
    const out = await ctx.decodeAudioData(makeOggBytes().buffer);
    assert.equal(out.tag, 'native-opus');
    assert.equal(wasmCalls, 1);
    assert.equal(nativeCalls, 1);
  }

  // 3. successCb throwing must NOT invoke errorCb or trigger a second fallback decode
  {
    let nativeCalls = 0, wasmCalls = 0, errCalled = false;
    const { ctx } = makeHarness({
      canPlayVorbis: true,
      nativeImpl: () => { nativeCalls++; return Promise.resolve({ tag: 'native-ok' }); },
      wasmImpl: () => { wasmCalls++; return Promise.resolve({ samplesDecoded: 4, sampleRate: 44100, channelData: [new Float32Array(4)] }); }
    });
    await assert.rejects(() => ctx.decodeAudioData(
      makeOggBytes().buffer,
      () => { throw new Error('game callback bug'); },
      () => { errCalled = true; }
    ), /game callback bug/);
    assert.equal(errCalled, false);
    assert.equal(nativeCalls, 1);
    assert.equal(wasmCalls, 0);
  }

  // 4. transcodeOggMedia clears __rtOggLoading on failure so retries work
  {
    let fetches = 0;
    const { win } = makeHarness({
      canPlayVorbis: false,
      nativeImpl: () => Promise.reject(new Error('no native')),
      wasmImpl: () => Promise.reject(new Error('no wasm')),
      fetchImpl: () => { fetches++; return Promise.reject(new Error('network blip')); }
    });
    const el = new win.Audio();
    el.src = 'https://retrotitles.local/audio/bgm/Theme1.ogg';
    await el.__rtOggPromise;
    assert.equal(el.__rtOggLoading, '');
    el.src = 'https://retrotitles.local/audio/bgm/Theme1.ogg';
    await el.__rtOggPromise;
    assert.equal(fetches, 2);
  }

  console.log('PASS RPG Maker AUDIO_PATCH_FN native/WASM fallback, callback isolation, and retry checks');
}

function verifyAuditFixes() {
  // 1. Every key and alt in controls-manager.js PRESETS and ACTIONS resolves to a non-zero keyCode
  const storage = new Map();
  const win = {
    location: { href: 'https://retrotitles.local/' },
    localStorage: {
      getItem: k => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: k => storage.delete(k)
    },
    navigator: { userAgent: 'Chrome/131', platform: 'Win32', maxTouchPoints: 0, getGamepads: () => [] },
    document: { createElement: () => ({ style: {}, addEventListener: () => {} }), getElementById: () => null, documentElement: { dataset: {} } },
    addEventListener: () => {},
    removeEventListener: () => {}
  };
  win.window = win;
  const ctx = vm.createContext({ ...win, console });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'controls-manager.js'), 'utf8'), ctx, { filename: 'controls-manager.js' });
  const cm = win.__retrotitlesControls;
  assert.ok(cm.keySpec('NumpadEnter').keyCode === 13, 'NumpadEnter must resolve to keyCode 13');
  assert.ok(cm.KEY_OPTIONS.includes('NumpadEnter'), 'KEY_OPTIONS must include NumpadEnter');
  for (const action of cm.ACTIONS) {
    if (action.defaultKey) {
      assert.ok(cm.keySpec(action.defaultKey).keyCode > 0, `Action ${action.id} defaultKey ${action.defaultKey} unresolved`);
    }
    if (action.defaultAlt) {
      assert.ok(cm.keySpec(action.defaultAlt).keyCode > 0, `Action ${action.id} defaultAlt ${action.defaultAlt} unresolved`);
    }
  }
  for (const [presetName, preset] of Object.entries(cm.PRESETS)) {
    for (const [actionId, bind] of Object.entries(preset.bindings || {})) {
      if (bind?.key) {
        assert.ok(cm.keySpec(bind.key).keyCode > 0, `Preset ${presetName}.${actionId} key ${bind.key} unresolved`);
      }
      if (bind?.alt) {
        assert.ok(cm.keySpec(bind.alt).keyCode > 0, `Preset ${presetName}.${actionId} alt ${bind.alt} unresolved`);
      }
    }
  }

  // 2. sw.js guards sw.js from stream interception and handles HEAD cache lookups via GET
  const swSrc = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(swSrc.includes("relPath !== 'sw.js'"), 'sw.js must guard sw.js from active game stream interception');
  assert.ok(swSrc.includes("const cacheKey = isHead ? new Request(request.url, { method: 'GET' }) : request;"), 'sw.js must resolve HEAD requests against GET cache entries');

  // 3. file-manager.js writeRecord queries full records via index instead of getSummaryRecords()
  const fmSrc = fs.readFileSync(path.join(ROOT, 'file-manager.js'), 'utf8');
  const writeRecIdx = fmSrc.indexOf('async function writeRecord(');
  const writeRecBody = writeRecIdx >= 0 ? fmSrc.slice(writeRecIdx, writeRecIdx + 2000) : '';
  assert.ok(writeRecBody.includes("index('parentArchiveId').getAll(previous.id)"), 'file-manager.js writeRecord must fetch full child records from IndexedDB');
  assert.ok(!writeRecBody.includes('getSummaryRecords()'), 'file-manager.js writeRecord must not overwrite child records with summary objects');

  // 4. backup-manager.js restricts cover MIME types (no SVG) and catches localStorage errors
  const bmSrc = fs.readFileSync(path.join(ROOT, 'backup-manager.js'), 'utf8');
  assert.ok(bmSrc.includes('ALLOWED_COVER_TYPES'), 'backup-manager.js must enforce ALLOWED_COVER_TYPES');
  const coverSetMatch = bmSrc.match(/ALLOWED_COVER_TYPES\s*=\s*new\s+Set\(\[([^\]]+)\]\)/);
  assert.ok(coverSetMatch && !coverSetMatch[1].includes('svg'), 'ALLOWED_COVER_TYPES must exclude image/svg+xml');
  assert.ok(bmSrc.includes('skippedSettings'), 'backup-manager.js must catch per-key localStorage.setItem errors');

  // 5. launcher.js runtime probe requires res.ok and .7z branch validates RPG Maker projects
  const launcherSrc = fs.readFileSync(path.join(ROOT, 'launcher.js'), 'utf8');
  assert.ok(launcherSrc.includes('if (res.ok) {'), 'launcher.js checkRuntimeAssets must require res.ok');
  assert.ok(!launcherSrc.includes('if (res.ok || res.status !== 404)'), 'launcher.js checkRuntimeAssets must not treat 403/500 as available');
  const sevenZIdx = launcherSrc.indexOf("if (ext === '7z') {");
  const sevenZBody = sevenZIdx >= 0 ? launcherSrc.slice(sevenZIdx, sevenZIdx + 1600) : '';
  assert.ok(sevenZBody.includes('isDesktopRpgMaker(arcNames)'), 'launcher.js .7z branch must check isDesktopRpgMaker');
  assert.ok(sevenZBody.includes('inspectRpgMaker(arcNames)'), 'launcher.js .7z branch must check inspectRpgMaker');

  // 6. Verify upscaler, CRT/HDR, and Theater mode are removed and replaced by working tools + iOS optimizations
  assert.ok(!fs.existsSync(path.join(ROOT, 'upscaler.js')), 'upscaler.js should be removed');
  const indexSrc = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const pkgSrc = fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(ROOT, 'launcher.css'), 'utf8');
  const saveSrc = fs.readFileSync(path.join(ROOT, 'save-manager.js'), 'utf8');
  const pwaSrc = fs.readFileSync(path.join(ROOT, 'pwa.js'), 'utf8');
  const setupSrc = fs.readFileSync(path.join(ROOT, 'setup-manager.js'), 'utf8');
  assert.ok(!swSrc.includes('upscaler.js'), 'sw.js must not reference upscaler.js');
  assert.ok(swSrc.includes('worker-engine.js'), 'sw.js must cache worker-engine.js');
  assert.ok(!pkgSrc.includes('upscaler.js'), 'package.json must not reference upscaler.js');
  assert.ok(pkgSrc.includes('worker-engine.js'), 'package.json must check worker-engine.js');
  assert.ok(!indexSrc.includes('upscaler.js') && !indexSrc.includes('upscaler-drawer') && !indexSrc.includes('popout-game') && !indexSrc.includes('perf-hud'), 'index.html must not contain removed upscaler/theater/perf-hud elements');
  for (const id of ['quick-save-btn', 'pause-resume-btn', 'screenshot-btn', 'shutter-flash', 'shot-toast']) {
    assert.ok(indexSrc.includes(`id="${id}"`), `index.html missing expected element #${id}`);
  }
  for (const removed of ['id="quick-mute-btn"', 'id="game-mute"', 'id="mute-on-hidden"', 'id="game-mute-on-hidden"', 'id="code"']) {
    assert.ok(!indexSrc.includes(removed), `index.html must not contain removed element ${removed}`);
  }
  assert.ok(indexSrc.includes('rt-spark'), 'index.html must include ambient sparkle elements');
  assert.ok(!cssSrc.includes('background-attachment: fixed'), 'launcher.css must not use background-attachment: fixed');
  assert.ok(!cssSrc.includes('.hub-shell.is-theater') && !cssSrc.includes('.hub-upscaler-drawer') && !cssSrc.includes('.hub-source-collapse'), 'launcher.css must remove theater, upscaler, and source inspector rules');
  assert.ok(cssSrc.includes('html.rt-ios') && cssSrc.includes('body.rt-game-active'), 'launcher.css must include iOS/active-game blur optimizations');
  assert.ok(cssSrc.includes('rt-tilt-active') && cssSrc.includes('rt-spark') && cssSrc.includes('rt-shot-toast'), 'launcher.css must include 3D tilt, sparkles, and screenshot toast styles');
  assert.ok(!launcherSrc.includes('preserveDrawingBuffer: true'), 'launcher.js must not force preserveDrawingBuffer: true');
  assert.ok(launcherSrc.includes('restoreDrawHooks()'), 'launcher.js monitorFn must restore draw hooks after first frame');
  assert.ok(launcherSrc.includes('rt-capture-frame') && launcherSrc.includes('emulator.takeScreenshot'), 'launcher.js must support reliable EmulatorJS and iframe frame capture');
  assert.ok(!launcherSrc.includes('quick-mute-btn') && !launcherSrc.includes('game-mute') && !launcherSrc.includes('mute-on-hidden'), 'launcher.js must remove mute controls');
  assert.ok(launcherSrc.includes('__retrotitlesWorker') && launcherSrc.includes('__retrotitlesScheduler'), 'launcher.js must integrate worker and scheduler');
  assert.ok(launcherSrc.includes('startGamepadPolling()'), 'launcher.js must gate gamepad rAF polling on connected gamepads');
  assert.ok(saveSrc.includes('getAllKeys()') && saveSrc.includes('SAVE_SIZES_KEY') && !saveSrc.includes('openCursor()'), 'save-manager.js must avoid full-blob openCursor scans');
  assert.ok(saveSrc.includes('STORAGE_ESTIMATE_TTL_MS'), 'save-manager.js must throttle storage.estimate()');
  assert.ok(setupSrc.includes('biosDbPromise'), 'setup-manager.js must cache BIOS IndexedDB connection');
  assert.ok(pwaSrc.includes('setTimeout(updateStorageStatus,1500)'), 'pwa.js must defer storage estimate on boot');

  console.log('PASS audit regression checks (controls, sw.js, IndexedDB, backup, runtime probe, 7z, screenshot, worker, animations & iOS optimizations)');
}

verifyStaticAndRuntimeAssets();
await verifyServerEndpoints();
verifyCrossPlatformEngines();
await verifyAudioPatch();
verifyAuditFixes();

