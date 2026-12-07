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
    'index.html', 'launcher.css', 'launcher.js', 'compatibility.js', 'controls-manager.js',
    'upscaler.js', 'setup-manager.js', 'file-manager.js', 'save-manager.js', 'backup-manager.js',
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
    'runtime/emulatorjs/data/cores/dosbox_pure-thread-wasm.data',
    'runtime/v86/libv86.js', 'runtime/v86/v86.wasm', 'runtime/v86/v86-fallback.wasm',
    'runtime/v86/seabios.bin', 'runtime/v86/vgabios.bin'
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
      ['/runtime/live2d/live2dcubismcore.min.js', 'text/javascript'],
      ['/runtime/v86/libv86.js', 'text/javascript']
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
    for (const file of ['compatibility.js', 'controls-manager.js', 'upscaler.js', 'setup-manager.js']) {
      vm.runInContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), ctx, { filename: file });
    }

    const comp = win.__retrotitlesCompatibility;
    assert.equal(comp.findRpgMakerIndex(['www/index.html', 'www/data/System.json', 'www/js/rpg_core.js']), 'www/index.html');
    assert.equal(comp.findRpgMakerIndex(['index.html', 'data/System.json', 'js/rmmz_core.js']), 'index.html');
    assert.equal(comp.isDesktopRpgMaker(['Game.exe', 'Game.rgss3a']), true);
    assert.equal(comp.inspectGodotWeb(['index.html', 'game.pck', 'game.wasm'])?.name, 'Godot Web');
    assert.equal(comp.detectLive2dMarkers(['char/model.moc3', 'char/model.model3.json']).cubism4, true);
    assert.equal(comp.detectLive2dMarkers(['char/model.moc', 'char/model.model.json']).cubism2, true);
    assert.equal(comp.inspectWebEngine(['Game/index.html', 'Game/Build/Game.loader.js', 'Game/Build/Game.wasm'])?.name, 'Unity');
    assert.equal(comp.inspectWebEngine(['VN/renpy.html', 'VN/renpy.wasm', 'VN/renpy.js'])?.name, "Ren'Py");
    assert.equal(comp.inspectWebEngine(['UE/MyGame-HTML5-Shipping.html', 'UE/UE4Game.js', 'UE/UE4Game.wasm'])?.name, 'Unreal Engine');
    assert.equal(comp.inspectWebEngine(['Story/index.html', 'Story/tyrano/tyrano.js'])?.name, 'VN');
    assert.equal(comp.inspectWebEngine(['RPG/www/index.html', 'RPG/www/data/System.json', 'RPG/www/js/rpg_core.js'])?.name, 'RPGM');
    assert.equal(comp.inspectDesktopEngine(['MyUnityGame/Game.exe', 'MyUnityGame/UnityPlayer.dll'])?.name, 'Unity');
    assert.equal(comp.inspectDesktopEngine(['MyRenpy/Game.exe', 'MyRenpy/renpy/common/00action.rpy'])?.name, "Ren'Py");
    assert.equal(comp.inspectDesktopEngine(['MyUnreal/Game-Win64-Shipping.exe', 'MyUnreal/Engine/Binaries/Win64/x.dll'])?.name, 'Unreal Engine');
    assert.equal(comp.inspectDesktopEngine(['MyVN/Game.exe', 'MyVN/data.xp3'])?.name, 'VN');

    const cm = win.__retrotitlesControls;
    const p1 = cm.resolvePlayerMapping({}, 'snes', 'snes', 0);
    assert.ok(p1.a && p1.b && p1.up && p1.start);
    const n64vg = cm.buildEjsVirtualGamepadSettings('n64', 'both');
    assert.ok(n64vg.some(b => b.id === 'l' && b.location === 'top'));
    assert.ok(n64vg.some(b => b.id === 'r' && b.location === 'top'));

    const up = win.__retrotitlesUpscaler;
    const cfg = up.getConfig();
    assert.equal(cfg.pipeline, 'webgl2');
    assert.equal(cfg.dprCap, name === 'ios' ? '1x' : 'native');
    const snesCfg = up.setActiveSystem('snes');
    assert.equal(snesCfg.pipeline, 'webgl2');
    assert.equal(snesCfg.preset, 'crt-trinitron');
    assert.equal(up.getSystemProfileInfo().source, 'recommended');
    for (const [engSys, expectedPreset] of [['vn', 'arcade-hdr'], ['renpy', 'arcade-hdr'], ['unity', 'arcade-hdr'], ['rpgm', 'pixel-smooth'], ['unreal', 'arcade-hdr'], ['v86', 'arcade-hdr']]) {
      const engCfg = up.setActiveSystem(engSys);
      assert.equal(engCfg.pipeline, 'webgl2');
      assert.equal(engCfg.preset, expectedPreset);
      assert.equal(up.getSystemProfileInfo().source, 'recommended');
    }
    const detailed = up.updateConfig({ perfHudMode: 'detailed', fpsBoost: true, smoothStrength: 75 });
    assert.equal(detailed.perfHudMode, 'detailed');
    assert.equal(detailed.fpsBoost, true);
    assert.equal(detailed.smoothStrength, 75);
  }

  // Validate upscaler WebGL2 GLSL source sanity
  const upscalerSrc = fs.readFileSync(path.join(ROOT, 'upscaler.js'), 'utf8');
  assert.ok(upscalerSrc.includes('#version 300 es'), 'Missing WebGL2 #version 300 es header');
  assert.ok(!/float\s+\w+\s*=\s*vec3/.test(upscalerSrc) && !/vec3\s+\w+\s*=\s*0\.0\s*;/.test(upscalerSrc), 'Potential GLSL scalar/vec3 mismatch detected');

  console.log('PASS cross-platform Desktop, Android, and iOS Safari engine unit checks');
}

verifyStaticAndRuntimeAssets();
await verifyServerEndpoints();
verifyCrossPlatformEngines();
