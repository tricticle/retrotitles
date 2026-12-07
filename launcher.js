const $ = id => document.getElementById(id);
let html = '', name = 'Title', portable = true;

const {
  inspectRpgMaker,
  isDesktopRpgMaker,
  inspectGodotWeb,
  inspectWebEngine,
  inspectDesktopEngine,
  detectHtmlEngine,
  inspectExeBuffer,
  findStreamIndex,
  findMissingRpgMakerScripts,
  resolveLive2dRuntimePath,
  detectLive2dMarkers,
  extract7zEntries,
  filesFromDrop,
  filesFromDirectoryHandle
} = window.__retrotitlesCompatibility;
const getDesktopRunner = () => window.__retrotitlesDesktopRunner || null;

const isIOSWebKit = () => Boolean((navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) || /iPad|iPhone|iPod/i.test(navigator.userAgent || ''));
const isSafariWebKit = () => {
  const ua = navigator.userAgent || '';
  return isIOSWebKit() || (/Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox|FxiOS|CriOS|Android/i.test(ua));
};
window.__retrotitlesDownloadBlob = async function (blob, filename) {
  if (!blob) return;
  const safeName = String(filename || 'download.bin');
  const isStandalone = Boolean(window.navigator?.standalone || window.matchMedia?.('(display-mode: standalone)')?.matches);
  if (isIOSWebKit() && isStandalone && typeof navigator.share === 'function' && typeof File === 'function') {
    try {
      const shareFile = new File([blob], safeName, { type: blob.type || 'application/octet-stream' });
      if (!navigator.canShare || navigator.canShare({ files: [shareFile] })) {
        await navigator.share({ files: [shareFile], title: safeName });
        return;
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = safeName;
  link.rel = 'noopener';
  link.style.display = 'none';
  (document.body || document.documentElement).appendChild(link);
  link.click();
  setTimeout(() => {
    try { link.remove(); } catch (e) {}
    URL.revokeObjectURL(url);
  }, 15000);
};

const EMULATORJS_VERSION = '4.2.3';
const desktopRpgMakerMessage = 'Native desktop RPG Maker/Steam builds cannot run in this browser. If the install includes a compatible MV/MZ browser export under www/ (index.html, data/System.json, and js/rpg_core.js or js/rmmz_core.js), choose the game folder or ZIP; otherwise run it through Steam.';

const tabIds = ['library', 'play', 'files', 'controls', 'setup'];
let gamepadLoopId = 0;

function activateTab(id, focus = false) {
  if (!tabIds.includes(id)) return;
  tabIds.forEach(tabId => {
    const tab = $('tab-' + tabId);
    const panel = $('panel-' + tabId);
    const selected = tabId === id;
    if (tab) {
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }
    if (panel) panel.hidden = !selected;
  });
  if (id === 'controls') startGamepadVisualizer();
  else stopGamepadVisualizer();
  if (id === 'setup') refreshSetupPanel();
  if (focus) $('tab-' + id)?.focus();
}

const tabbar = document.querySelector('.lp-tabbar');
tabbar?.addEventListener('click', event => {
  const tab = event.target.closest('[role="tab"]');
  if (tab) activateTab(tab.id.slice(4));
});
tabbar?.addEventListener('keydown', event => {
  const current = tabIds.indexOf(document.activeElement?.id?.slice(4));
  let next = current;
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (current + 1) % tabIds.length;
  else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (current + tabIds.length - 1) % tabIds.length;
  else if (event.key === 'Home') next = 0;
  else if (event.key === 'End') next = tabIds.length - 1;
  else return;
  event.preventDefault();
  activateTab(tabIds[next], true);
});

const settingsDialog = $('settings-dialog');
$('settings-open')?.addEventListener('click', () => settingsDialog.showModal());
$('settings-controls-link')?.addEventListener('click', () => { settingsDialog.close(); activateTab('controls'); });
$('settings-files-link')?.addEventListener('click', () => { settingsDialog.close(); activateTab('files'); });

if ($('rail-isolation-state')) {
  $('rail-isolation-state').textContent = window.crossOriginIsolated
    ? 'COOP/COEP · Multi-thread ON'
    : 'Single-thread mode';
}

let runtimePreference = null;
try {
  runtimePreference = localStorage.getItem('retrotitles-local-runtimes');
  if (runtimePreference !== null) $('local-runtime').checked = runtimePreference === 'true';
} catch (e) {}
if ($('runtime-note')) $('runtime-note').hidden = !$('local-runtime').checked;
if ($('local-runtime')) {
  $('local-runtime').onchange = () => {
    $('runtime-note').hidden = !runtimeIsLocal();
    runtimePreference = String(runtimeIsLocal());
    try { localStorage.setItem('retrotitles-local-runtimes', runtimePreference); } catch (e) {}
  };
}

let busyWarningTimer = null;
let activeLaunchKey = null, playLoadingActive = false;
function updatePlayLoadingProgress(statusText, progress = null) {
  if (!playLoadingActive) return;
  const statusEl = $('play-loading-status'), bar = $('play-loading-progress'), pct = $('play-loading-pct');
  if (statusEl && statusText) statusEl.textContent = statusText;
  if (bar) {
    if (progress && Number.isFinite(progress.total) && progress.total > 0) {
      const val = Math.min(100, Math.max(0, (progress.done / progress.total) * 100));
      bar.value = val;
      if (pct) pct.textContent = Math.round(val) + '%';
    } else {
      bar.removeAttribute('value');
      if (pct) pct.textContent = '';
    }
  }
}
function setPlayLoading(active, { title = '', meta = '', status = '', progress = null } = {}) {
  playLoadingActive = Boolean(active);
  const card = $('play-loading');
  if (card) card.hidden = !playLoadingActive;
  if (playLoadingActive) {
    if (title && $('play-loading-title')) $('play-loading-title').textContent = title;
    if (meta && $('play-loading-meta')) $('play-loading-meta').textContent = meta;
    updatePlayLoadingProgress(status || 'Reading local file & initializing runtime…', progress);
    activateTab('play');
  }
  syncPlayEmpty();
}
const msg = (text, busy = false, level = 'info', progress = null, cancelable = true) => {
  const output = $('msg'), textOutput = $('msg-text'), bar = $('load-progress');
  if (!output || !textOutput || !bar) return;
  textOutput.textContent = text;
  output.setAttribute('aria-busy', String(busy));
  output.classList.toggle('is-visible', Boolean(text) || busy);
  bar.hidden = !busy;
  if (busy && progress && Number.isFinite(progress.total) && progress.total > 0) {
    bar.value = Math.min(100, (progress.done / progress.total) * 100);
  } else {
    bar.removeAttribute('value');
  }
  $('load-cancel').hidden = !busy || !cancelable;
  if (busy && playLoadingActive) updatePlayLoadingProgress(text, progress);
  if (!progress) window.__retrotitlesLog?.(level, text, 'app');
  if (busyWarningTimer) clearTimeout(busyWarningTimer);
  if (busy) {
    busyWarningTimer = setTimeout(() => {
      if (output.getAttribute('aria-busy') !== 'true') return;
      const warning = 'Still processing after 90 seconds. Large files can take time; open Console to inspect details.';
      textOutput.textContent = warning;
      if (playLoadingActive) updatePlayLoadingProgress(warning, null);
      window.__retrotitlesLog?.('warn', warning, 'app');
    }, 90000);
  }
};

let lastIngestProgressAt = 0;
const reportIngestProgress = progress => {
  if (progress.phase === 'hash' && progress.done < progress.total) {
    const now = performance.now();
    if (now - lastIngestProgressAt < 120) return;
    lastIngestProgressAt = now;
  }
  const percent = progress.total > 0 ? Math.min(100, Math.floor((progress.done / progress.total) * 100)) : 0;
  let text;
  if (progress.phase === 'extract') {
    text = 'Unpacking ' + progress.fileName + ' — ' + progress.fileIndex + ' of ' + progress.fileCount + ' files (' + percent + '%)';
  } else if (progress.phase === 'hash') {
    text = 'Indexing ' + progress.fileName + ' — ' + percent + '% (' + progress.fileIndex + ' of ' + progress.fileCount + ')';
  } else if (progress.direct) {
    text = 'Linked ' + progress.fileName + ' — ' + progress.fileIndex + ' of ' + progress.fileCount;
  } else {
    text = 'Saved ' + progress.fileName + ' locally — ' + percent + '% (' + progress.fileIndex + ' of ' + progress.fileCount + ')';
  }
  msg(text, true, 'info', progress.total > 0 ? { done: progress.done, total: progress.total } : null, false);
};
window.__retrotitlesIngestProgress = reportIngestProgress;

const b64 = buf => {
  const u = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
};
const esc = s => s.replace(/<\/script/gi, '<\\/script');
const HEAD = '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>retrotitles</title>';

const CORES = {
  a52: 'atari5200', a26: 'atari2600', a78: 'atari7800', vb: 'vb', vboy: 'vb',
  nes: 'nes', fds: 'nes', unif: 'nes', unf: 'nes', smc: 'snes', sfc: 'snes', swc: 'snes', fig: 'snes', bs: 'snes', st: 'snes',
  gb: 'gb', gbc: 'gb', dmg: 'gb', gba: 'gba', n64: 'n64', z64: 'n64', v64: 'n64', u1: 'n64', ndd: 'n64', nds: 'nds',
  md: 'segaMD', mdx: 'segaMD', gen: 'segaMD', smd: 'segaMD', sms: 'segaMS', gg: 'segaGG', sg: 'segaMS', sgd: 'segaMS', '32x': 'sega32x',
  col: 'coleco', cv: 'coleco', lnx: 'lynx', ngp: 'ngp', ngc: 'ngp', pce: 'pce', ws: 'ws', wsc: 'ws', pc2: 'ws', j64: 'jaguar', jag: 'jaguar',
  adf: 'amiga', adz: 'amiga', dms: 'amiga', fdi: 'amiga', ipf: 'amiga', hdf: 'amiga', hdz: 'amiga', lha: 'amiga', uae: 'amiga',
  d64: 'c64', d71: 'c64', d80: 'c64', d81: 'c64', d82: 'c64', g64: 'c64', g41: 'c64', x64: 'c64', nib: 'c64', d2m: 'c64', d4m: 'c64', t64: 'c64', tcrt: 'c64', prg: 'c64', p00: 'c64', crt: 'c64', cmd: 'c64', vfl: 'c64', vsf: 'c64',
  sna: 'cap32', cdt: 'cap32', cpr: 'cap32', voc: 'cap32', kcr: 'crocods',
  p: '81', z80: 'fuse', rzx: 'fuse', scl: 'fuse', trd: 'fuse', wad: 'prboom', iwad: 'prboom', pwad: 'prboom',
  cso: 'psp', prx: 'psp', elf: 'psp', conf: 'dos',
  ima: 'v86', vfd: 'v86'
};

const ENGINE_SYSTEM_LABELS = {
  vn: 'VN',
  renpy: "Ren'Py",
  unity: 'Unity',
  rpgm: 'RPGM',
  unreal: 'Unreal Engine',
  godot: 'Godot Web',
  v86: 'x86 PC (v86)'
};

const AMBIGUOUS_CANDIDATES = {
  bin: ['psx', 'segaMD', 'segaCD', 'segaSaturn', 'atari2600', '3do'],
  cue: ['psx', 'segaCD', 'segaSaturn', 'pce', '3do'],
  iso: ['psp', 'psx', 'segaCD', '3do', 'v86', 'dos'],
  chd: ['psx', 'segaCD', 'segaSaturn', 'arcade', 'mame'],
  img: ['psx', 'v86', 'dos', 'segaCD'],
  ima: ['v86', 'dos'],
  vfd: ['v86', 'dos'],
  ccd: ['psx', 'segaCD'],
  tap: ['c64', 'fuse', 'cap32'],
  dsk: ['cap32', 'crocods', 'fuse', 'amiga'],
  exe: ['dos'],
  com: ['dos'],
  bat: ['dos'],
  zip: ['arcade', 'mame', 'dos', 'v86', 'nes', 'snes', 'gba', 'segaMD']
};

const SYSTEM_CORES = {
  nes: ['fceumm', 'nestopia'], snes: ['snes9x'], gb: ['gambatte'], gba: ['mgba'], n64: ['mupen64plus_next', 'parallel_n64'],
  nds: ['melonds', 'desmume', 'desmume2015'], segaMD: ['genesis_plus_gx', 'picodrive'], segaMS: ['smsplus', 'genesis_plus_gx', 'picodrive'],
  segaGG: ['genesis_plus_gx'], segaCD: ['genesis_plus_gx', 'picodrive'], sega32x: ['picodrive'], atari5200: ['a5200'], atari2600: ['stella2014'],
  atari7800: ['prosystem'], vb: ['beetle_vb'], coleco: ['gearcoleco'], lynx: ['handy'], ngp: ['mednafen_ngp'], pce: ['mednafen_pce'],
  ws: ['mednafen_wswan'], jaguar: ['virtualjaguar'], psx: ['pcsx_rearmed', 'mednafen_psx_hw'], psp: ['ppsspp'], segaSaturn: ['yabause'],
  '3do': ['opera'], arcade: ['fbneo', 'fbalpha2012_cps1', 'fbalpha2012_cps2'], mame: ['mame2003_plus', 'mame2003'], amiga: ['puae'],
  c64: ['vice_x64sc'], c128: ['vice_x128'], pet: ['vice_xpet'], plus4: ['vice_xplus4'], vic20: ['vice_xvic'], dos: ['dosbox_pure'],
  '81': ['81'], fuse: ['fuse'], cap32: ['cap32'], crocods: ['crocods'], same_cdi: ['same_cdi'], prboom: ['prboom']
};

const BIOS_REQUIREMENTS = {
  psx: { filename: 'scph5501.bin', system: 'psx' },
  segaCD: { filename: 'bios_CD_U.bin', system: 'segaCD' },
  segaSaturn: { filename: 'sega_101.bin', system: 'segaSaturn' },
  '3do': { filename: 'panafz10.bin', system: '3do' }
};

const requiresSharedArrayBuffer = system => ['psp', 'dos'].includes(String(system).toLowerCase());
const systemCores = system => {
  if (system === 'n64' && isIOSWebKit()) return ['parallel_n64', 'mupen64plus_next'];
  return SYSTEM_CORES[system] || [system];
};
const runtimeIsLocal = () => Boolean($('local-runtime')?.checked);

const LOCAL_RUNTIME_FILES = [
  'jszip.min.js',
  'runtime/ruffle/ruffle.js',
  'runtime/ruffle/core.ruffle.16d61072ac7fdc4d5013.js',
  'runtime/pyodide/pyodide.js',
  'runtime/pyodide/pyodide.asm.js',
  'runtime/pyodide/pyodide.asm.wasm',
  'runtime/pyodide/python_stdlib.zip',
  'runtime/pyodide/pyodide-lock.json',
  'runtime/live2d/live2dcubismcore.min.js',
  'runtime/live2d/live2d.min.js',
  'runtime/live2d/pixi-live2d-display.min.js',
  'runtime/emulatorjs/data/loader.js',
  'runtime/emulatorjs/data/emulator.min.js',
  'runtime/emulatorjs/data/emulator.min.css',
  'runtime/emulatorjs/data/src/emulator.js',
  'runtime/emulatorjs/data/cores/cores.json'
];

if (runtimePreference === null && window.isSecureContext && typeof fetch === 'function') {
  Promise.all(LOCAL_RUNTIME_FILES.map(path => fetch(path, { method: 'HEAD' }).then(r => ({ path, ok: r.ok })).catch(() => ({ path, ok: false })))).then(responses => {
    const missing = responses.filter(r => !r.ok).map(r => r.path);
    if (missing.length) {
      window.__retrotitlesLog?.('info', 'Optional local runtimes absent (CDN fallback available): ' + missing.join(', '), 'runtime');
    }
    const hasEjs = !missing.includes('runtime/emulatorjs/data/loader.js');
    if (runtimePreference === null && hasEjs) {
      $('local-runtime').checked = true;
      $('runtime-note').hidden = false;
      try { localStorage.setItem('retrotitles-local-runtimes', 'true'); } catch (e) {}
    }
  }).catch(() => {});
}

async function resolveRuntimeRoot() {
  if (!runtimeIsLocal()) return 'https://cdn.emulatorjs.net/stable/data/';
  try {
    const res = await fetch(runtimeAssetUrl('runtime/emulatorjs/data/loader.js'), { method: 'HEAD', cache: 'no-store' });
    if (res.ok) return 'runtime/emulatorjs/data/';
  } catch (e) {}
  window.__retrotitlesLog?.('warn', 'Local EmulatorJS missing; falling back to CDN.', 'runtime');
  return 'https://cdn.emulatorjs.net/stable/data/';
}

async function resolveRuffleUrl() {
  if (runtimeIsLocal()) {
    try {
      const res = await fetch('runtime/ruffle/ruffle.js', { method: 'HEAD', cache: 'no-store' });
      if (res.ok) return 'runtime/ruffle/ruffle.js';
    } catch (e) {}
  }
  return 'https://unpkg.com/@ruffle-rs/ruffle';
}

async function resolvePyodideUrl() {
  if (runtimeIsLocal()) {
    try {
      const res = await fetch('runtime/pyodide/pyodide.js', { method: 'HEAD', cache: 'no-store' });
      if (res.ok) return 'runtime/pyodide/pyodide.js';
    } catch (e) {}
  }
  return 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js';
}

async function resolveV86Assets() {
  if (runtimeIsLocal()) {
    try {
      const res = await fetch('runtime/v86/libv86.js', { method: 'HEAD', cache: 'no-store' });
      if (res.ok) {
        return {
          lib: 'runtime/v86/libv86.js',
          wasm: 'runtime/v86/v86.wasm',
          seabios: 'runtime/v86/seabios.bin',
          vgabios: 'runtime/v86/vgabios.bin'
        };
      }
    } catch (e) {}
  }
  return {
    lib: 'https://cdn.jsdelivr.net/npm/v86@0.5.494/build/libv86.js',
    wasm: 'https://cdn.jsdelivr.net/npm/v86@0.5.494/build/v86.wasm',
    seabios: 'https://copy.sh/v86/bios/seabios.bin',
    vgabios: 'https://copy.sh/v86/bios/vgabios.bin'
  };
}

function v86Page(source, filename, fileSize, streamed, assets, title = 'x86 PC') {
  const absLib = new URL(assets.lib, location.href).href;
  const absWasm = new URL(assets.wasm, location.href).href;
  const absSeabios = new URL(assets.seabios, location.href).href;
  const absVgabios = new URL(assets.vgabios, location.href).href;
  const absSrc = /^(?:blob:|data:|https?:)/i.test(source) ? source : new URL(source, location.href).href;
  const ext = String(filename || '').split('.').pop().toLowerCase();
  const isFloppy = ['ima', 'vfd'].includes(ext) || (ext === 'img' && fileSize > 0 && fileSize <= 2949120);
  const driveKey = ext === 'iso' ? 'cdrom' : isFloppy ? 'fda' : 'hda';
  const useAsyncStream = Boolean(streamed && !isFloppy && fileSize > 0);
  const mediaSpec = useAsyncStream ? { url: absSrc, async: true, size: fileSize } : { url: absSrc };
  const failure = 'Could not load x86 PC (v86) runtime from ' + absLib;
  const cfg = JSON.stringify({
    wasm_path: absWasm,
    memory_size: 128 * 1024 * 1024,
    vga_memory_size: 8 * 1024 * 1024,
    bios: { url: absSeabios },
    vga_bios: { url: absVgabios },
    [driveKey]: mediaSpec,
    autostart: true
  });
  return HEAD + '<title>' + esc(String(title || 'x86 PC')) + '</title>' +
    '<style>html,body{margin:0;width:100%;height:100%;background:#080a0e;overflow:hidden;display:flex;align-items:center;justify-content:center}#v86-screen{width:100%;height:100%;display:flex;align-items:center;justify-content:center;outline:none}#v86-screen canvas{max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;display:block}#v86-screen>div{white-space:pre;font:14px ui-monospace,monospace;line-height:14px;color:#e6eaf2}#v86-status{position:fixed;top:10px;left:10px;padding:4px 9px;border-radius:6px;background:rgba(12,16,26,.78);color:#dce4f2;font:12px/1.3 sans-serif;pointer-events:none;z-index:10;transition:opacity .35s}</style>' +
    '<script src="' + absLib + '" crossorigin="anonymous" onerror=\'document.addEventListener("DOMContentLoaded",()=>{const s=document.getElementById("v86-status");if(s)s.textContent=' + JSON.stringify(failure) + '})\'><\/script>' +
    '</head><body><div id="v86-status">Booting x86 PC…</div><div id="v86-screen" tabindex="0"><div></div><canvas></canvas></div><script>\n' +
    'addEventListener("load",()=>{try{const Ctor=window.V86||window.V86Starter;if(typeof Ctor!=="function")throw new Error("V86 constructor unavailable");const sc=document.getElementById("v86-screen"),st=document.getElementById("v86-status");const opts=Object.assign(' + cfg + ',{screen_container:sc,screen:{container:sc,use_graphical_text:true}});const emu=new Ctor(opts);window.__v86=emu;window.__rtCleanup=function(){try{emu.stop&&emu.stop();emu.destroy&&emu.destroy()}catch(e){}};emu.add_listener("emulator-ready",function(){if(st){st.textContent="x86 PC Ready";setTimeout(()=>{st.style.opacity="0"},1500)}});sc.addEventListener("click",function(){sc.focus();const cv=sc.querySelector("canvas");if(cv&&cv.requestPointerLock)try{cv.requestPointerLock()}catch(e){}});sc.focus()}catch(err){const st=document.getElementById("v86-status");if(st)st.textContent="v86 boot failed: "+(err&&err.message||err)}});\n' +
    '<\/script></body></html>';
}

const wrapJS = js => HEAD + '<style>html,body{margin:0;height:100%;background:#080a0e;overflow:hidden}canvas{display:block;margin:0 auto;max-width:100%}</style></head><body><canvas id="canvas" width="800" height="600"></canvas><script>\n' + esc(js) + '\n<\/script></body></html>';

const swfPage = (source, streamed = false, runtimeUrl = 'runtime/ruffle/ruffle.js', objectUrl = false) => {
  const absRuntimeUrl = new URL(runtimeUrl, location.href).href;
  const absPublicPath = absRuntimeUrl.slice(0, absRuntimeUrl.lastIndexOf('/') + 1);
  const failure = 'Could not load Ruffle runtime from ' + absRuntimeUrl;
  const loadArg = (streamed || objectUrl)
    ? '{url:' + JSON.stringify(source) + '}'
    : '{data:Uint8Array.from(atob(' + JSON.stringify(source) + '),c=>c.charCodeAt(0))}';
  const ruffleCfg = JSON.stringify({
    publicPath: absPublicPath,
    autoplay: 'on',
    unmuteOverlay: 'visible',
    letterbox: 'on',
    contextMenu: 'off'
  });
  return HEAD + '<style>html,body{margin:0;height:100%;background:#080a0e;overflow:hidden}#c{width:100%;height:100%}</style><script>window.RufflePlayer=window.RufflePlayer||{};window.RufflePlayer.config=Object.assign(' + ruffleCfg + ',window.RufflePlayer.config||{});<\/script><script src="' + absRuntimeUrl + '" crossorigin="anonymous" onerror=\'document.addEventListener("DOMContentLoaded",()=>{document.body.textContent=' + JSON.stringify(failure) + '})\'><\/script></head><body><div id="c"></div><script>\naddEventListener("load",()=>{try{const p=RufflePlayer.newest().createPlayer();p.style.cssText="width:100%;height:100%";document.getElementById("c").appendChild(p);p.ruffle().load(' + loadArg + ')}catch(err){document.body.textContent="Failed to initialize Flash player: "+(err&&err.message||err)}});\n<\/script></body></html>';
};

const fallbackShaders = ['2xScaleHQ.glslp', '4xScaleHQ.glslp', 'sabr', 'crt-aperture.glslp', 'crt-easymode.glslp', 'crt-geom.glslp', 'crt-mattias.glslp', 'crt-beam', 'crt-caligari', 'crt-lottes', 'crt-zfast', 'crt-yeetron', 'bicubic', 'mix-frames'];
let availableShaders = fallbackShaders.slice(), emulatorShader = 'disabled';

const readStoredValue = (key, fallback) => {
  try { const value = localStorage.getItem(key); return value === null ? fallback : value; }
  catch (error) { window.__retrotitlesLog?.('warn', 'Could not read setting ' + key + ': ' + error.message, 'settings'); return fallback; }
};
const writeStoredValue = (key, value) => {
  try { localStorage.setItem(key, value); return true; }
  catch (error) { window.__retrotitlesLog?.('warn', 'Could not save setting ' + key + ': ' + error.message, 'settings'); return false; }
};
const FORBIDDEN_OBJ_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const isSafeObjKey = key => typeof key === 'string' && key.length > 0 && !FORBIDDEN_OBJ_KEYS.has(key);
function cleanPlainObject(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (isSafeObjKey(k)) out[k] = v;
  }
  return out;
}
function readStoredObject(key, fallback) {
  const value = readStoredValue(key, '');
  if (!value) return fallback;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? cleanPlainObject(parsed) : fallback;
  } catch (error) {
    window.__retrotitlesLog?.('warn', 'Could not parse saved setting ' + key + ': ' + error.message, 'settings');
    return fallback;
  }
}

const displaySettings = {
  renderer: 'auto',
  vsync: true,
  performanceOverlay: false,
  upscaleFilter: 'auto',
  playerVisualFilter: 'none',
  displayScale: 'fit',
  aspectRatio: 'auto',
  integerScaling: false,
  pauseOnHidden: false,
  muteOnHidden: false,
  ...readStoredObject('retrotitles-display-settings', {})
};
if (!['auto', 'webgl2'].includes(displaySettings.renderer)) displaySettings.renderer = 'auto';
if (!['auto', 'nearest'].includes(displaySettings.upscaleFilter)) displaySettings.upscaleFilter = 'auto';
const playerVisualFilters = {
  none: 'none',
  grayscale: 'grayscale(1)',
  sepia: 'sepia(1)',
  invert: 'invert(1)',
  contrast: 'contrast(1.35) saturate(1.2)'
};
if (!Object.prototype.hasOwnProperty.call(playerVisualFilters, displaySettings.playerVisualFilter)) displaySettings.playerVisualFilter = 'none';
if (!['fit', '100', '150', '200', 'integer'].includes(displaySettings.displayScale)) displaySettings.displayScale = 'fit';
if (!['auto', '4:3', '16:9', 'stretch'].includes(displaySettings.aspectRatio)) displaySettings.aspectRatio = 'auto';

window.__retrotitlesDisplaySettings = displaySettings;
window.__retrotitlesLegacyFilter = playerVisualFilters[displaySettings.playerVisualFilter] || 'none';

let shaderOverrides = readStoredObject('retrotitles-shader-overrides', {});
const savedShader = readStoredValue('retrotitles-emulator-shader', 'disabled');
if (savedShader) emulatorShader = savedShader;
function persistShader(value) { emulatorShader = value || 'disabled'; writeStoredValue('retrotitles-emulator-shader', emulatorShader); }
function persistDisplaySettings() {
  window.__retrotitlesDisplaySettings = displaySettings;
  writeStoredValue('retrotitles-display-settings', JSON.stringify(displaySettings));
}
function applyPlayerVisualFilter() {
  const player = $('fr'), filter = displaySettings.playerVisualFilter;
  window.__retrotitlesLegacyFilter = playerVisualFilters[filter] || 'none';
  if (window.__retrotitlesUpscaler) {
    window.__retrotitlesUpscaler.applyCssFilterFallback();
  } else if (player) {
    player.style.filter = window.__retrotitlesLegacyFilter;
  }
}
function setPlayerVisualFilter(value) {
  displaySettings.playerVisualFilter = Object.prototype.hasOwnProperty.call(playerVisualFilters, value) ? value : 'none';
  $('player-visual-filter').value = displaySettings.playerVisualFilter;
  $('game-player-visual-filter').value = displaySettings.playerVisualFilter;
  persistDisplaySettings();
  applyPlayerVisualFilter();
}

function populateShaderOptions() {
  const select = $('emulator-shader'), custom = $('custom-shader');
  select.replaceChildren(new Option('Default', 'disabled'));
  availableShaders.forEach(shader => select.add(new Option(shader, shader)));
  select.add(new Option('Custom shader key', 'custom'));
  if (availableShaders.includes(emulatorShader) || emulatorShader === 'disabled') {
    select.value = emulatorShader; custom.value = '';
  } else {
    select.value = 'custom'; custom.value = emulatorShader;
  }
  document.querySelectorAll('[data-system-shader]').forEach(option => {
    const selected = shaderOverrides[option.dataset.systemShader] || '';
    option.replaceChildren(new Option('Use default shader', ''), ...availableShaders.map(shader => new Option(shader, shader)));
    option.value = selected;
  });
  const gameSelect = $('game-shader'), previous = gameSelect.value || 'default';
  gameSelect.replaceChildren(new Option('Use saved default', 'default'), new Option('No shader', 'disabled'), ...availableShaders.map(shader => new Option(shader, shader)), new Option('Custom shader key', 'custom'));
  gameSelect.value = previous;
  if (gameSelect.value !== previous) gameSelect.value = 'default';
}

$('emulator-shader').onchange = () => {
  if ($('emulator-shader').value === 'custom') { $('custom-shader').focus(); return; }
  $('custom-shader').value = '';
  persistShader($('emulator-shader').value);
};
$('custom-shader').addEventListener('change', () => persistShader($('custom-shader').value.trim() || 'disabled'));
$('renderer-setting').value = displaySettings.renderer;
$('renderer-setting').onchange = () => { displaySettings.renderer = $('renderer-setting').value; persistDisplaySettings(); };
$('vsync-setting').checked = displaySettings.vsync !== false;
$('vsync-setting').onchange = () => { displaySettings.vsync = $('vsync-setting').checked; persistDisplaySettings(); };
$('performance-overlay').checked = Boolean(displaySettings.performanceOverlay);
$('performance-overlay').onchange = () => { displaySettings.performanceOverlay = $('performance-overlay').checked; persistDisplaySettings(); };
$('player-visual-filter').value = displaySettings.playerVisualFilter;
$('player-visual-filter').onchange = () => setPlayerVisualFilter($('player-visual-filter').value);
applyPlayerVisualFilter();
$('upscale-filter').value = displaySettings.upscaleFilter;
$('upscale-filter').onchange = () => { displaySettings.upscaleFilter = $('upscale-filter').value; persistDisplaySettings(); syncEmulatorDisplaySettings(); };
$('display-scale').value = displaySettings.displayScale;
$('display-scale').onchange = () => { displaySettings.displayScale = $('display-scale').value; persistDisplaySettings(); syncEmulatorDisplaySettings(); };
$('aspect-ratio').value = displaySettings.aspectRatio;
$('aspect-ratio').onchange = () => { displaySettings.aspectRatio = $('aspect-ratio').value; persistDisplaySettings(); syncEmulatorDisplaySettings(); };
$('integer-scaling').checked = displaySettings.integerScaling;
$('integer-scaling').onchange = () => {
  displaySettings.integerScaling = $('integer-scaling').checked;
  if (displaySettings.integerScaling) displaySettings.displayScale = 'integer';
  else if (displaySettings.displayScale === 'integer') displaySettings.displayScale = 'fit';
  $('display-scale').value = displaySettings.displayScale;
  persistDisplaySettings();
  syncEmulatorDisplaySettings();
};
$('pause-on-hidden').checked = Boolean(displaySettings.pauseOnHidden);
$('pause-on-hidden').onchange = () => { displaySettings.pauseOnHidden = $('pause-on-hidden').checked; persistDisplaySettings(); };
$('mute-on-hidden').checked = Boolean(displaySettings.muteOnHidden);
$('mute-on-hidden').onchange = () => { displaySettings.muteOnHidden = $('mute-on-hidden').checked; persistDisplaySettings(); };
populateShaderOptions();

function runtimeAssetUrl(path) {
  return new URL(path + (path.includes('?') ? '&' : '?') + 'v=' + EMULATORJS_VERSION, location.href).href;
}

function renderSystemShaderOverrides() {
  const container = $('system-shader-overrides');
  const systems = Array.from($('core-select').options).filter(option => option.value);
  container.replaceChildren(...systems.map(option => {
    const label = document.createElement('label'); label.className = 'lp-setting-row';
    const title = document.createElement('span'); title.textContent = option.textContent;
    const select = document.createElement('select');
    select.dataset.systemShader = option.value;
    select.setAttribute('aria-label', option.textContent + ' shader');
    select.replaceChildren(new Option('Use default shader', ''), ...availableShaders.map(shader => new Option(shader, shader)));
    select.value = shaderOverrides[option.value] || '';
    select.addEventListener('change', () => {
      if (select.value) shaderOverrides[option.value] = select.value;
      else delete shaderOverrides[option.value];
      writeStoredValue('retrotitles-shader-overrides', JSON.stringify(shaderOverrides));
    });
    label.append(title, select);
    return label;
  }));
}
renderSystemShaderOverrides();

function loadRuntimeShaders() {
  const root = runtimeIsLocal() ? 'runtime/emulatorjs/data/' : 'https://cdn.emulatorjs.net/stable/data/';
  const script = document.createElement('script');
  script.crossOrigin = 'anonymous';
  script.src = runtimeAssetUrl(root + 'src/shaders.js');
  script.onload = () => {
    const runtimeShaders = window.EJS_SHADERS && Object.keys(window.EJS_SHADERS);
    if (runtimeShaders?.length) availableShaders = runtimeShaders;
    populateShaderOptions();
    syncGameSettings();
    script.remove();
  };
  script.onerror = () => {
    script.remove();
  };
  document.head.appendChild(script);
}
loadRuntimeShaders();

function shaderForSystem(system) { return shaderOverrides[system] || emulatorShader; }
function applyTouchOnlyToEjsControls(controls, touchOnlyMode) {
  if (!touchOnlyMode || !controls) return controls;
  Object.values(controls).forEach(playerControls => {
    Object.values(playerControls).forEach(binding => {
      binding.value = '';
      binding.value2 = '';
    });
  });
  return controls;
}

function emulatorOptions(system) {
  const options = {
    shader: shaderForSystem(system),
    vsync: displaySettings.vsync ? 'enabled' : 'disabled',
    fps: displaySettings.performanceOverlay ? 'show' : 'hide'
  };
  if (displaySettings.renderer === 'webgl2') options.webgl2Enabled = 'enabled';
  options['virtual-gamepad'] = shouldShowTouchControls() ? 'enabled' : 'disabled';
  return options;
}

async function checkRuntimeAssets(system, cores) {
  let root = await resolveRuntimeRoot();
  const needsThreads = requiresSharedArrayBuffer(system);
  const isolated = Boolean(window.crossOriginIsolated) && typeof SharedArrayBuffer === 'function';
  const useThreadedCores = needsThreads && isolated;
  const tryProbeCores = async (baseRoot, threaded = useThreadedCores) => {
    const corePaths = cores.map(core => baseRoot + 'cores/' + core + (threaded ? '-thread' : '') + '-wasm.data');
    const found = [];
    for (const path of corePaths) {
      const url = runtimeAssetUrl(path);
      try {
        const res = await fetch(url, { method: 'HEAD', cache: 'no-store' });
        if (res.ok || res.status !== 404) {
          found.push(path.slice((baseRoot + 'cores/').length).replace(/(?:-thread)?-wasm\.data$/, ''));
        }
      } catch (err) {
        found.push(path.slice((baseRoot + 'cores/').length).replace(/(?:-thread)?-wasm\.data$/, ''));
      }
    }
    return found;
  };

  let available = await tryProbeCores(root, useThreadedCores);
  if (!available.length && root.startsWith('runtime/')) {
    window.__retrotitlesLog?.('warn', 'Local core unavailable for ' + system + '; trying CDN fallback.', 'runtime');
    root = 'https://cdn.emulatorjs.net/stable/data/';
    available = await tryProbeCores(root, useThreadedCores);
  }
  if (!available.length) {
    if (needsThreads && !isolated) {
      const threadedExists = (await tryProbeCores(await resolveRuntimeRoot(), true)).length > 0;
      if (threadedExists) {
        throw new Error(system.toUpperCase() + ' requires cross-origin isolation (SharedArrayBuffer). Open RetroTitles directly over HTTPS or localhost rather than an unisolated embed.');
      }
    }
    throw new Error('Could not load emulator core for ' + system + '. Check Setup & Runtimes.');
  }
  return { root, available };
}

const uploadedBios = new Map();

async function findRequiredBios(system) {
  const requirement = BIOS_REQUIREMENTS[system];
  if (uploadedBios.has(system)) return uploadedBios.get(system);
  if (!requirement) return '';

  // 1. Check persistent IndexedDB BIOS vault
  const savedRecord = await window.__retrotitlesSetup?.getBios?.(system);
  if (savedRecord?.blob) {
    const url = URL.createObjectURL(savedRecord.blob);
    uploadedBios.set(system, url);
    return url;
  }

  // 2. Check static runtime/bios folder
  const path = 'runtime/bios/' + requirement.system + '/' + requirement.filename;
  const url = new URL(path, location.href).href;
  try {
    const response = await fetch(url, { method: 'HEAD', cache: 'no-store' });
    if (response.ok) return path;
  } catch (e) {}

  // 3. Prompt user inline via setup modal instead of failing
  const sysOption = Array.from($('core-select').options).find(o => o.value === system);
  const uploaded = await window.__retrotitlesSetup?.promptBiosFile?.({
    system,
    systemName: sysOption?.textContent || system,
    expectedFilename: requirement.filename
  });
  if (uploaded) {
    const blobUrl = URL.createObjectURL(uploaded);
    uploadedBios.set(system, blobUrl);
    refreshSetupPanel().catch(() => {});
    return blobUrl;
  }

  throw new Error('This system requires a BIOS file (' + requirement.filename + '). Upload it in Setup & Runtimes or Settings.');
}

const biosSystemSelect = $('bios-system');
if (biosSystemSelect) {
  biosSystemSelect.replaceChildren(...Array.from($('core-select').options).filter(option => option.value).map(option => new Option(option.textContent, option.value)));
  biosSystemSelect.value = 'psx';
}

async function handleBiosSelection(system, file, statusEl) {
  if (!file) return;
  if (!file.size) { if (statusEl) statusEl.textContent = 'The selected BIOS file is empty.'; return; }
  await window.__retrotitlesSetup?.saveBios?.(system, file);
  const url = URL.createObjectURL(file), previous = uploadedBios.get(system);
  uploadedBios.set(system, url);
  if (previous) URL.revokeObjectURL(previous);
  const requirement = BIOS_REQUIREMENTS[system];
  const detail = requirement ? ' Expected filename: ' + requirement.filename + '.' : '';
  if (statusEl) statusEl.textContent = 'Stored ' + file.name + ' persistently in browser BIOS vault.' + detail;
  refreshSetupPanel().catch(() => {});
}

$('bios-file')?.addEventListener('change', event => {
  const input = event.currentTarget, file = input.files?.[0];
  input.value = '';
  handleBiosSelection($('bios-system').value, file, $('bios-status')).catch(err => {
    $('bios-status').textContent = 'Could not save BIOS: ' + err.message;
  });
});

$('setup-bios-file')?.addEventListener('change', event => {
  const input = event.currentTarget, file = input.files?.[0];
  input.value = '';
  handleBiosSelection($('setup-bios-system').value, file, $('setup-bios-status')).catch(err => {
    $('setup-bios-status').textContent = 'Could not save BIOS: ' + err.message;
  });
});

function romPage(source, system, n, streamed = false, coreId = system, biosPath = '', root = 'runtime/emulatorjs/data/') {
  const failure = 'Could not load EmulatorJS runtime from ' + root + 'loader.js';
  const shared = requiresSharedArrayBuffer(system);
  const bustFn = function (version) {
    const bust = url => {
      try {
        const parsed = new URL(url, location.href);
        if (parsed.pathname.includes('/data/cores/') || /\/data\/(?:loader|emulator\.min)\./.test(parsed.pathname)) parsed.searchParams.set('v', version);
        return parsed.href;
      } catch (error) { return url; }
    };
    const originalFetch = window.fetch;
    if (originalFetch) window.fetch = function (input, options) { const url = typeof input === 'string' ? bust(input) : input instanceof URL ? bust(input.href) : input; return originalFetch.call(this, url, options); };
    const originalOpen = XMLHttpRequest.prototype.open;
    XMLHttpRequest.prototype.open = function (method, url) { const args = Array.from(arguments); args[1] = bust(url); return originalOpen.apply(this, args); };
  };
  const monitorFn = function (runId, captureDefault) {
    window.__rtCaptureEnabled = Boolean(captureDefault);
    const workers = [], originalWorker = window.Worker;
    if (originalWorker) window.Worker = function () { const worker = new originalWorker(...arguments); workers.push(worker); return worker; };
    window.Worker && (window.Worker.prototype = originalWorker.prototype);
    window.__rtCleanup = () => {
      workers.forEach(worker => worker.terminate());
      if (window.EJS_emulator) { window.EJS_emulator.game = null; window.EJS_emulator.config = null; window.EJS_emulator = null; }
    };
    let failed = false, frames = 0;
    const report = reason => { if (failed) return; failed = true; parent.postMessage({ type: 'rt-emulator-failed', reason: String(reason || 'Emulator could not start.'), core: window.EJS_core, runId }, '*'); };
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    if (typeof origGetContext === 'function' && !origGetContext.__rtWrapped) {
      const wrappedGetContext = function (type, attrs) {
        if ((type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') && window.__rtCaptureEnabled !== false) {
          attrs = Object.assign({}, attrs, { preserveDrawingBuffer: true });
        }
        return origGetContext.call(this, type, attrs);
      };
      wrappedGetContext.__rtWrapped = true;
      HTMLCanvasElement.prototype.getContext = wrappedGetContext;
    }
    const frame = ctx => {
      frames++;
      if (ctx && ctx.canvas) ctx.canvas.__rtFrameSeq = (ctx.canvas.__rtFrameSeq || 0) + 1;
      if (frames === 1) parent.postMessage({ type: 'rt-emulator-frame', runId }, '*');
    };
    const watch = (prototype, names) => {
      if (!prototype) return;
      names.forEach(name => {
        const original = prototype[name];
        if (typeof original === 'function' && !original.__rtWrapped) {
          const wrapped = function () { frame(this); return original.apply(this, arguments); };
          wrapped.__rtWrapped = true;
          prototype[name] = wrapped;
        }
      });
    };
    [window.WebGLRenderingContext?.prototype, window.WebGL2RenderingContext?.prototype].forEach(prototype => watch(prototype, ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements', 'clear', 'blitFramebuffer', 'clearBufferfv', 'clearBufferiv', 'clearBufferuiv', 'clearBufferfi']));
    watch(window.CanvasRenderingContext2D?.prototype, ['putImageData', 'drawImage', 'fillRect', 'clearRect', 'strokeRect', 'fill', 'stroke']);
    let currentDisplaySettings = null;
    const observedCanvasParents = new WeakSet();
    let canvasSizeObserver = null;
    let displayApplyRaf = 0;
    const applyDisplaySettingsToCanvases = () => {
      displayApplyRaf = 0;
      const settings = currentDisplaySettings || {};
      const canvases = document.getElementsByTagName('canvas');
      for (let i = 0; i < canvases.length; i++) {
        const canvas = canvases[i];
        const parentEl = canvas.parentElement;
        const bounds = parentEl?.getBoundingClientRect();
        const availableWidth = bounds?.width || window.innerWidth;
        const availableHeight = bounds?.height || window.innerHeight;
        const sourceWidth = canvas.width || availableWidth;
        const sourceHeight = canvas.height || availableHeight;
        const pixelPerfect = settings.integerScaling || settings.displayScale === 'integer';
        let width, height;
        if (pixelPerfect) {
          const integerScale = Math.max(1, Math.floor(Math.min(availableWidth / sourceWidth, availableHeight / sourceHeight)));
          width = sourceWidth * integerScale;
          height = sourceHeight * integerScale;
        } else if (settings.aspectRatio === 'stretch') {
          const scale = settings.displayScale === '150' ? 1.5 : settings.displayScale === '200' ? 2 : 1;
          width = availableWidth * scale;
          height = availableHeight * scale;
        } else {
          const ratio = settings.aspectRatio === '4:3' ? 4 / 3 : settings.aspectRatio === '16:9' ? 16 / 9 : sourceWidth / sourceHeight;
          const fitWidth = Math.min(availableWidth, availableHeight * ratio);
          const fitHeight = fitWidth / ratio;
          const scale = settings.displayScale === '150' ? 1.5 : settings.displayScale === '200' ? 2 : 1;
          width = fitWidth * scale;
          height = fitHeight * scale;
        }
        const ir = settings.upscaleFilter === 'nearest' ? 'pixelated' : 'auto';
        const wStr = Math.round(width) + 'px';
        const hStr = Math.round(height) + 'px';
        if (canvas.style.imageRendering !== ir) canvas.style.imageRendering = ir;
        if (canvas.style.width !== wStr) canvas.style.width = wStr;
        if (canvas.style.height !== hStr) canvas.style.height = hStr;
        if (canvas.style.display !== 'block') canvas.style.display = 'block';
        if (canvas.style.margin !== 'auto') canvas.style.margin = 'auto';
        if (parentEl && canvasSizeObserver && !observedCanvasParents.has(parentEl)) {
          observedCanvasParents.add(parentEl);
          canvasSizeObserver.observe(parentEl);
        }
      }
    };
    const scheduleDisplaySettings = () => {
      if (displayApplyRaf) return;
      displayApplyRaf = requestAnimationFrame(applyDisplaySettingsToCanvases);
    };
    if (typeof ResizeObserver === 'function') canvasSizeObserver = new ResizeObserver(scheduleDisplaySettings);
    const applyDisplaySettings = event => {
      if (event.source !== parent || event.data?.type !== 'rt-display-settings') return;
      currentDisplaySettings = event.data.settings || {};
      scheduleDisplaySettings();
    };
    window.addEventListener('message', applyDisplaySettings);
    window.addEventListener('resize', scheduleDisplaySettings);
    new MutationObserver(mutations => {
      for (let i = 0; i < mutations.length; i++) {
        if (mutations[i].addedNodes.length) { scheduleDisplaySettings(); break; }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
    window.addEventListener('error', event => report(event.message || 'The emulator reported a loading error.'));
    window.addEventListener('unhandledrejection', event => report(event.reason?.message || event.reason || 'The emulator failed while loading.'));
    const started = Date.now();
    const frameTimeoutMs = (navigator.maxTouchPoints > 0 || /iPad|iPhone|iPod/i.test(navigator.userAgent || '')) ? 35000 : 25000;
    const timer = setInterval(() => {
      const error = document.querySelector('.ejs_error_text');
      if (error) { clearInterval(timer); report(error.textContent || 'The emulator reported a loading error.'); return; }
      if (Date.now() - started > frameTimeoutMs && frames === 0) { clearInterval(timer); report('No emulator frame was rendered within ' + Math.round(frameTimeoutMs / 1000) + ' seconds.'); }
    }, 500);
    addEventListener('pagehide', () => { clearInterval(timer); window.__rtCleanup(); });
  };

  const CM = window.__retrotitlesControls;
  const prefs = CM ? CM.readPrefs() : { movementMode: 'both', mirrorStickAndDpad: true, deadzone: 0.18, touchOnlyMode: false, hapticFeedback: true };
  const initialEjsOpts = emulatorOptions(system);
  const initialTouchOverlay = initialEjsOpts['virtual-gamepad'] === 'enabled';
  const captureDefault = true;
  const ejsControls = CM ? applyTouchOnlyToEjsControls(CM.buildEjsDefaultControls(controlMappings, activeControlScope, system), prefs.touchOnlyMode) : null;
  const ejsVirtualGamepad = CM ? CM.buildEjsVirtualGamepadSettings(system, prefs.movementMode) : null;
  const ejsBridgeTable = CM && !prefs.touchOnlyMode ? CM.buildEjsBridgeTable(controlMappings, activeControlScope, system, prefs) : {};
  const ejsExtraFn = function (initialBridge, initialTouchOnlyMode, initialTouchOverlayActive, initialMoveMode, initialDeadzone, initialHaptic) {
    let bridge = initialBridge || {};
    let touchOnlyMode = Boolean(initialTouchOnlyMode);
    let touchOverlayActive = Boolean(initialTouchOverlayActive);
    let currentMoveMode = initialMoveMode || 'both';
    let analogDeadzone = Math.max(0.05, Math.min(0.45, Number(initialDeadzone) || 0.18));
    let hapticEnabled = initialHaptic !== false;
    let lastHapticAt = 0;
    let lastTouchActivityAt = 0;
    const pulseHaptic = (ms = 10) => {
      if (!hapticEnabled || !isEjsOverlayVisible()) return;
      const now = Date.now();
      if (now - lastHapticAt < 12) return;
      lastHapticAt = now;
      try { if (typeof navigator?.vibrate === 'function') navigator.vibrate(ms); } catch (err) {}
    };
    const originalGetGamepads = navigator.getGamepads?.bind(navigator);
    const applyGamepadMode = () => {
      if (!originalGetGamepads) return;
      try {
        Object.defineProperty(navigator, 'getGamepads', {
          configurable: true,
          value: touchOnlyMode ? () => [] : originalGetGamepads
        });
      } catch (error) {}
    };
    const isEjsOverlayVisible = () => Boolean(touchOverlayActive);
    const syncTouchShieldAttr = () => {
      if (isEjsOverlayVisible()) document.documentElement.dataset.rtTouchOverlay = 'on';
      else delete document.documentElement.dataset.rtTouchOverlay;
    };
    const applyEjsVirtualGamepadVisibility = () => {
      syncTouchShieldAttr();
      const emu = window.EJS_emulator;
      if (!emu) return;
      const targetOpt = touchOverlayActive ? 'enabled' : 'disabled';
      try {
        if (emu.virtualGamepad) {
          emu.virtualGamepad.style.display = touchOverlayActive ? '' : 'none';
          emu.virtualGamepad.style.opacity = '';
          emu.virtualGamepad.style.pointerEvents = touchOverlayActive ? '' : 'none';
          emu.virtualGamepad.setAttribute('aria-hidden', String(!touchOverlayActive));
        }
        if (typeof emu.toggleVirtualGamepad === 'function') {
          emu.toggleVirtualGamepad(touchOverlayActive);
        }
        if (emu.settings) emu.settings['virtual-gamepad'] = targetOpt;
        if (emu.allSettings) emu.allSettings['virtual-gamepad'] = targetOpt;
        if (typeof emu.changeSettingOption === 'function') {
          emu.changeSettingOption('virtual-gamepad', targetOpt, false);
        }
      } catch (err) {}
    };
    const isAllowedEjsTouchTarget = target => {
      if (!target || typeof target.closest !== 'function') return false;
      return Boolean(target.closest('.ejs_virtualGamepad_button, .b_dpad, .ejs_dpad_main, .b_stick, .nipple, .ejs_virtualGamepad_open, .ejs_settings_parent, .ejs_popup_container, .ejs_popup_container *, .ejs_menu_bar, .ejs_menu_bar *, .ejs_context_menu, .ejs_context_menu *'));
    };
    const activeControlTouchIds = new Set();
    const activeControlPointerIds = new Set();
    let lastBlockedTouchAt = 0;
    const blockNonControlTouch = event => {
      if (!isEjsOverlayVisible()) {
        activeControlTouchIds.clear();
        activeControlPointerIds.clear();
        return;
      }
      if (event.type.startsWith('pointer')) {
        if (event.pointerType !== 'touch' && event.pointerType !== 'pen') return;
        if (event.type === 'pointerdown') {
          if (isAllowedEjsTouchTarget(event.target)) {
            activeControlPointerIds.add(event.pointerId);
            lastTouchActivityAt = Date.now();
            if (event.target?.closest?.('.ejs_virtualGamepad_button, .b_dpad, .ejs_dpad_main')) pulseHaptic(10);
            return;
          }
        } else if (activeControlPointerIds.has(event.pointerId)) {
          lastTouchActivityAt = Date.now();
          if (event.type === 'pointerup' || event.type === 'pointercancel') activeControlPointerIds.delete(event.pointerId);
          return;
        }
        lastBlockedTouchAt = Date.now();
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (event.type.startsWith('touch')) {
        const changed = event.changedTouches || [];
        if (event.type === 'touchstart') {
          if (isAllowedEjsTouchTarget(event.target)) {
            for (let i = 0; i < changed.length; i++) activeControlTouchIds.add(changed[i].identifier);
            lastTouchActivityAt = Date.now();
            if (event.target?.closest?.('.ejs_virtualGamepad_button, .b_dpad, .ejs_dpad_main')) pulseHaptic(10);
            return;
          }
          lastBlockedTouchAt = Date.now();
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }
        let hasActiveControlTouch = false;
        for (let i = 0; i < changed.length; i++) {
          const id = changed[i].identifier;
          if (activeControlTouchIds.has(id)) {
            hasActiveControlTouch = true;
            lastTouchActivityAt = Date.now();
            if (event.type === 'touchend' || event.type === 'touchcancel') activeControlTouchIds.delete(id);
          }
        }
        if (hasActiveControlTouch) return;
        lastBlockedTouchAt = Date.now();
        event.preventDefault();
        event.stopImmediatePropagation();
        return;
      }
      if (event.type === 'wheel' && !event.ctrlKey) return;
      if (isAllowedEjsTouchTarget(event.target)) return;
      lastBlockedTouchAt = Date.now();
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const blockTouchCompatMouse = event => {
      if (!isEjsOverlayVisible()) return;
      if (isAllowedEjsTouchTarget(event.target)) return;
      if (event.sourceCapabilities?.firesTouchEvents || (Date.now() - lastBlockedTouchAt < 500)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    ['touchstart', 'touchmove', 'touchend', 'touchcancel', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'gesturestart', 'gesturechange', 'gestureend', 'wheel'].forEach(evt => {
      window.addEventListener(evt, blockNonControlTouch, { capture: true, passive: false });
    });
    ['mousedown', 'mousemove', 'mouseup', 'click', 'contextmenu'].forEach(evt => {
      window.addEventListener(evt, blockTouchCompatMouse, { capture: true, passive: false });
    });
    window.addEventListener('blur', () => { activeControlTouchIds.clear(); activeControlPointerIds.clear(); });
    syncTouchShieldAttr();

    let rawAnalogX = 0, rawAnalogY = 0;
    const prevDpadSim = {};
    const patchEmulatorRuntime = () => {
      const emu = window.EJS_emulator;
      if (!emu) return false;
      if (emu.virtualGamepad && !emu.virtualGamepad.__rtObserved) {
        emu.virtualGamepad.__rtObserved = true;
        let enforcingVg = false;
        new MutationObserver(() => {
          if (enforcingVg || !emu.virtualGamepad) return;
          enforcingVg = true;
          try {
            if (!touchOverlayActive) {
              if (emu.virtualGamepad.style.display !== 'none') emu.virtualGamepad.style.display = 'none';
              if (emu.virtualGamepad.style.pointerEvents !== 'none') emu.virtualGamepad.style.pointerEvents = 'none';
            } else {
              if (emu.virtualGamepad.style.display === 'none') emu.virtualGamepad.style.display = '';
              if (emu.virtualGamepad.style.opacity === '0') emu.virtualGamepad.style.opacity = '';
              if (emu.virtualGamepad.style.pointerEvents === 'none') emu.virtualGamepad.style.pointerEvents = '';
            }
            emu.virtualGamepad.setAttribute('aria-hidden', String(!touchOverlayActive));
          } finally {
            enforcingVg = false;
          }
          syncTouchShieldAttr();
        }).observe(emu.virtualGamepad, { attributes: true, attributeFilter: ['style'] });
        applyEjsVirtualGamepadVisibility();
      }
      if (typeof emu.on === 'function' && !emu.__rtStartTouchHooked) {
        emu.__rtStartTouchHooked = true;
        emu.on('start', applyEjsVirtualGamepadVisibility);
      }
      if (emu.started) {
        applyEjsVirtualGamepadVisibility();
      }
      if (emu.gameManager && typeof emu.gameManager.simulateInput === 'function' && !emu.gameManager.simulateInput.__rtDzWrapped) {
        const origSim = emu.gameManager.simulateInput.bind(emu.gameManager);
        const wrappedSim = function (player, index, value) {
          if (player === 0 && index >= 4 && index <= 7) {
            const active = Boolean(value);
            if (active && !prevDpadSim[index] && (Date.now() - lastTouchActivityAt < 250)) {
              pulseHaptic(10);
            }
            prevDpadSim[index] = active;
          }
          if (player === 0 && (index >= 16 && index <= 19) && value > 0 && value < 0x7fff) {
            if (index === 16) rawAnalogX = value / 0x7fff;
            else if (index === 17) rawAnalogX = -(value / 0x7fff);
            else if (index === 18) rawAnalogY = value / 0x7fff;
            else if (index === 19) rawAnalogY = -(value / 0x7fff);
            const mag = Math.hypot(rawAnalogX, rawAnalogY);
            if (mag < analogDeadzone) {
              return origSim(player, index, 0);
            }
            const scaled = Math.min(1, (mag - analogDeadzone) / (1 - analogDeadzone));
            const axisVal = (index === 16 || index === 17) ? Math.abs(rawAnalogX / mag) * scaled : Math.abs(rawAnalogY / mag) * scaled;
            return origSim(player, index, Math.round(axisVal * 0x7fff));
          }
          if (player === 0 && (index >= 16 && index <= 19) && value === 0) {
            if (index === 16 && rawAnalogX > 0) rawAnalogX = 0;
            if (index === 17 && rawAnalogX < 0) rawAnalogX = 0;
            if (index === 18 && rawAnalogY > 0) rawAnalogY = 0;
            if (index === 19 && rawAnalogY < 0) rawAnalogY = 0;
          }
          return origSim(player, index, value);
        };
        wrappedSim.__rtDzWrapped = true;
        emu.gameManager.simulateInput = wrappedSim;
      }
      return Boolean(emu.virtualGamepad && emu.gameManager);
    };
    const runtimePatchTimer = setInterval(() => {
      if (patchEmulatorRuntime()) clearInterval(runtimePatchTimer);
    }, 200);

    const blockPhysicalKeyInput = event => {
      if (!touchOnlyMode || event.__rtSynthetic) return;
      const target = event.target;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    window.addEventListener('keydown', blockPhysicalKeyInput, true);
    window.addEventListener('keyup', blockPhysicalKeyInput, true);
    applyGamepadMode();
    const activeKeys = new Set();
    const stickIds = new Set([16, 17, 18, 19, 20, 21, 22, 23]);
    const fireBridge = (e, down) => {
      const emu = window.EJS_emulator;
      if (!emu || !emu.started || !emu.gameManager) return;
      if (emu.settingsMenu?.style.display !== 'none' || emu.isPopupOpen?.()) return;
      const ids = bridge[e.keyCode];
      if (!ids || !ids.length) return;
      for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        emu.gameManager.simulateInput(0, id, down ? (stickIds.has(id) ? 0x7fff : 1) : 0);
      }
    };
    window.addEventListener('keydown', e => {
      if (e.repeat) return;
      if (activeKeys.has(e.keyCode)) return;
      activeKeys.add(e.keyCode);
      fireBridge(e, true);
    });
    window.addEventListener('keyup', e => {
      activeKeys.delete(e.keyCode);
      fireBridge(e, false);
    });
    window.addEventListener('blur', () => {
      const emu = window.EJS_emulator;
      if (!emu?.gameManager) return;
      activeKeys.forEach(kc => {
        (bridge[kc] || []).forEach(id => emu.gameManager.simulateInput(0, id, 0));
      });
      activeKeys.clear();
    });
    window.addEventListener('message', ev => {
      if (ev.source !== parent) return;
      if (ev.data?.type === 'rt-safe-area') {
        const rootStyle = document.documentElement.style;
        rootStyle.setProperty('--rt-safe-top', Math.max(0, Number(ev.data.top) || 0) + 'px');
        rootStyle.setProperty('--rt-safe-right', Math.max(0, Number(ev.data.right) || 0) + 'px');
        rootStyle.setProperty('--rt-safe-bottom', Math.max(0, Number(ev.data.bottom) || 0) + 'px');
        rootStyle.setProperty('--rt-safe-left', Math.max(0, Number(ev.data.left) || 0) + 'px');
        return;
      }
      if (ev.data?.type === 'rt-touch-overlay') {
        touchOverlayActive = Boolean(ev.data.enabled);
        activeControlTouchIds.clear();
        activeControlPointerIds.clear();
        applyEjsVirtualGamepadVisibility();
        return;
      }
      if (ev.data?.type !== 'rt-controls-update') return;
      const nextTouchOnlyMode = ev.data.prefs?.touchOnlyMode;
      if (nextTouchOnlyMode === true && !touchOnlyMode) {
        const emu = window.EJS_emulator;
        activeKeys.forEach(keyCode => (bridge[keyCode] || []).forEach(id => emu?.gameManager?.simulateInput(0, id, 0)));
        activeKeys.clear();
      }
      if (ev.data.ejsBridge) bridge = ev.data.ejsBridge;
      if (typeof nextTouchOnlyMode === 'boolean') {
        touchOnlyMode = nextTouchOnlyMode;
        applyGamepadMode();
      }
      if (typeof ev.data.prefs?.deadzone === 'number') {
        analogDeadzone = Math.max(0.05, Math.min(0.45, ev.data.prefs.deadzone));
      }
      if (typeof ev.data.prefs?.hapticFeedback === 'boolean') {
        hapticEnabled = ev.data.prefs.hapticFeedback;
      }
      const nextMoveMode = ev.data.prefs?.movementMode;
      const emu = window.EJS_emulator;
      if (nextMoveMode) {
        document.documentElement.dataset.rtMoveMode = nextMoveMode;
        if (emu && ev.data.ejsVirtualGamepad && nextMoveMode !== currentMoveMode && typeof emu.setVirtualGamepad === 'function') {
          currentMoveMode = nextMoveMode;
          try {
            emu.config.VirtualGamepadSettings = ev.data.ejsVirtualGamepad;
            emu.virtualGamepad?.remove();
            emu.elements?.menuToggle?.remove();
            emu.setVirtualGamepad();
            if (emu.started && emu.elements?.menuToggle) emu.elements.menuToggle.style.display = '';
            emu.handleResize?.();
            patchEmulatorRuntime();
            applyEjsVirtualGamepadVisibility();
          } catch (err) {}
        } else {
          currentMoveMode = nextMoveMode;
        }
      }
      if (emu && ev.data.ejsControls) {
        try {
          emu.defaultControllers = JSON.parse(JSON.stringify(ev.data.ejsControls));
          emu.controls = JSON.parse(JSON.stringify(ev.data.ejsControls));
          emu.setupKeys?.();
        } catch (err) {}
      }
      syncTouchShieldAttr();
    });
  };

  const ejsTouchCss =
    'html,body{margin:0;height:100%;background:transparent}#game{width:100%;height:100%}' +
    'html:not([data-rt-touch-overlay="on"]) .ejs_virtualGamepad_parent{display:none!important;pointer-events:none!important}' +
    'html[data-rt-touch-overlay="on"],html[data-rt-touch-overlay="on"] body,html[data-rt-touch-overlay="on"] #game,html[data-rt-touch-overlay="on"] canvas{touch-action:none!important;overscroll-behavior:none!important;-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important}' +
    'html[data-rt-touch-overlay="on"] .ejs_settings_parent,html[data-rt-touch-overlay="on"] .ejs_menu_bar,html[data-rt-touch-overlay="on"] .ejs_popup_container{touch-action:auto!important}' +
    '.ejs_virtualGamepad_parent{bottom:calc(50px + var(--rt-safe-bottom, env(safe-area-inset-bottom, 0px)))!important}' +
    '.ejs_virtualGamepad_button{background:rgba(21,26,40,.62)!important;border:1px solid rgba(255,255,255,.28)!important;color:#f8fafd!important;backdrop-filter:blur(14px) saturate(180%);-webkit-backdrop-filter:blur(14px) saturate(180%);box-shadow:0 6px 18px rgba(10,16,32,.34),inset 0 1px 0 rgba(255,255,255,.28);touch-action:none}' +
    '.ejs_virtualGamepad_button_down{background:rgba(33,94,232,.92)!important;color:#f8fafd!important;border-color:#7db0fb!important}' +
    '.ejs_dpad_bar{background:rgba(147,157,178,.74)!important}' +
    '.ejs_virtualGamepad_left{width:128px!important;height:128px!important;left:max(10px, var(--rt-safe-left, env(safe-area-inset-left, 0px)))!important;bottom:44px!important}' +
    'html[data-rt-move-mode="both"] .ejs_virtualGamepad_left{width:128px!important;height:212px!important}' +
    '.ejs_virtualGamepad_left .b_stick{position:absolute!important;left:0!important;bottom:0!important;width:100%!important;height:122px!important}' +
    'html[data-rt-move-mode="both"] .ejs_virtualGamepad_left .b_stick{height:112px!important}' +
    '.ejs_virtualGamepad_left .b_stick::after{content:"";position:absolute;top:-4px;left:-12px;right:-12px;bottom:-14px;border-radius:50%}' +
    '.ejs_virtualGamepad_left .b_dpad{position:absolute!important;left:50%!important;top:0!important;transform:translateX(-50%);width:92px!important;height:92px!important;z-index:2}' +
    '.ejs_virtualGamepad_right{right:max(10px, var(--rt-safe-right, env(safe-area-inset-right, 0px)))!important}' +
    '@media (max-width:560px),(max-height:460px){' +
    '.ejs_virtualGamepad_parent{bottom:calc(36px + var(--rt-safe-bottom, env(safe-area-inset-bottom, 0px)))!important}' +
    '.ejs_virtualGamepad_left{width:104px!important;height:104px!important;left:max(8px, var(--rt-safe-left, env(safe-area-inset-left, 0px)))!important;bottom:34px!important}' +
    'html[data-rt-move-mode="both"] .ejs_virtualGamepad_left{width:104px!important;height:186px!important}' +
    '.ejs_virtualGamepad_left .b_stick{height:102px!important}' +
    'html[data-rt-move-mode="both"] .ejs_virtualGamepad_left .b_stick{height:100px!important}' +
    '.ejs_virtualGamepad_left .b_dpad{width:72px!important;height:72px!important}' +
    '.ejs_virtualGamepad_right{width:110px!important;height:110px!important;right:max(8px, var(--rt-safe-right, env(safe-area-inset-right, 0px)))!important;bottom:34px!important}' +
    '.ejs_virtualGamepad_right .ejs_virtualGamepad_button{width:38px!important;height:38px!important;line-height:36px!important;font-size:15px!important}' +
    '.ejs_virtualGamepad_right .b_x{left:36px!important;top:0!important}' +
    '.ejs_virtualGamepad_right .b_y{left:0!important;top:36px!important}' +
    '.ejs_virtualGamepad_right .b_a{left:72px!important;top:36px!important;right:auto!important}' +
    '.ejs_virtualGamepad_right .b_b{left:36px!important;top:72px!important;right:auto!important}' +
    '.ejs_virtualGamepad_right .b_c{left:72px!important;top:72px!important;right:auto!important}' +
    '.ejs_virtualGamepad_right .b_z{left:72px!important;top:0!important;right:auto!important}' +
    '.ejs_virtualGamepad_bottom{bottom:10px!important;width:116px!important;margin-left:-58px!important;height:26px!important}' +
    '.ejs_virtualGamepad_bottom .ejs_virtualGamepad_button{width:50px!important;height:26px!important;line-height:24px!important;font-size:11px!important;top:0!important}' +
    '.ejs_virtualGamepad_bottom .b_select,.ejs_virtualGamepad_bottom .b_mode{left:4px!important}' +
    '.ejs_virtualGamepad_bottom .b_start,.ejs_virtualGamepad_bottom .b_reset{left:62px!important}' +
    '.ejs_virtualGamepad_bottom .b_speed_fast,.ejs_virtualGamepad_bottom .b_speed_slow{display:none!important}' +
    '.ejs_virtualGamepad_top{top:calc(6px + var(--rt-safe-top, env(safe-area-inset-top, 0px)))!important;bottom:auto!important}' +
    '.ejs_virtualGamepad_top .b_l,.ejs_virtualGamepad_top .b_r{top:2px!important;width:44px!important;height:26px!important;line-height:24px!important;font-size:11px!important}' +
    '.ejs_virtualGamepad_left .b_l,.ejs_virtualGamepad_left .b_l2{top:-38px!important;width:44px!important;height:26px!important;line-height:24px!important;font-size:11px!important}' +
    '.ejs_virtualGamepad_right .b_r,.ejs_virtualGamepad_right .b_r2{top:-38px!important;width:44px!important;height:26px!important;line-height:24px!important;font-size:11px!important}' +
    '}';

  const absRoot = /^(?:https?:)?\/\//i.test(root) ? root : new URL(root, location.href).href;
  const oggDecoderUrl = new URL('runtime/audio/ogg-vorbis-decoder.min.js', location.href).href;
  return HEAD + '<style>' + ejsTouchCss + '</style></head><body><div id="game"></div><script>\ndocument.documentElement.dataset.rtMoveMode=' + JSON.stringify(prefs.movementMode || 'both') + ';(' + bustFn.toString() + ')(' + JSON.stringify(EMULATORJS_VERSION) + ');(' + AUDIO_PATCH_FN.toString() + ')(' + JSON.stringify(oggDecoderUrl) + ');EJS_player="#game";EJS_core=' + JSON.stringify(coreId) + ';EJS_threads=' + JSON.stringify(shared) + '&&window.crossOriginIsolated;EJS_gameName=' + JSON.stringify(n) + ';EJS_pathtodata=' + JSON.stringify(absRoot) + ';EJS_startOnLoaded=true;EJS_defaultOptions=' + JSON.stringify(initialEjsOpts) + ';' + (ejsControls ? 'EJS_defaultControls=' + JSON.stringify(ejsControls) + ';' : '') + (ejsVirtualGamepad ? 'EJS_VirtualGamepadSettings=' + JSON.stringify(ejsVirtualGamepad) + ';' : '') + 'EJS_gameUrl=' + JSON.stringify(streamed ? source : 'data:application/octet-stream;base64,' + source) + ';EJS_biosUrl=' + JSON.stringify(biosPath ? new URL(biosPath, location.href).href : '') + ';EJS_ready=function(){parent.postMessage({type:"rt-emulator-ready",runId:' + loadSequence + '},"*")};(' + monitorFn.toString() + ')(' + loadSequence + ',' + JSON.stringify(captureDefault) + ');(' + ejsExtraFn.toString() + ')(' + JSON.stringify(ejsBridgeTable) + ',' + JSON.stringify(prefs.touchOnlyMode) + ',' + JSON.stringify(initialTouchOverlay) + ',' + JSON.stringify(prefs.movementMode || 'both') + ',' + JSON.stringify(prefs.deadzone || 0.18) + ',' + JSON.stringify(prefs.hapticFeedback !== false) + ');\n<\/script><script src="' + runtimeAssetUrl(root + 'loader.js') + '" crossorigin="anonymous" onerror=\'document.getElementById("game").textContent=' + JSON.stringify(failure) + ';parent.postMessage({type:"rt-emulator-failed",reason:' + JSON.stringify(failure) + ',runId:' + loadSequence + '},"*")\'><\/script></body></html>';
}

async function prepareRom(source, system, title, streamed, loadId) {
  const [biosPath, runtimeCheck] = await Promise.all([
    findRequiredBios(system),
    checkRuntimeAssets(system, systemCores(system))
  ]);
  if (loadId !== loadSequence) return '';
  const selectedCore = runtimeCheck.available[0];
  if (selectedCore !== systemCores(system)[0]) msg('Retrying with alternate core…', false, 'warn');
  activeRom = { source, system, title, streamed, cores: runtimeCheck.available, coreId: selectedCore, biosPath, runtimeRoot: runtimeCheck.root, loadId };
  return romPage(source, system, title, streamed, selectedCore, biosPath, runtimeCheck.root);
}

const pyPage = (code, runtimeUrl = 'runtime/pyodide/pyodide.js') => {
  const absRuntimeUrl = new URL(runtimeUrl, location.href).href;
  const absIndexUrl = absRuntimeUrl.slice(0, absRuntimeUrl.lastIndexOf('/') + 1);
  const failure = 'Could not load Pyodide runtime from ' + absRuntimeUrl;
  return HEAD + '<style>html,body{margin:0;background:#151a28;color:#e6eaf2;font:13px ui-monospace,monospace}canvas{display:block;margin:0 auto;max-width:100%;max-height:calc(100dvh - 16px);height:auto;background:#0a0e18}pre{margin:8px;white-space:pre-wrap}</style><script src="' + absRuntimeUrl + '" crossorigin="anonymous" onerror=\'document.addEventListener("DOMContentLoaded",()=>{document.getElementById("o").textContent=' + JSON.stringify(failure) + '})\'><\/script></head><body><canvas id="cv" width="800" height="600"></canvas><pre id="o">Loading Python…\n</pre><script>\nconst CODE=' + JSON.stringify(code).replace(/</g, '\\u003c') + ';const INDEX_URL=' + JSON.stringify(absIndexUrl) + ';\n(async()=>{const o=document.getElementById("o");const w=t=>o.textContent+=t+"\\n";try{const py=await loadPyodide({indexURL:INDEX_URL,stdout:w,stderr:w});py.canvas.setCanvas2D(document.getElementById("cv"));try{await py.loadPackagesFromImports(CODE)}catch(impErr){w("Package lookup skipped: "+impErr.message)}o.textContent="";await py.runPythonAsync(CODE)}catch(e){w(String(e))}})();\n<\/script></body></html>';
};

const norm = p => { const o = []; p.replace(/\\/g, '/').split('/').forEach(s => { if (s === '..') o.pop(); else if (s && s !== '.') o.push(s); }); return o.join('/'); };
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp', mp3: 'audio/mpeg', ogg: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', flac: 'audio/flac', aac: 'audio/aac', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', wasm: 'application/wasm', m4a: 'audio/mp4', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', txt: 'text/plain; charset=utf-8', csv: 'text/csv; charset=utf-8', tsv: 'text/tab-separated-values; charset=utf-8', xml: 'application/xml', mjs: 'text/javascript', js: 'text/javascript', json: 'application/json', yaml: 'text/yaml; charset=utf-8', yml: 'text/yaml; charset=utf-8', ini: 'text/plain; charset=utf-8', cfg: 'text/plain; charset=utf-8', css: 'text/css', html: 'text/html', htm: 'text/html', cue: 'text/plain', m3u: 'text/plain', ccd: 'text/plain', pck: 'application/octet-stream', pak: 'application/octet-stream', data: 'application/octet-stream', mem: 'application/octet-stream', unityweb: 'application/octet-stream', symbols: 'text/plain; charset=utf-8', bundle: 'application/octet-stream', asset: 'application/octet-stream', rpa: 'application/octet-stream', rpyc: 'application/octet-stream', rpy: 'text/plain; charset=utf-8', xp3: 'application/octet-stream', pfs: 'application/octet-stream', ima: 'application/octet-stream', vfd: 'application/octet-stream', zip: 'application/zip', mtn: 'text/plain; charset=utf-8', moc: 'application/octet-stream', moc3: 'application/octet-stream', cmo3: 'application/octet-stream', can3: 'application/octet-stream' };
const mimeOf = n => MIME[n.split('.').pop().toLowerCase()] || 'application/octet-stream';

const live2dAssetCache = new Map();
const live2dResolvedAssets = new Map();
async function fetchLive2dRuntimeAsset(runtimePath) {
  if (!runtimePath) return null;
  if (live2dResolvedAssets.has(runtimePath)) return live2dResolvedAssets.get(runtimePath);
  if (live2dAssetCache.has(runtimePath)) return live2dAssetCache.get(runtimePath);
  const promise = (async () => {
    try {
      const url = new URL(runtimePath, location.href).href;
      const res = await fetch(url);
      if (!res.ok) return null;
      const bytes = new Uint8Array(await res.arrayBuffer());
      const text = new TextDecoder('utf-8').decode(bytes);
      const resolved = { bytes, blob: new Blob([bytes], { type: 'text/javascript' }), text, type: 'text/javascript' };
      live2dResolvedAssets.set(runtimePath, resolved);
      return resolved;
    } catch (err) {
      return null;
    }
  })();
  live2dAssetCache.set(runtimePath, promise);
  const asset = await promise;
  if (!asset) live2dAssetCache.delete(runtimePath);
  return asset;
}

async function inlineLive2dForStandaloneHtml(rawHtml) {
  if (!rawHtml || typeof rawHtml !== 'string') return rawHtml;
  const info = detectLive2dMarkers([], [rawHtml]);
  if (!info.needed) return rawHtml;
  const assets = {};
  for (const rp of ['runtime/live2d/live2dcubismcore.min.js', 'runtime/live2d/live2d.min.js', 'runtime/live2d/pixi-live2d-display.min.js']) {
    assets[rp] = await fetchLive2dRuntimeAsset(rp);
  }
  let out = rawHtml.replace(/<script\b([^>]*?)\bsrc\s*=\s*(["'])([^"']+)\2([^>]*)>\s*<\/script>/gi, (full, pre, quote, src) => {
    const rp = resolveLive2dRuntimePath(src);
    if (!rp || !assets[rp]) return full;
    return `<script>${esc(assets[rp].text)}</script>`;
  });
  const hasCore = /live2dcubismcore(?:\.min)?\.js|var Live2DCubismCore\b/i.test(out);
  const hasLegacy = /(?:^|[/"'\\])live2d(?:\.min)?\.js|Live2DModelWebGL/i.test(out);
  const headScripts = [];
  if ((info.cubism4 || !info.cubism2) && !hasCore && assets['runtime/live2d/live2dcubismcore.min.js']) {
    headScripts.push(`<script>${esc(assets['runtime/live2d/live2dcubismcore.min.js'].text)}</script>`);
  }
  if ((info.cubism2 || !info.cubism4) && !hasLegacy && assets['runtime/live2d/live2d.min.js']) {
    headScripts.push(`<script>${esc(assets['runtime/live2d/live2d.min.js'].text)}</script>`);
  }
  if (headScripts.length) {
    const m = /<head[^>]*>/i.exec(out);
    if (m) out = out.slice(0, m.index + m[0].length) + headScripts.join('') + out.slice(m.index + m[0].length);
    else out = headScripts.join('') + out;
  }
  return out;
}

async function extractRarEntries(buf, loadId) {
  let ex; const entries = [];
  try {
    ex = await window.__createRar({ data: new Uint8Array(buf), wasmBinary: Uint8Array.from(atob(window.__RARW), c => c.charCodeAt(0)) });
    const extracted = ex.extract().files;
    for (let i = 0; i < extracted.length; i++) {
      if (loadId !== loadSequence) throw new DOMException('Load canceled', 'AbortError');
      const f = extracted[i];
      if (f.extraction && f.fileHeader.name) entries.push({ name: f.fileHeader.name.replace(/\\/g, '/'), get: async () => new Blob([f.extraction]) });
      if (i === extracted.length - 1 || i % 25 === 0) {
        msg('Extracting RAR files — ' + (i + 1) + ' of ' + extracted.length, true, 'info', { done: i + 1, total: extracted.length });
        await new Promise(resolve => setTimeout(resolve, 0));
      }
    }
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new Error(/password/i.test(String(e && e.message || e)) ? 'This RAR is password protected.' : 'Could not read this RAR file (' + (e && e.message || e) + ').');
  }
  return entries;
}

let zipScriptPromise;
async function ensureJSZip() {
  if (window.JSZip) return;
  if (!zipScriptPromise) zipScriptPromise = new Promise((resolve, reject) => {
    const local = runtimeIsLocal(), script = document.createElement('script');
    const src = local ? 'jszip.min.js' : 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
    const timer = setTimeout(() => { zipScriptPromise = null; script.remove(); reject(new Error('ZIP support did not load within 20 seconds.')); }, 20000);
    script.src = src;
    script.crossOrigin = 'anonymous';
    script.onload = () => { clearTimeout(timer); if (window.JSZip) resolve(); else { zipScriptPromise = null; reject(new Error('JSZip loaded without API.')); } };
    script.onerror = () => { clearTimeout(timer); zipScriptPromise = null; reject(new Error('Could not load JSZip.')); };
    document.head.appendChild(script);
  });
  await zipScriptPromise;
}

async function fromZip(buf, loadId) {
  await ensureJSZip();
  if (loadId !== loadSequence) throw new DOMException('Load canceled', 'AbortError');
  return build(await JSZip.loadAsync(buf), loadId);
}

function zipAssetPath(ref, base = '') {
  if (!ref || /^(data:|https?:|\/\/|#|blob:)/i.test(ref)) return null;
  let path = ref.split(/[?#]/)[0].replace(/\\/g, '/');
  try { path = decodeURIComponent(path); } catch (e) {}
  return norm(path.startsWith('/') ? path.slice(1) : base + path);
}

async function build(z, loadId = loadSequence) {
  const names = Object.keys(z.files).filter(n => !z.files[n].dir && !n.startsWith('__MACOSX'));
  const idx = findStreamIndex(names);
  if (!idx) throw new Error('No start page was found in this archive.');
  const base = idx.includes('/') ? idx.slice(0, idx.lastIndexOf('/') + 1) : '';
  const raw = await z.files[idx].async('string');
  if (names.some(n => /(?:\.loader|unityloader)\.js$/i.test(n))) {
    if (names.some(n => /\.(br|gz)$/i.test(n))) throw new Error('This Unity build is compressed (.br/.gz). Host via HTTP streaming.');
    let out = raw; portable = false;
    const files = names.filter(n => n.startsWith(base) && n !== idx).sort((a, b) => b.length - a.length);
    for (const n of files) {
      const rel = n.slice(base.length);
      const blob = new Blob([await z.files[n].async('arraybuffer')], { type: mimeOf(n) });
      out = out.split(rel).join(createGameObjectURL(blob));
    }
    return out;
  }
  const exactFiles = new Map(names.map(path => [norm(path), z.files[path]]));
  const foldedFiles = new Map(names.map(path => [norm(path).toLowerCase(), z.files[path]]));
  const find = ref => { const path = zipAssetPath(ref, base); return path === null ? null : exactFiles.get(path) || foldedFiles.get(path.toLowerCase()) || null; };
  const pluginsKey = names.find(path => /(?:^|\/)js\/plugins\.js$/i.test(path));
  const pluginsText = pluginsKey ? await z.files[pluginsKey].async('string').catch(() => '') : '';
  const live2dInfo = detectLive2dMarkers(names, [raw, pluginsText]);
  const doc = new DOMParser().parseFromString(raw, 'text/html');
  if (doc.querySelector('script[type="module"],link[rel~="modulepreload"]')) throw new Error('This archive uses JS modules and requires local streaming.');
  const resources = [...doc.querySelectorAll('link[rel~=stylesheet],script[src],img[src],audio[src],video[src],source[src]')];
  let hasCubismCoreTag = false, hasCubism2Tag = false, hasPixiLive2dTag = false, pixiEl = null;
  for (let i = 0; i < resources.length; i++) {
    if (loadId !== loadSequence) throw new DOMException('Load canceled', 'AbortError');
    const element = resources[i], tag = element.tagName.toLowerCase(), attribute = tag === 'link' ? 'href' : 'src', ref = element.getAttribute(attribute), path = zipAssetPath(ref, base), file = find(ref);
    const l2dRuntime = tag === 'script' ? resolveLive2dRuntimePath(ref) : '';
    if (l2dRuntime) {
      if (l2dRuntime.endsWith('live2dcubismcore.min.js')) hasCubismCoreTag = true;
      else if (l2dRuntime.endsWith('live2d.min.js')) hasCubism2Tag = true;
      else if (l2dRuntime.endsWith('pixi-live2d-display.min.js')) hasPixiLive2dTag = true;
    }
    if (tag === 'script' && /(?:^|\/)pixi(?:\.min)?\.js(?:[?#]|$)/i.test(String(ref || ''))) pixiEl = element;
    if (path && !file && ['link', 'script'].includes(tag)) {
      if (l2dRuntime) {
        const asset = await fetchLive2dRuntimeAsset(l2dRuntime);
        if (asset) {
          const script = doc.createElement('script');
          if (element.type) script.type = element.type;
          script.textContent = esc(asset.text);
          element.replaceWith(script);
          msg('Embedding Live2D runtime — ' + (i + 1) + ' of ' + resources.length, true, 'info', { done: i + 1, total: resources.length });
          continue;
        }
      }
      throw new Error('Missing ' + (tag === 'link' ? 'stylesheet' : 'script') + ': ' + ref);
    }
    if (!file && l2dRuntime && /^(?:https?:)?\/\//i.test(String(ref || '').trim())) {
      const asset = await fetchLive2dRuntimeAsset(l2dRuntime);
      if (asset) {
        const script = doc.createElement('script');
        if (element.type) script.type = element.type;
        script.textContent = esc(asset.text);
        element.replaceWith(script);
        continue;
      }
    }
    if (file && tag === 'link') { const style = doc.createElement('style'); style.textContent = await file.async('string'); element.replaceWith(style); }
    else if (file && tag === 'script') { const script = doc.createElement('script'); if (element.type) script.type = element.type; script.textContent = esc(await file.async('string')); element.replaceWith(script); }
    else if (file) element.setAttribute(attribute, 'data:' + mimeOf(file.name) + ';base64,' + await file.async('base64'));
    msg('Embedding archive assets — ' + (i + 1) + ' of ' + resources.length, true, 'info', { done: i + 1, total: resources.length });
  }
  if (live2dInfo.needed && doc.head) {
    const injectHead = async runtimePath => {
      const asset = await fetchLive2dRuntimeAsset(runtimePath);
      if (!asset) return;
      const script = doc.createElement('script');
      script.textContent = esc(asset.text);
      doc.head.prepend(script);
    };
    if ((live2dInfo.cubism2 || !live2dInfo.cubism4) && !hasCubism2Tag) await injectHead('runtime/live2d/live2d.min.js');
    if ((live2dInfo.cubism4 || !live2dInfo.cubism2) && !hasCubismCoreTag) await injectHead('runtime/live2d/live2dcubismcore.min.js');
    if (live2dInfo.pixiLive2d && !hasPixiLive2dTag) {
      const asset = await fetchLive2dRuntimeAsset('runtime/live2d/pixi-live2d-display.min.js');
      if (asset) {
        const script = doc.createElement('script');
        script.textContent = esc(asset.text);
        if (pixiEl && pixiEl.parentNode) pixiEl.insertAdjacentElement('afterend', script);
        else if (doc.body) doc.body.appendChild(script);
        else doc.head.appendChild(script);
      }
    }
  }
  return '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
}

/* ==================== FULL JOYSTICK + D-PAD OVERLAY & INPUT BRIDGE ==================== */
const CTRL_FN = function (scope, fallbackScope, configuredFullMap, configuredLayout, initialPrefs, keySpecsTable, initialDefaults, initialTouchVisible) {
  if (window.__grcLoader) return; window.__grcLoader = true;
  var SPECS = keySpecsTable || {};
  var DEF_FULL = initialDefaults || {};
  var prefs = Object.assign({ movementMode: 'both', mirrorStickAndDpad: true, bridgePhysicalInput: true, joystickAsAnalogGamepad: true, hapticFeedback: true, deadzone: 0.18 }, initialPrefs || {});
  var scopeName = scope || 'default';
  var map = {};
  var MIRROR_MAP = { l_up: 'up', l_down: 'down', l_left: 'left', l_right: 'right', up: 'l_up', down: 'l_down', left: 'l_left', right: 'l_right' };
  var VIRTUAL_PAD_ID = 'RetroTitles Virtual Joystick (STANDARD GAMEPAD)';
  var touchOverlayEnabled = Boolean(initialTouchVisible);
  var lastHapticAt = 0;
  function pulseHaptic(ms) {
    if (!prefs.hapticFeedback || !touchOverlayEnabled) return;
    var now = Date.now();
    if (now - lastHapticAt < 12) return;
    lastHapticAt = now;
    try { if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(ms || 10); } catch (err) {}
  }

  function cloneFullMap(src) {
    var out = {};
    var k;
    for (k in DEF_FULL) {
      var d = DEF_FULL[k] || {};
      var s = src && src[k];
      if (typeof s === 'string') out[k] = { key: s, alt: d.alt || '', pad: d.pad || '' };
      else if (s && typeof s === 'object') out[k] = { key: typeof s.key === 'string' ? s.key : (d.key || ''), alt: typeof s.alt === 'string' ? s.alt : (d.alt || ''), pad: typeof s.pad === 'string' ? s.pad : (d.pad || '') };
      else out[k] = { key: d.key || '', alt: d.alt || '', pad: d.pad || '' };
    }
    return out;
  }
  map = cloneFullMap(configuredFullMap);

  var layoutKeys = ['stick', 'pad', 'a', 'b', 'x', 'y', 'l1', 'r1', 'select', 'start'];
  var controlElements = {}, layout = {}, layoutMode = false, doneButton = null;
  layoutKeys.forEach(function (key) {
    var saved = configuredLayout && configuredLayout[key];
    if (saved && Number.isFinite(Number(saved.x)) && Number.isFinite(Number(saved.y))) {
      layout[key] = { x: Math.max(4, Math.min(96, Number(saved.x))), y: Math.max(6, Math.min(94, Number(saved.y))) };
    }
  });

  // Strict Touch Input Shield: blocks non-control touch/gesture input when touch overlay is ENABLED
  var shieldStyle = document.createElement('style');
  shieldStyle.textContent =
    'html:not([data-rt-touch-overlay="on"]) #grc{display:none!important;pointer-events:none!important}' +
    'html[data-rt-touch-overlay="on"],html[data-rt-touch-overlay="on"] body,html[data-rt-touch-overlay="on"] canvas,html[data-rt-touch-overlay="on"] ruffle-player,html[data-rt-touch-overlay="on"] ruffle-embed{' +
    'touch-action:none!important;overscroll-behavior:none!important;-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important}' +
    'html[data-rt-touch-overlay="on"] #grp,html[data-rt-touch-overlay="on"] #grp *{touch-action:auto!important}';
  (document.head || document.documentElement).appendChild(shieldStyle);

  function syncShieldAttribute() {
    if (touchOverlayEnabled) document.documentElement.dataset.rtTouchOverlay = 'on';
    else delete document.documentElement.dataset.rtTouchOverlay;
  }
  function isAllowedTouchTarget(target) {
    if (!target || typeof target.closest !== 'function') return false;
    return Boolean(target.closest('#grc .grb, #grc #grp, #grc .gr-edit-done'));
  }
  var activeControlTouchIds = new Set();
  var activeControlPointerIds = new Set();
  var lastBlockedTouchAt = 0;
  function guardTouchEvent(e) {
    if (!touchOverlayEnabled) {
      activeControlTouchIds.clear();
      activeControlPointerIds.clear();
      return;
    }
    if (e.type.indexOf('pointer') === 0) {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      if (e.type === 'pointerdown') {
        if (isAllowedTouchTarget(e.target)) {
          activeControlPointerIds.add(e.pointerId);
          return;
        }
      } else if (activeControlPointerIds.has(e.pointerId)) {
        if (e.type === 'pointerup' || e.type === 'pointercancel' || e.type === 'lostpointercapture') {
          activeControlPointerIds.delete(e.pointerId);
        }
        return;
      }
      lastBlockedTouchAt = Date.now();
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (e.type.indexOf('touch') === 0) {
      var changed = e.changedTouches || [];
      if (e.type === 'touchstart') {
        if (isAllowedTouchTarget(e.target)) {
          for (var ti = 0; ti < changed.length; ti++) activeControlTouchIds.add(changed[ti].identifier);
          return;
        }
        lastBlockedTouchAt = Date.now();
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      var hasControlTouch = false;
      for (var tj = 0; tj < changed.length; tj++) {
        var cid = changed[tj].identifier;
        if (activeControlTouchIds.has(cid)) {
          hasControlTouch = true;
          if (e.type === 'touchend' || e.type === 'touchcancel') activeControlTouchIds.delete(cid);
        }
      }
      if (hasControlTouch) return;
      lastBlockedTouchAt = Date.now();
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (e.type === 'wheel' && !e.ctrlKey) return;
    if (isAllowedTouchTarget(e.target)) return;
    lastBlockedTouchAt = Date.now();
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  function guardTouchCompatMouse(e) {
    if (!touchOverlayEnabled) return;
    if (isAllowedTouchTarget(e.target)) return;
    if ((e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) || (Date.now() - lastBlockedTouchAt < 650)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }
  ['touchstart', 'touchmove', 'touchend', 'touchcancel', 'pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'gotpointercapture', 'lostpointercapture', 'gesturestart', 'gesturechange', 'gestureend', 'wheel'].forEach(function (evtName) {
    window.addEventListener(evtName, guardTouchEvent, { capture: true, passive: false });
  });
  ['mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'contextmenu'].forEach(function (evtName) {
    window.addEventListener(evtName, guardTouchCompatMouse, { capture: true, passive: false });
  });
  window.addEventListener('blur', function () { activeControlTouchIds.clear(); activeControlPointerIds.clear(); });
  syncShieldAttribute();

  function spec(n) {
    if (!n || n === 'None') return null;
    if (SPECS[n]) return SPECS[n];
    if (/^[A-Z]$/.test(n)) return { keyCode: n.charCodeAt(0), code: 'Key' + n, key: n.toLowerCase(), label: n };
    if (/^[0-9]$/.test(n)) return { keyCode: n.charCodeAt(0), code: 'Digit' + n, key: n, label: n };
    return null;
  }

  function defaultTargetKey(action) {
    var m = map[action];
    if (m && m.key) return m.key;
    var d = DEF_FULL[action];
    return (d && d.key) || '';
  }

  function targetEl() {
    var a = document.activeElement;
    if (a && a !== document.body && a !== document.documentElement) return a;
    return document.querySelector('canvas,ruffle-player,ruffle-embed') || document;
  }

  function fireKey(type, keyName) {
    var s = spec(keyName);
    if (!s || !s.keyCode) return;
    var ev = new KeyboardEvent(type, { key: s.key, code: s.code, bubbles: true, cancelable: true });
    ev.__rtSynthetic = true;
    ['keyCode', 'which'].forEach(function (p) { try { Object.defineProperty(ev, p, { get: function () { return s.keyCode; } }); } catch (x) {} });
    targetEl().dispatchEvent(ev);
  }

  // Virtual HTML5 Analog Gamepad state (axes[0..3] + buttons[0..16])
  var vAxes = [0, 0, 0, 0];
  var vBtns = new Array(17).fill(false);
  var ACTION_TO_VBTN = { a: 0, b: 1, x: 2, y: 3, l1: 4, r1: 5, l2: 6, r2: 7, select: 8, start: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15 };
  var origGetGamepads = navigator.getGamepads ? navigator.getGamepads.bind(navigator) : null;
  if (origGetGamepads && !navigator.__rtGamepadWrapped) {
    navigator.__rtGamepadWrapped = true;
    try {
      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        value: function () {
          var rawReal = origGetGamepads() || [];
          var real = prefs.touchOnlyMode ? [null, null, null, null] : Array.from(rawReal);
          if (!prefs.joystickAsAnalogGamepad && !prefs.touchOnlyMode) return real;
          var anyActive = vBtns.some(Boolean) || vAxes.some(function (v) { return Math.abs(v) > 0.01; });
          var hasPhysical = real.some(function (g) { return Boolean(g) && g.connected !== false; });
          if (hasPhysical && !anyActive) return real;

          var slotIdx = -1;
          for (var i = 0; i < real.length; i++) {
            if (!real[i]) { slotIdx = i; break; }
          }
          if (slotIdx < 0) slotIdx = real.length;
          var buttons = vBtns.map(function (pressed) { return { pressed: pressed, touched: pressed, value: pressed ? 1 : 0 }; });
          var virtualPad = {
            id: VIRTUAL_PAD_ID,
            index: slotIdx,
            connected: true,
            mapping: 'standard',
            timestamp: performance.now(),
            axes: vAxes.slice(),
            buttons: buttons,
            vibrationActuator: null
          };
          real[slotIdx] = virtualPad;
          return real;
        }
      });
    } catch (err) {}
  }

  // Unified Action Press / Release engine
  var actionPresses = {}, keyPresses = {}, pointerActions = new Map();
  var stickPointerActive = false, physStickActive = false;

  function resolveOutputKeysForAction(a, skipMirror) {
    var keys = [];
    var primary = defaultTargetKey(a);
    if (primary) keys.push(primary);
    if (!skipMirror && prefs.mirrorStickAndDpad && MIRROR_MAP[a]) {
      var mirrorKey = defaultTargetKey(MIRROR_MAP[a]);
      if (mirrorKey && keys.indexOf(mirrorKey) < 0) keys.push(mirrorKey);
    }
    return keys;
  }

  function updateStickAxesFromDigital() {
    var x = 0, y = 0;
    if (actionPresses.l_left || (prefs.mirrorStickAndDpad && actionPresses.left)) x -= 1;
    if (actionPresses.l_right || (prefs.mirrorStickAndDpad && actionPresses.right)) x += 1;
    if (actionPresses.l_up || (prefs.mirrorStickAndDpad && actionPresses.up)) y -= 1;
    if (actionPresses.l_down || (prefs.mirrorStickAndDpad && actionPresses.down)) y += 1;
    if (x !== 0 && y !== 0) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
    if (!stickPointerActive && !physStickActive) {
      vAxes[0] = x;
      vAxes[1] = y;
    }
    var rx = 0, ry = 0;
    if (actionPresses.r_left) rx -= 1;
    if (actionPresses.r_right) rx += 1;
    if (actionPresses.r_up) ry -= 1;
    if (actionPresses.r_down) ry += 1;
    if (rx !== 0 && ry !== 0) { rx *= Math.SQRT1_2; ry *= Math.SQRT1_2; }
    if (!physStickActive) {
      vAxes[2] = rx;
      vAxes[3] = ry;
    }
  }

  function syncMirroredVBtn(a, pressed) {
    if (ACTION_TO_VBTN[a] !== undefined) vBtns[ACTION_TO_VBTN[a]] = pressed;
    if (prefs.mirrorStickAndDpad && a.indexOf('l_') === 0 && MIRROR_MAP[a]) {
      var dBtnIdx = ACTION_TO_VBTN[MIRROR_MAP[a]];
      if (dBtnIdx !== undefined) {
        vBtns[dBtnIdx] = Boolean(actionPresses[a] || actionPresses[MIRROR_MAP[a]]);
      }
    }
    if (prefs.mirrorStickAndDpad && (a === 'up' || a === 'down' || a === 'left' || a === 'right')) {
      var lAct = MIRROR_MAP[a];
      vBtns[ACTION_TO_VBTN[a]] = Boolean(actionPresses[a] || actionPresses[lAct]);
    }
  }

  function press(a, silentKey, skipMirror) {
    actionPresses[a] = (actionPresses[a] || 0) + 1;
    if (actionPresses[a] > 1) return;
    syncMirroredVBtn(a, true);
    updateStickAxesFromDigital();
    if (silentKey) return;
    var keys = resolveOutputKeysForAction(a, skipMirror);
    keys.forEach(function (k) {
      var count = keyPresses[k] || 0;
      keyPresses[k] = count + 1;
      if (!count) fireKey('keydown', k);
    });
  }

  function release(a, silentKey, skipMirror) {
    if (!actionPresses[a]) return;
    if (actionPresses[a] > 1) { actionPresses[a]--; return; }
    delete actionPresses[a];
    syncMirroredVBtn(a, false);
    updateStickAxesFromDigital();
    if (silentKey) return;
    var keys = resolveOutputKeysForAction(a, skipMirror);
    keys.forEach(function (k) {
      var count = keyPresses[k] || 0;
      if (count <= 1) { delete keyPresses[k]; fireKey('keyup', k); }
      else keyPresses[k] = count - 1;
    });
  }

  function setPointerActions(id, actions) {
    var next = new Set(actions), previous = pointerActions.get(id) || new Set();
    previous.forEach(function (action) { if (!next.has(action)) release(action); });
    next.forEach(function (action) { if (!previous.has(action)) press(action); });
    if (next.size) pointerActions.set(id, next); else pointerActions.delete(id);
  }
  function releasePointer(id) { setPointerActions(id, []); }

  // Physical Keyboard -> Mapped Actions Bridge (works even when touch UI is hidden)
  var physDownCodes = new Map();
  function blockPhysicalKeyInput(e) {
    if (!prefs.touchOnlyMode || e.__rtSynthetic) return;
    var active = document.activeElement;
    if (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }
  window.addEventListener('keydown', blockPhysicalKeyInput, true);
  window.addEventListener('keyup', blockPhysicalKeyInput, true);

  function findActionsForPhysicalKey(code, key) {
    var matched = [];
    Object.keys(map).forEach(function (actionId) {
      var entry = map[actionId];
      if (!entry) return;
      [entry.key, entry.alt].forEach(function (bound) {
        if (!bound) return;
        var s = spec(bound);
        if (s && (s.code === code || s.key.toLowerCase() === String(key || '').toLowerCase())) {
          if (matched.indexOf(actionId) < 0) matched.push(actionId);
        }
      });
    });
    return matched;
  }

  window.addEventListener('keydown', function (e) {
    if (e.__rtSynthetic || !prefs.bridgePhysicalInput || prefs.touchOnlyMode) return;
    var active = document.activeElement;
    if (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return;
    var actions = findActionsForPhysicalKey(e.code, e.key);
    if (!actions.length || e.repeat) return;
    var triggered = [];
    actions.forEach(function (a) {
      var targetK = defaultTargetKey(a);
      var ts = targetK ? spec(targetK) : null;
      var sameAsTyped = Boolean(ts && (ts.code === e.code || ts.key.toLowerCase() === String(e.key || '').toLowerCase()));
      press(a, sameAsTyped, true);
      triggered.push({ action: a, silent: sameAsTyped, skipMirror: true });
      if (prefs.mirrorStickAndDpad && MIRROR_MAP[a]) {
        var mirror = MIRROR_MAP[a];
        var mk = defaultTargetKey(mirror);
        var ms = mk ? spec(mk) : null;
        var mirrorSame = Boolean(ms && (ms.code === e.code || ms.key.toLowerCase() === String(e.key || '').toLowerCase()));
        press(mirror, mirrorSame, true);
        triggered.push({ action: mirror, silent: mirrorSame, skipMirror: true });
      }
    });
    if (triggered.length) physDownCodes.set(e.code, triggered);
  }, true);

  window.addEventListener('keyup', function (e) {
    if (e.__rtSynthetic) return;
    var list = physDownCodes.get(e.code);
    if (!list) return;
    physDownCodes.delete(e.code);
    list.forEach(function (item) { release(item.action, item.silent, item.skipMirror); });
  }, true);

  // Physical Gamepad -> Mapped Browser Keys & Analog Bridge (radial 18% deadzone + custom bindings)
  var prevPadActions = new Set();
  function releasePhysicalInputs() {
    physDownCodes.forEach(function (actions) { actions.forEach(function (item) { release(item.action, item.silent, item.skipMirror); }); });
    physDownCodes.clear();
    prevPadActions.forEach(function (action) { release(action, false, true); });
    prevPadActions.clear();
    physStickActive = false;
  }
  var resetVisualControls = null;
  function releaseAll() {
    pointerActions.forEach(function (_, id) { releasePointer(id); });
    releasePhysicalInputs();
    Object.keys(actionPresses).forEach(function (action) { actionPresses[action] = 1; release(action); });
    vAxes[0] = vAxes[1] = vAxes[2] = vAxes[3] = 0;
    if (resetVisualControls) resetVisualControls();
  }

  function isPadBindingActive(padObj, bindStr, dz) {
    if (!padObj || !bindStr) return false;
    var btnIdxMap = {
      BUTTON_1: 0, BUTTON_2: 1, BUTTON_3: 2, BUTTON_4: 3,
      LEFT_TOP_SHOULDER: 4, RIGHT_TOP_SHOULDER: 5,
      LEFT_BOTTOM_SHOULDER: 6, RIGHT_BOTTOM_SHOULDER: 7,
      SELECT: 8, START: 9, LEFT_STICK: 10, RIGHT_STICK: 11,
      DPAD_UP: 12, DPAD_DOWN: 13, DPAD_LEFT: 14, DPAD_RIGHT: 15
    };
    if (btnIdxMap[bindStr] !== undefined) {
      var b = padObj.buttons[btnIdxMap[bindStr]];
      return Boolean(b && b.pressed);
    }
    if (/^\d+$/.test(bindStr)) {
      var nb = padObj.buttons[Number(bindStr)];
      return Boolean(nb && nb.pressed);
    }
    if (bindStr.indexOf('LEFT_STICK_') === 0) {
      var lx = padObj.axes[0] || 0, ly = padObj.axes[1] || 0;
      if (Math.hypot(lx, ly) < dz) return false;
      if (bindStr === 'LEFT_STICK_X:-1') return lx < -dz;
      if (bindStr === 'LEFT_STICK_X:+1') return lx > dz;
      if (bindStr === 'LEFT_STICK_Y:-1') return ly < -dz;
      if (bindStr === 'LEFT_STICK_Y:+1') return ly > dz;
    }
    if (bindStr.indexOf('RIGHT_STICK_') === 0) {
      var rx = padObj.axes[2] || 0, ry = padObj.axes[3] || 0;
      if (Math.hypot(rx, ry) < dz) return false;
      if (bindStr === 'RIGHT_STICK_X:-1') return rx < -dz;
      if (bindStr === 'RIGHT_STICK_X:+1') return rx > dz;
      if (bindStr === 'RIGHT_STICK_Y:-1') return ry < -dz;
      if (bindStr === 'RIGHT_STICK_Y:+1') return ry > dz;
    }
    return false;
  }

  function pollPhysicalGamepad() {
    if (prefs.bridgePhysicalInput && !prefs.touchOnlyMode && origGetGamepads) {
      var pads = Array.from(origGetGamepads() || []).filter(function (g) {
        return Boolean(g) && g.connected !== false && !(g.id && g.id.indexOf('RetroTitles Virtual Joystick') >= 0);
      });
      var p = pads[0];
      var nextPadActions = new Set();
      if (p) {
        var dz = prefs.deadzone || 0.18;
        var ax0 = p.axes[0] || 0, ax1 = p.axes[1] || 0;
        var magL = Math.hypot(ax0, ax1);
        var ax2 = p.axes[2] || 0, ax3 = p.axes[3] || 0;
        var magR = Math.hypot(ax2, ax3);
        physStickActive = (magL >= dz || magR >= dz);
        if (!stickPointerActive) {
          if (magL >= dz) {
            var scaleL = Math.min(1, (Math.min(1, magL) - dz) / (1 - dz));
            vAxes[0] = (ax0 / magL) * scaleL;
            vAxes[1] = (ax1 / magL) * scaleL;
          } else {
            vAxes[0] = 0; vAxes[1] = 0;
          }
          if (magR >= dz) {
            var scaleR = Math.min(1, (Math.min(1, magR) - dz) / (1 - dz));
            vAxes[2] = (ax2 / magR) * scaleR;
            vAxes[3] = (ax3 / magR) * scaleR;
          } else {
            vAxes[2] = 0; vAxes[3] = 0;
          }
        }
        Object.keys(map).forEach(function (actionId) {
          var entry = map[actionId];
          if (entry && entry.pad && isPadBindingActive(p, entry.pad, dz)) {
            nextPadActions.add(actionId);
            if (prefs.mirrorStickAndDpad && MIRROR_MAP[actionId]) nextPadActions.add(MIRROR_MAP[actionId]);
          }
        });
      } else {
        physStickActive = false;
      }
      prevPadActions.forEach(function (a) { if (!nextPadActions.has(a)) release(a, false, true); });
      nextPadActions.forEach(function (a) { if (!prevPadActions.has(a)) press(a, false, true); });
      prevPadActions = nextPadActions;
    } else if (prevPadActions.size) {
      prevPadActions.forEach(function (a) { release(a, false, true); });
      prevPadActions.clear();
      physStickActive = false;
    }
    requestAnimationFrame(pollPhysicalGamepad);
  }
  requestAnimationFrame(pollPhysicalGamepad);

  function save() {
    var savedMaps = {};
    try { savedMaps = JSON.parse(localStorage.getItem('retrotitles-control-mappings') || '{}') || {}; } catch (e) {}
    savedMaps[scopeName] = map;
    try { localStorage.setItem('retrotitles-control-mappings', JSON.stringify(savedMaps)); } catch (e) {}
    parent.postMessage({ type: 'rt-controls-save', scope: scopeName, mapping: map }, '*');
  }

  function savePrefsToHost() {
    try { localStorage.setItem('retrotitles-input-prefs', JSON.stringify(prefs)); } catch (e) {}
    parent.postMessage({ type: 'rt-prefs-save', prefs: prefs }, '*');
  }

  function createControls() {
    if (window.__grc) return; window.__grc = true;
    function applyLayout() {
      Object.keys(controlElements).forEach(function (key) {
        var element = controlElements[key], position = layout[key];
        if (!position) { element.style.cssText = element.dataset.homeStyle || ''; return; }
        element.style.left = position.x + '%'; element.style.top = position.y + '%'; element.style.right = 'auto'; element.style.bottom = 'auto'; element.style.transform = 'translate(-50%, -50%)';
      });
    }
    function persistLayout() {
      var safeLayout = {};
      layoutKeys.forEach(function (key) {
        var position = layout[key];
        if (position) safeLayout[key] = { x: Math.max(4, Math.min(96, Number(position.x))), y: Math.max(6, Math.min(94, Number(position.y))) };
      });
      layout = safeLayout;
      try {
        var stored = JSON.parse(localStorage.getItem('retrotitles-touch-layouts') || '{}');
        if (!stored || typeof stored !== 'object' || Array.isArray(stored)) stored = {};
        stored[scopeName] = safeLayout;
        localStorage.setItem('retrotitles-touch-layouts', JSON.stringify(stored));
      } catch (error) {}
      parent.postMessage({ type: 'rt-controls-layout-save', scope: scopeName, layout: safeLayout }, '*');
    }
    function beginDrag(element, key, event) {
      event.preventDefault();
      var rect = element.getBoundingClientRect(), offsetX = event.clientX - (rect.left + rect.width / 2), offsetY = event.clientY - (rect.top + rect.height / 2), startX = event.clientX, startY = event.clientY, moved = false, pointerId = event.pointerId;
      try { element.setPointerCapture(pointerId); } catch (error) {}
      function move(next) {
        if (next.pointerId !== pointerId) return;
        var width = rect.width, height = rect.height, cx = Math.max(width / 2 + 4, Math.min(window.innerWidth - width / 2 - 4, next.clientX - offsetX)), cy = Math.max(height / 2 + 6, Math.min(window.innerHeight - height / 2 - 6, next.clientY - offsetY));
        layout[key] = { x: cx / window.innerWidth * 100, y: cy / window.innerHeight * 100 }; applyLayout(); if (Math.hypot(next.clientX - startX, next.clientY - startY) > 3) moved = true;
      }
      function finish(next) {
        if (next.pointerId !== pointerId) return;
        element.removeEventListener('pointermove', move); element.removeEventListener('pointerup', finish); element.removeEventListener('pointercancel', finish); element.removeEventListener('lostpointercapture', finish);
        if (moved) persistLayout();
      }
      element.addEventListener('pointermove', move); element.addEventListener('pointerup', finish); element.addEventListener('pointercancel', finish); element.addEventListener('lostpointercapture', finish);
    }
    function nudgeControl(key, dx, dy) {
      var position = layout[key], element = controlElements[key];
      if (!position && element) { var rect = element.getBoundingClientRect(); position = { x: (rect.left + rect.width / 2) / window.innerWidth * 100, y: (rect.top + rect.height / 2) / window.innerHeight * 100 }; }
      if (!position) return;
      layout[key] = { x: Math.max(4, Math.min(96, position.x + dx * 2)), y: Math.max(6, Math.min(94, position.y + dy * 2)) }; applyLayout(); persistLayout();
    }
    function setLayoutMode(enabled) {
      layoutMode = Boolean(enabled); root.classList.toggle('is-arranging', layoutMode);
      if (doneButton) doneButton.style.display = layoutMode ? 'flex' : 'none';
      if (layoutMode) { releaseAll(); pn.style.display = 'none'; doneButton.focus(); }
    }
    function bot(n) { return 'bottom:calc(' + n + 'px + var(--rt-safe-bottom, env(safe-area-inset-bottom,0px)));'; }
    function topEdge(n) { return 'top:calc(' + n + 'px + var(--rt-safe-top, env(safe-area-inset-top,0px)));'; }
    function leftEdge(n) { return 'max(' + n + 'px,var(--rt-safe-left, env(safe-area-inset-left,0px)))'; }
    function rightEdge(n) { return 'max(' + n + 'px,var(--rt-safe-right, env(safe-area-inset-right,0px)))'; }
    var st = document.createElement('style');
    st.textContent =
      '#grc{--grc-size:clamp(38px,10.5vw,54px);--grc-stick:clamp(90px,24vw,134px);--grc-pad:clamp(76px,20vw,108px);position:fixed;inset:0;z-index:2147483647;pointer-events:none;display:none;font:700 12px system-ui,sans-serif;user-select:none;-webkit-user-select:none}' +
      '#grc *{box-sizing:border-box;touch-action:none}' +
      '.grb{position:absolute;display:flex;align-items:center;justify-content:center;pointer-events:auto;border:1px solid rgba(255,255,255,.3);border-radius:50%;background:rgba(21,26,40,.58);color:#f8fafd;font:inherit;box-shadow:0 8px 22px rgba(10,16,32,.36),inset 0 1px 0 rgba(255,255,255,.32);backdrop-filter:blur(16px) saturate(180%);-webkit-backdrop-filter:blur(16px) saturate(180%);-webkit-tap-highlight-color:transparent;transition:transform 80ms ease,background-color 80ms ease}' +
      '.grbutton.on,.grbutton:active{background:rgba(33,94,232,.92);color:#f8fafd;border-color:#7db0fb;box-shadow:0 0 18px rgba(33,94,232,.48),inset 0 1px 0 rgba(255,255,255,.4);transform:scale(.94)}' +
      '.grb:focus-visible{outline:2px solid #7db0fb;outline-offset:2px}' +
      '.grstick{left:' + leftEdge(10) + ';' + bot(18) + 'width:var(--grc-stick);height:var(--grc-stick);border-color:rgba(125,176,251,.48);background:radial-gradient(circle,rgba(33,94,232,.22) 0 28%,rgba(21,26,40,.62) 29% 100%);transition:none}' +
      '.grstick::before{content:"";position:absolute;top:-4px;left:-14px;right:-14px;bottom:-16px;border-radius:50%;pointer-events:auto}' +
      '.grstick-ring{position:absolute;inset:18%;border:1px dashed rgba(230,234,242,.24);border-radius:50%;pointer-events:none}' +
      '.grstick-knob{position:absolute;left:50%;top:50%;width:42%;height:42%;transform:translate(-50%,-50%);border:2px solid rgba(125,176,251,.9);border-radius:50%;background:radial-gradient(circle at 35% 30%,#4e89ff,#1c3270);box-shadow:0 6px 16px rgba(10,16,32,.52),inset 0 1px 0 rgba(255,255,255,.45);pointer-events:none;transition:box-shadow 90ms ease}' +
      '.grstick.is-moving .grstick-knob{box-shadow:0 0 18px rgba(33,94,232,.72),0 6px 16px rgba(10,16,32,.52)}' +
      '.grdpad{left:' + leftEdge(14) + ';bottom:calc(var(--grc-stick) + 26px + var(--rt-safe-bottom, env(safe-area-inset-bottom,0px)));width:var(--grc-pad);height:var(--grc-pad);border-radius:20px;background:rgba(21,26,40,.58);border-color:rgba(255,255,255,.26);transition:none}' +
      '.grdpad::before{content:"";position:absolute;inset:-8px;border-radius:22px;pointer-events:auto}' +
      '#grc[data-move-mode="dpad"] .grdpad{' + bot(18) + 'width:var(--grc-stick);height:var(--grc-stick);border-radius:50%}' +
      '#grc[data-move-mode="dpad"] .grstick{display:none!important}' +
      '#grc[data-move-mode="joystick"] .grdpad{display:none!important}' +
      '@media (max-height:410px){#grc[data-move-mode="both"] .grdpad{left:calc(' + leftEdge(10) + ' + var(--grc-stick) + 10px);bottom:calc(18px + var(--rt-safe-bottom, env(safe-area-inset-bottom,0px)))}}' +
      '.grdpad-cross{position:relative;width:82%;height:82%;pointer-events:none}' +
      '.grdpad-arm{position:absolute;display:grid;place-items:center;border-radius:8px;background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.16);color:#dbeafe;font-size:10px;transition:background-color 70ms ease,color 70ms ease}' +
      '.grdpad-arm.on{background:rgba(33,94,232,.92);color:#f8fafd;border-color:#7db0fb}' +
      '.grdpad-arm[data-dir="up"]{left:33%;top:0;width:34%;height:34%}' +
      '.grdpad-arm[data-dir="down"]{left:33%;bottom:0;width:34%;height:34%}' +
      '.grdpad-arm[data-dir="left"]{left:0;top:33%;width:34%;height:34%}' +
      '.grdpad-arm[data-dir="right"]{right:0;top:33%;width:34%;height:34%}' +
      '.grbutton{width:var(--grc-size);height:var(--grc-size);font-size:clamp(12px,3.2vw,14px)}' +
      '.grbutton[data-action="select"]{left:calc(50% - clamp(28px,8vw,38px));' + topEdge(8) + 'width:clamp(46px,13vw,58px);height:30px;transform:translateX(-50%);border-radius:999px;font-size:10px;letter-spacing:.03em}' +
      '.grbutton[data-action="start"]{left:calc(50% + clamp(28px,8vw,38px));' + topEdge(8) + 'width:clamp(48px,13.5vw,62px);height:30px;transform:translateX(-50%);border-radius:999px;font-size:10px;letter-spacing:.03em}' +
      '.grbutton[data-action="l1"]{left:' + leftEdge(8) + ';' + topEdge(8) + 'width:clamp(44px,12vw,56px);height:30px;border-radius:999px;font-size:11px}' +
      '.grbutton[data-action="r1"]{right:calc(' + rightEdge(8) + ' + 48px);' + topEdge(8) + 'width:clamp(44px,12vw,56px);height:30px;border-radius:999px;font-size:11px}' +
      '.grbutton[data-action="b"]{right:calc(' + rightEdge(10) + ' + var(--grc-size) * .85);' + bot(18) + '}' +
      '.grbutton[data-action="a"]{right:' + rightEdge(10) + ';bottom:calc(18px + var(--grc-size) * .72 + var(--rt-safe-bottom, env(safe-area-inset-bottom,0px)))}' +
      '.grbutton[data-action="y"]{right:calc(' + rightEdge(10) + ' + var(--grc-size) * 1.7);bottom:calc(18px + var(--grc-size) * .72 + var(--rt-safe-bottom, env(safe-area-inset-bottom,0px)))}' +
      '.grbutton[data-action="x"]{right:calc(' + rightEdge(10) + ' + var(--grc-size) * .85);bottom:calc(18px + var(--grc-size) * 1.44 + var(--rt-safe-bottom, env(safe-area-inset-bottom,0px)))}' +
      '#grp{position:fixed;left:8px;right:8px;top:calc(46px + var(--rt-safe-top, env(safe-area-inset-top,0px)));width:auto;max-width:360px;margin:0 auto;max-height:calc(100dvh - 58px - var(--rt-safe-top, env(safe-area-inset-top,0px)) - var(--rt-safe-bottom, env(safe-area-inset-bottom,0px)));overflow:auto;padding:16px;border:1px solid rgba(255,255,255,.45);border-radius:22px;background:rgba(247,249,253,.88);backdrop-filter:blur(26px) saturate(190%);-webkit-backdrop-filter:blur(26px) saturate(190%);color:#151a28;box-shadow:0 20px 50px rgba(21,26,40,.24),inset 0 1px 0 rgba(255,255,255,.92);pointer-events:auto;display:none}' +
      '#grp,#grp *{touch-action:auto}#grp [data-title]{margin:0 0 10px;font-size:14px;font-weight:700}#grp label{display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:42px;margin:0;border-top:1px solid rgba(195,206,224,.65);font-size:12.5px}' +
      '#grp select,#grp button{min-height:36px;padding:0 12px;border:1px solid rgba(164,178,204,.75);border-radius:999px;background:rgba(255,255,255,.8);color:#151a28;font:inherit}#grp .gr-actions{display:flex;gap:8px;margin-top:12px}#grp .gr-actions button{flex:1;min-height:40px}';
    (document.head || document.documentElement).appendChild(st);
    var layoutStyle = document.createElement('style');
    layoutStyle.textContent = '#grc.is-arranging:before{content:"Drag stick, d-pad, or buttons to reposition · tap Done when finished";position:fixed;z-index:0;top:calc(64px + var(--rt-safe-top, env(safe-area-inset-top,0px)));left:50%;transform:translateX(-50%);width:max-content;max-width:calc(100vw - 24px);padding:8px 14px;border:1px solid rgba(125,176,251,.55);border-radius:999px;background:rgba(21,26,40,.82);backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);color:#f8fafd;font:600 11px/1.3 system-ui,sans-serif;text-align:center;pointer-events:none}#grc.is-arranging .grb[data-control-key]{outline:2px dashed #7db0fb;outline-offset:3px;cursor:grab}#grc .gr-edit-done{position:fixed;z-index:2;font-size:12px;background:#215ee8;color:#f8fafd;border-color:rgba(255,255,255,.3)}#grp .gr-arrange{display:flex;width:100%;min-height:38px;align-items:center;justify-content:center;margin:8px 0 0;padding:0 14px;border:1px solid rgba(33,94,232,.35);border-radius:999px;background:rgba(33,94,232,.1);color:#215ee8;font:700 12px system-ui,sans-serif}#grp .gr-arrange-hint{margin:6px 0 10px;color:#5a647a;font:11px/1.4 system-ui,sans-serif}';
    (document.head || document.documentElement).appendChild(layoutStyle);

    var root = document.createElement('div');
    root.id = 'grc';
    root.dataset.moveMode = prefs.movementMode || 'both';
    root.setAttribute('role', 'group');
    root.setAttribute('aria-label', 'Touch and Joystick game controls');
    function box(css, txt, tag) { var d = document.createElement(tag || 'div'); d.className = 'grb'; d.style.cssText = css; if (d.tagName === 'BUTTON') d.type = 'button'; if (txt) d.textContent = txt; root.appendChild(d); return d; }

    // 1. Smooth 360° Analog Virtual Joystick (per-pointerId isolation for multi-touch)
    var stickEl = box('', '', 'div');
    stickEl.className = 'grb grstick';
    stickEl.setAttribute('role', 'slider');
    stickEl.setAttribute('aria-label', 'Analog joystick');
    stickEl.tabIndex = 0;
    stickEl.dataset.controlKey = 'stick';
    stickEl.dataset.homeStyle = stickEl.style.cssText;
    controlElements.stick = stickEl;
    var stickRing = document.createElement('div'); stickRing.className = 'grstick-ring'; stickEl.appendChild(stickRing);
    var stickKnob = document.createElement('div'); stickKnob.className = 'grstick-knob'; stickEl.appendChild(stickKnob);

    var stickPointerId = null;
    var stickWasMoving = false;
    function moveStick(ev) {
      var rect = stickEl.getBoundingClientRect();
      var cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
      var dx = ev.clientX - cx, dy = ev.clientY - cy;
      var radius = Math.max(12, rect.width * 0.44);
      var dist = Math.hypot(dx, dy);
      if (dist > radius) { dx *= radius / dist; dy *= radius / dist; }
      stickKnob.style.left = 'calc(50% + ' + (dx * 0.56) + 'px)';
      stickKnob.style.top = 'calc(50% + ' + (dy * 0.56) + 'px)';
      var nx = dx / radius, ny = dy / radius;
      var dz = prefs.deadzone || 0.18;
      var mag = Math.hypot(nx, ny);
      if (mag < dz || mag === 0) {
        vAxes[0] = 0; vAxes[1] = 0;
        stickWasMoving = false;
        stickEl.classList.remove('is-moving');
        setPointerActions('stick:' + ev.pointerId, []);
        return;
      }
      if (!stickWasMoving) {
        stickWasMoving = true;
        pulseHaptic(10);
      }
      var scaled = Math.min(1, (mag - dz) / (1 - dz));
      vAxes[0] = Math.max(-1, Math.min(1, (nx / mag) * scaled));
      vAxes[1] = Math.max(-1, Math.min(1, (ny / mag) * scaled));
      stickEl.classList.add('is-moving');
      var actions = [];
      if (nx < -dz) actions.push('l_left');
      if (nx > dz) actions.push('l_right');
      if (ny < -dz) actions.push('l_up');
      if (ny > dz) actions.push('l_down');
      setPointerActions('stick:' + ev.pointerId, actions);
    }
    function endStick(ev) {
      if (stickPointerId === null || ev.pointerId !== stickPointerId) return;
      stickPointerId = null;
      stickWasMoving = false;
      stickPointerActive = false;
      stickEl.classList.remove('is-moving');
      vAxes[0] = 0; vAxes[1] = 0;
      stickKnob.style.left = '50%';
      stickKnob.style.top = '50%';
      releasePointer('stick:' + ev.pointerId);
    }
    stickEl.addEventListener('pointerdown', function (e) {
      if (layoutMode) { beginDrag(stickEl, 'stick', e); return; }
      if (stickPointerId !== null && stickPointerId !== e.pointerId) return;
      e.preventDefault();
      stickPointerId = e.pointerId;
      stickPointerActive = true;
      try { stickEl.setPointerCapture(e.pointerId); } catch (err) {}
      moveStick(e);
    });
    window.addEventListener('pointermove', function (e) { if (!layoutMode && stickPointerId !== null && e.pointerId === stickPointerId) moveStick(e); }, true);
    ['pointerup', 'pointercancel'].forEach(function (type) { window.addEventListener(type, endStick, true); });

    // 2. Tactile D-Pad Buttons (per-pointerId isolation)
    var base = box('', '', 'div');
    base.className = 'grb grdpad';
    base.setAttribute('role', 'group');
    base.setAttribute('aria-label', 'Directional pad');
    base.tabIndex = 0;
    base.dataset.controlKey = 'pad';
    base.dataset.homeStyle = base.style.cssText;
    controlElements.pad = base;
    var cross = document.createElement('div'); cross.className = 'grdpad-cross';
    var arms = {};
    [['up', '▲'], ['down', '▼'], ['left', '◀'], ['right', '▶']].forEach(function (pair) {
      var arm = document.createElement('div'); arm.className = 'grdpad-arm'; arm.dataset.dir = pair[0]; arm.textContent = pair[1];
      arms[pair[0]] = arm; cross.appendChild(arm);
    });
    base.appendChild(cross);

    var padPointerId = null;
    var prevPadDirs = [];
    function mvPad(ev) {
      var rect = base.getBoundingClientRect(), cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
      var dx = ev.clientX - cx, dy = ev.clientY - cy, radius = rect.width * 0.48, threshold = radius * 0.28, actions = [];
      if (dx < -threshold) actions.push('left');
      if (dx > threshold) actions.push('right');
      if (dy < -threshold) actions.push('up');
      if (dy > threshold) actions.push('down');
      var dirAdded = actions.some(function (dir) { return prevPadDirs.indexOf(dir) === -1; });
      if (dirAdded) pulseHaptic(10);
      prevPadDirs = actions.slice();
      Object.keys(arms).forEach(function (d) { arms[d].classList.toggle('on', actions.indexOf(d) > -1); });
      setPointerActions('pad:' + ev.pointerId, actions);
    }
    function endPad(ev) {
      if (padPointerId === null || ev.pointerId !== padPointerId) return;
      padPointerId = null;
      prevPadDirs = [];
      Object.keys(arms).forEach(function (d) { arms[d].classList.remove('on'); });
      releasePointer('pad:' + ev.pointerId);
    }
    base.addEventListener('pointerdown', function (e) {
      if (layoutMode) { beginDrag(base, 'pad', e); return; }
      if (padPointerId !== null && padPointerId !== e.pointerId) return;
      e.preventDefault();
      padPointerId = e.pointerId;
      try { base.setPointerCapture(e.pointerId); } catch (err) {}
      mvPad(e);
    });
    window.addEventListener('pointermove', function (e) { if (!layoutMode && padPointerId !== null && e.pointerId === padPointerId) mvPad(e); }, true);
    ['pointerup', 'pointercancel'].forEach(function (type) { window.addEventListener(type, endPad, true); });
    resetVisualControls = function () {
      stickPointerId = null;
      padPointerId = null;
      stickPointerActive = false;
      stickWasMoving = false;
      prevPadDirs = [];
      stickEl.classList.remove('is-moving');
      stickKnob.style.left = '50%';
      stickKnob.style.top = '50%';
      Object.keys(arms).forEach(function (d) { arms[d].classList.remove('on'); });
    };

    // 3. Action, Shoulder & System Buttons (supports simultaneous multi-touch across any number of buttons)
    function btn(action, label, css) {
      var button = box(css || '', label, 'button');
      button.classList.add('grbutton');
      button.dataset.action = action;
      button.dataset.controlKey = action;
      button.dataset.homeStyle = button.style.cssText;
      controlElements[action] = button;
      button.setAttribute('aria-label', label + ' button');
      var activePointers = new Set();
      button.addEventListener('pointerdown', function (e) {
        if (layoutMode) { beginDrag(button, action, e); return; }
        e.preventDefault();
        if (!activePointers.size) pulseHaptic(10);
        activePointers.add(e.pointerId);
        try { button.setPointerCapture(e.pointerId); } catch (err) {}
        button.classList.add('on');
        setPointerActions('btn:' + action + ':' + e.pointerId, [action]);
      });
      var finish = function (e) {
        if (!activePointers.has(e.pointerId)) return;
        activePointers.delete(e.pointerId);
        if (!activePointers.size) button.classList.remove('on');
        releasePointer('btn:' + action + ':' + e.pointerId);
      };
      ['pointerup', 'pointercancel'].forEach(function (type) { window.addEventListener(type, finish, true); });
      button.addEventListener('lostpointercapture', finish);
      button.addEventListener('keydown', function (e) {
        if (layoutMode) { var delta = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key]; if (delta) { e.preventDefault(); nudgeControl(action, delta[0], delta[1]); } return; }
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); press(action); }
      });
      button.addEventListener('keyup', function (e) { if (!layoutMode && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); release(action); } });
      button.addEventListener('blur', function () {
        activePointers.forEach(function (pid) { releasePointer('btn:' + action + ':' + pid); });
        activePointers.clear();
        button.classList.remove('on');
        release(action);
      });
    }
    btn('a', 'A', '');
    btn('b', 'B', '');
    btn('x', 'X', '');
    btn('y', 'Y', '');
    btn('l1', 'L1', '');
    btn('r1', 'R1', '');
    btn('select', 'SEL', '');
    btn('start', 'START', '');

    // 4. In-Game Quick Settings Popover
    var pn = document.createElement('section');
    pn.id = 'grp';
    pn.setAttribute('role', 'dialog');
    pn.setAttribute('aria-labelledby', 'gr-title');
    pn.setAttribute('aria-modal', 'false');
    root.appendChild(pn);
    function closeSettings() { pn.style.display = 'none'; gear.focus(); }
    function build() {
      pn.replaceChildren();
      var heading = document.createElement('h2'); heading.id = 'gr-title'; heading.dataset.title = 'true'; heading.textContent = 'Joystick & Touch Controls';
      pn.appendChild(heading);

      var modeLabel = document.createElement('label');
      var modeCap = document.createElement('span'); modeCap.textContent = 'Movement Mode';
      var modeSel = document.createElement('select');
      [['both', 'Joystick + D-Pad (Default)'], ['joystick', 'Joystick Only'], ['dpad', 'D-Pad Only']].forEach(function (opt) {
        var o = document.createElement('option'); o.value = opt[0]; o.textContent = opt[1];
        if (prefs.movementMode === opt[0]) o.selected = true;
        modeSel.appendChild(o);
      });
      modeSel.addEventListener('change', function () {
        prefs.movementMode = modeSel.value;
        root.dataset.moveMode = prefs.movementMode;
        releaseAll();
        savePrefsToHost();
      });
      modeLabel.append(modeCap, modeSel);
      pn.appendChild(modeLabel);

      var arrange = document.createElement('button');
      arrange.type = 'button'; arrange.className = 'gr-arrange'; arrange.dataset.arrange = 'true';
      arrange.setAttribute('aria-pressed', String(layoutMode));
      arrange.textContent = layoutMode ? 'Done arranging' : 'Arrange Stick & Buttons';
      arrange.addEventListener('click', function () {
        if (layoutMode) { setLayoutMode(false); build(); pn.style.display = 'block'; }
        else setLayoutMode(true);
      });
      pn.appendChild(arrange);

      var hint = document.createElement('p'); hint.className = 'gr-arrange-hint';
      hint.textContent = 'Drag joystick, d-pad, or buttons into place; saved per game.';
      pn.appendChild(hint);

      var QUICK_ACTIONS = [['l_up', 'Stick ↑'], ['l_down', 'Stick ↓'], ['l_left', 'Stick ←'], ['l_right', 'Stick →'], ['up', 'D-Pad ↑'], ['down', 'D-Pad ↓'], ['left', 'D-Pad ←'], ['right', 'D-Pad →'], ['a', 'A'], ['b', 'B'], ['x', 'X'], ['y', 'Y'], ['l1', 'L1'], ['r1', 'R1'], ['select', 'Select'], ['start', 'Start']];
      var keyList = Object.keys(SPECS);
      if (!keyList.length) keyList = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'W', 'A', 'S', 'D', 'Space', 'Enter', 'ShiftLeft', 'X', 'C', 'V', 'Q', 'E'];
      QUICK_ACTIONS.forEach(function (pair) {
        var label = document.createElement('label'), caption = document.createElement('span'), select = document.createElement('select');
        caption.textContent = pair[1];
        select.setAttribute('aria-label', pair[1] + ' key');
        keyList.forEach(function (kName) {
          var option = document.createElement('option'); option.value = kName;
          option.textContent = (SPECS[kName] && SPECS[kName].label) || kName;
          if (map[pair[0]] && map[pair[0]].key === kName) option.selected = true;
          select.appendChild(option);
        });
        select.addEventListener('change', function () {
          release(pair[0]);
          if (!map[pair[0]]) map[pair[0]] = { key: '', alt: '', pad: '' };
          map[pair[0]].key = select.value;
          save();
        });
        label.append(caption, select); pn.appendChild(label);
      });

      var actions = document.createElement('div'); actions.className = 'gr-actions';
      var reset = document.createElement('button'), resetLayout = document.createElement('button'), close = document.createElement('button');
      reset.type = resetLayout.type = close.type = 'button';
      reset.textContent = 'Defaults'; resetLayout.textContent = 'Reset layout'; close.textContent = 'Close';
      reset.addEventListener('click', function () { releaseAll(); map = cloneFullMap(DEF_FULL); save(); build(); });
      resetLayout.addEventListener('click', function () { layout = {}; applyLayout(); persistLayout(); });
      close.addEventListener('click', closeSettings);
      actions.append(reset, resetLayout, close); pn.appendChild(actions);
    }

    var gear = box('right:' + rightEdge(8) + ';' + topEdge(8) + 'width:42px;height:30px;opacity:.92', 'Pad', 'button');
    gear.classList.add('grbutton'); gear.style.borderRadius = '8px'; gear.style.fontSize = '11px';
    gear.setAttribute('aria-label', 'Touch and joystick settings');
    gear.addEventListener('click', function () { build(); pn.style.display = pn.style.display === 'block' ? 'none' : 'block'; });

    doneButton = box('left:50%;top:calc(46px + var(--rt-safe-top, env(safe-area-inset-top,0px)));width:auto;height:38px;padding:0 16px;display:none;transform:translateX(-50%);border-radius:6px', 'Done arranging', 'button');
    doneButton.classList.add('gr-edit-done');
    doneButton.addEventListener('click', function () { setLayoutMode(false); gear.focus(); });

    applyLayout(); (document.body || document.documentElement).appendChild(root);
    function vis(visible) {
      touchOverlayEnabled = Boolean(visible);
      syncShieldAttribute();
      root.style.display = touchOverlayEnabled ? 'block' : 'none';
      root.style.pointerEvents = touchOverlayEnabled ? '' : 'none';
      root.setAttribute('aria-hidden', String(!touchOverlayEnabled));
      if (!touchOverlayEnabled) {
        stickPointerId = null;
        padPointerId = null;
        stickPointerActive = false;
        activeControlTouchIds.clear();
        activeControlPointerIds.clear();
        releaseAll();
        setLayoutMode(false);
        stickKnob.style.left = '50%';
        stickKnob.style.top = '50%';
        if (pn) pn.style.display = 'none';
      }
    }
    root.__grToggle = function () { vis(root.style.display === 'none'); };
    root.__grShow = function () { vis(true); };
    root.__grHide = function () { vis(false); };
    root.__grSetMode = function (m) { prefs.movementMode = m || 'both'; root.dataset.moveMode = prefs.movementMode; };
    vis(touchOverlayEnabled);
    window.addEventListener('blur', releaseAll);
    document.addEventListener('visibilitychange', function () { if (document.hidden) releaseAll(); });
    window.addEventListener('pagehide', releaseAll);
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  addEventListener('message', function (e) {
    if (e.source !== parent) return;
    if (e.data && e.data.type === 'rt-safe-area') {
      var rs = document.documentElement.style;
      rs.setProperty('--rt-safe-top', Math.max(0, Number(e.data.top) || 0) + 'px');
      rs.setProperty('--rt-safe-right', Math.max(0, Number(e.data.right) || 0) + 'px');
      rs.setProperty('--rt-safe-bottom', Math.max(0, Number(e.data.bottom) || 0) + 'px');
      rs.setProperty('--rt-safe-left', Math.max(0, Number(e.data.left) || 0) + 'px');
      return;
    }
    if (e.data && e.data.type === 'rt-controls-update') {
      if (e.data.fullMap && typeof e.data.fullMap === 'object') map = cloneFullMap(e.data.fullMap);
      if (e.data.prefs && typeof e.data.prefs === 'object' && !Array.isArray(e.data.prefs)) {
        var wasTouchOnly = prefs.touchOnlyMode;
        var nextPrefs = e.data.prefs;
        if (['both', 'joystick', 'dpad'].indexOf(nextPrefs.movementMode) >= 0) prefs.movementMode = nextPrefs.movementMode;
        ['mirrorStickAndDpad', 'bridgePhysicalInput', 'joystickAsAnalogGamepad', 'touchOnlyMode', 'hapticFeedback'].forEach(function (k) {
          if (typeof nextPrefs[k] === 'boolean') prefs[k] = nextPrefs[k];
        });
        if (typeof nextPrefs.deadzone === 'number' && isFinite(nextPrefs.deadzone)) {
          prefs.deadzone = Math.max(0.05, Math.min(0.45, nextPrefs.deadzone));
        }
        if (!wasTouchOnly && prefs.touchOnlyMode) releasePhysicalInputs();
        var r = document.getElementById('grc');
        if (r && r.__grSetMode) r.__grSetMode(prefs.movementMode);
      }
      return;
    }
    if (e.data === 'gr-toggle' || e.data === 'gr-show' || e.data === 'gr-hide' || (e.data && e.data.type === 'rt-touch-overlay')) {
      var wantShow = (e.data && e.data.type === 'rt-touch-overlay')
        ? Boolean(e.data.enabled)
        : (e.data === 'gr-show' ? true : e.data === 'gr-hide' ? false : !touchOverlayEnabled);
      touchOverlayEnabled = wantShow;
      syncShieldAttribute();
      var existingRoot = document.getElementById('grc');
      if (!existingRoot) window.__grc = false;
      if (!window.__grc) {
        if (!wantShow) return;
        createControls();
        return;
      }
      if (existingRoot && wantShow && existingRoot.__grShow) existingRoot.__grShow();
      else if (existingRoot && !wantShow && existingRoot.__grHide) existingRoot.__grHide();
    }
  });
  if (touchOverlayEnabled) createControls();
  parent.postMessage({ type: 'rt-controls-ready' }, '*');
};

const PLAYER_LOG_FN = function (captureDefault) {
  window.__rtCaptureEnabled = Boolean(captureDefault);
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  if (typeof origGetContext === 'function' && !origGetContext.__rtWrapped) {
    const wrappedGetContext = function (type, attrs) {
      if ((type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') && window.__rtCaptureEnabled !== false) {
        attrs = Object.assign({}, attrs, { preserveDrawingBuffer: true });
      }
      return origGetContext.call(this, type, attrs);
    };
    wrappedGetContext.__rtWrapped = true;
    HTMLCanvasElement.prototype.getContext = wrappedGetContext;
  }
  const hookDraw = (proto, methods) => {
    if (!proto) return;
    methods.forEach(name => {
      const orig = proto[name];
      if (typeof orig === 'function' && !orig.__rtSeqWrapped) {
        const wrapped = function () {
          if (this.canvas) this.canvas.__rtFrameSeq = (this.canvas.__rtFrameSeq || 0) + 1;
          return orig.apply(this, arguments);
        };
        wrapped.__rtSeqWrapped = true;
        proto[name] = wrapped;
      }
    });
  };
  hookDraw(window.CanvasRenderingContext2D?.prototype, ['putImageData', 'drawImage', 'fillRect', 'clearRect', 'strokeRect', 'fill', 'stroke', 'fillText', 'strokeText', 'drawFocusIfNeeded']);
  hookDraw(window.WebGLRenderingContext?.prototype, ['drawArrays', 'drawElements', 'clear']);
  hookDraw(window.WebGL2RenderingContext?.prototype, ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements', 'clear', 'blitFramebuffer', 'clearBufferfv', 'clearBufferiv', 'clearBufferuiv', 'clearBufferfi']);
  hookDraw(window.ImageBitmapRenderingContext?.prototype, ['transferFromImageBitmap']);

  const format = value => {
    if (value instanceof Error) return value.stack || value.message || String(value);
    if (typeof value === 'string') return value;
    try { const text = JSON.stringify(value); return text === undefined ? String(value) : text; } catch (e) { return String(value); }
  };
  const report = (level, message) => {
    try { window.parent.postMessage({ type: 'rt-console', level, message: String(message || '').slice(0, 2000) }, '*'); } catch (e) {}
  };
  const gamePrefixMatch = String(location.pathname || '').match(/^(.*?\/__game\/[^/]+\/)/);
  const gameBasePath = gamePrefixMatch ? gamePrefixMatch[1] : '';
  const resolveLive2dRuntimeUrl = rawUrl => {
    if (typeof rawUrl !== 'string') return rawUrl;
    const trimmed = rawUrl.trim();
    if (!trimmed || /^(?:blob:|data:|javascript:|#)/i.test(trimmed)) return rawUrl;
    const isExternal = /^(?:https?:)?\/\//i.test(trimmed);
    const clean = trimmed.split(/[?#]/)[0].replace(/\\/g, '/').toLowerCase();
    const file = clean.slice(clean.lastIndexOf('/') + 1);
    let localRuntime = '';
    if (/^live2dcubismcore(?:\.min)?\.js$/i.test(file) || /\/cubismcore\/live2dcubismcore(?:\.min)?\.js$/i.test(clean)) {
      localRuntime = '/runtime/live2d/live2dcubismcore.min.js';
    } else if (/^live2d(?:\.min)?\.js$/i.test(file)) {
      localRuntime = '/runtime/live2d/live2d.min.js';
    } else if (/^pixi-live2d-display(?:\.min)?\.js$/i.test(file) || /pixi-live2d-display(?:@[^/]+)?\/dist\/(?:index|cubism2|cubism4)(?:\.min)?\.js$/i.test(clean)) {
      localRuntime = '/runtime/live2d/pixi-live2d-display.min.js';
    }
    if (!localRuntime) return rawUrl;
    if (isExternal && !trimmed.startsWith(location.origin + '/')) return location.origin + localRuntime;
    return rawUrl;
  };
  const rewriteGameUrl = rawUrl => {
    const l2dRewritten = resolveLive2dRuntimeUrl(rawUrl);
    if (l2dRewritten !== rawUrl) return l2dRewritten;
    if (!gameBasePath || typeof rawUrl !== 'string') return rawUrl;
    let trimmed = rawUrl.trim();
    if (trimmed.startsWith(location.origin + '/')) trimmed = trimmed.slice(location.origin.length);
    if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return rawUrl;
    if (trimmed.startsWith(gameBasePath) || /^\/__game\//.test(trimmed) || /^\/runtime\//.test(trimmed)) return rawUrl;
    return gameBasePath + trimmed.replace(/^\/+/, '');
  };
  if (typeof HTMLScriptElement === 'function' && HTMLScriptElement.prototype) {
    try {
      const srcDesc = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'src');
      if (srcDesc && typeof srcDesc.set === 'function' && typeof srcDesc.get === 'function' && !srcDesc.set.__rtL2dWrapped) {
        const origSet = srcDesc.set;
        const wrappedSet = function (val) {
          const next = resolveLive2dRuntimeUrl(String(val || ''));
          return origSet.call(this, next);
        };
        wrappedSet.__rtL2dWrapped = true;
        Object.defineProperty(HTMLScriptElement.prototype, 'src', {
          configurable: srcDesc.configurable !== false,
          enumerable: srcDesc.enumerable !== false,
          get: srcDesc.get,
          set: wrappedSet
        });
      }
      const origSetAttr = HTMLScriptElement.prototype.setAttribute;
      if (typeof origSetAttr === 'function' && !origSetAttr.__rtL2dWrapped) {
        const wrappedAttr = function (attrName, val) {
          if (String(attrName || '').toLowerCase() === 'src') {
            val = resolveLive2dRuntimeUrl(String(val || ''));
          }
          return origSetAttr.call(this, attrName, val);
        };
        wrappedAttr.__rtL2dWrapped = true;
        HTMLScriptElement.prototype.setAttribute = wrappedAttr;
      }
    } catch (e) {}
  }
  const extractStreamTarget = rawUrl => {
    try {
      const parsed = new URL(String(rawUrl || ''), location.href);
      if (parsed.origin !== location.origin) return null;
      const idx = parsed.pathname.indexOf('/__game/');
      if (idx < 0) return null;
      const parts = parsed.pathname.slice(idx + 8).split('/');
      const id = parts.shift() || '';
      if (!id) return null;
      return { id, relPath: decodeURIComponent(parts.join('/')), href: parsed.href };
    } catch (e) {
      return null;
    }
  };
  const getParentLookup = fnName => {
    try {
      const p = window.parent;
      if (p && p !== window && typeof p[fnName] === 'function') return p[fnName];
    } catch (e) {}
    return null;
  };
  const looksLikeHtmlPath = urlStr => /(?:^|\/)(?:index\.html?)?(?:[?#].*)?$|\.(?:html?|xhtml)(?:[?#].*)?$/i.test(String(urlStr || ''));
  const responseFromLookup = hit => {
    if (!hit || hit.status === 404) {
      return new Response('Not found', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    const headers = new Headers({
      'Content-Type': hit.type || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    const body = hit.bytes || (hit.buffer ? new Uint8Array(hit.buffer) : new Uint8Array(0));
    headers.set('Content-Length', String(body.byteLength));
    return new Response(body, { status: hit.status || 200, headers });
  };
  if (typeof window.fetch === 'function') {
    const origFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      let urlLabel = '';
      try {
        if (typeof input === 'string') {
          input = rewriteGameUrl(input);
          urlLabel = input;
        } else if (input instanceof Request) {
          const rewritten = rewriteGameUrl(input.url);
          if (rewritten !== input.url && typeof rewritten === 'string') {
            const nextUrl = rewritten.startsWith('/') ? (location.origin + rewritten) : rewritten;
            input = new Request(nextUrl, input);
          }
          urlLabel = input.url;
        }
      } catch (e) {}
      const target = extractStreamTarget(urlLabel);
      const asyncLookup = target ? getParentLookup('__rtAsyncGameLookup') : null;
      const hasSW = Boolean(navigator.serviceWorker && navigator.serviceWorker.controller);
      if (target && asyncLookup && !hasSW) {
        return asyncLookup(target.id, target.relPath).then(hit => (hit && hit.encoded) ? origFetch(input, init) : responseFromLookup(hit));
      }
      return origFetch(input, init).then(res => {
        try {
          const ct = res.headers && res.headers.get && res.headers.get('content-type') || '';
          if (/text\/html/i.test(ct) && !looksLikeHtmlPath(res.url || urlLabel)) {
            if (target && asyncLookup) {
              return asyncLookup(target.id, target.relPath).then(hit => (hit && hit.encoded) ? res : responseFromLookup(hit));
            }
            report('warn', 'Unexpected HTML (' + res.status + ') for fetch: ' + (res.url || urlLabel));
          }
        } catch (e) {}
        return res;
      });
    };
  }
  if (typeof window.XMLHttpRequest === 'function' && XMLHttpRequest.prototype) {
    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;
    const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
    const origOverrideMime = XMLHttpRequest.prototype.overrideMimeType;
    const origGetHeader = XMLHttpRequest.prototype.getResponseHeader;
    const origGetAllHeaders = XMLHttpRequest.prototype.getAllResponseHeaders;
    const fulfillVirtualXhr = (xhr, status, href, mimeType, rawBytes, asyncMode) => {
      const bytes = rawBytes instanceof Uint8Array ? rawBytes : (rawBytes ? new Uint8Array(rawBytes) : new Uint8Array(0));
      const effectiveMime = xhr.__rtOverrideMime || mimeType || 'application/octet-stream';
      const respType = xhr.responseType || '';
      const decodeText = () => {
        if (xhr.__rtCachedText !== undefined) return xhr.__rtCachedText;
        xhr.__rtCachedText = status === 200 ? new TextDecoder('utf-8').decode(bytes) : '';
        return xhr.__rtCachedText;
      };
      let respValue = '';
      if (status !== 200 && respType && respType !== 'text') {
        respValue = null;
      } else if (respType === '' || respType === 'text') {
        respValue = decodeText();
      } else if (respType === 'json') {
        try { respValue = JSON.parse(decodeText()); } catch (e) { respValue = null; }
      } else if (respType === 'arraybuffer') {
        respValue = bytes.slice().buffer;
      } else if (respType === 'blob') {
        respValue = new Blob([bytes], { type: effectiveMime });
      } else if (respType === 'document') {
        try {
          respValue = new DOMParser().parseFromString(decodeText(), /html/i.test(effectiveMime) ? 'text/html' : 'application/xml');
        } catch (e) { respValue = null; }
      }
      xhr.__rtVirtualHeaders = { 'content-type': effectiveMime, 'content-length': String(bytes.byteLength) };
      const defineVal = (prop, getter) => {
        try { Object.defineProperty(xhr, prop, { configurable: true, get: getter }); } catch (e) {}
      };
      defineVal('readyState', () => 4);
      defineVal('status', () => status);
      defineVal('statusText', () => status === 200 ? 'OK' : 'Not Found');
      defineVal('responseURL', () => href);
      defineVal('response', () => respValue);
      defineVal('responseText', () => (respType === '' || respType === 'text') ? decodeText() : '');
      defineVal('responseXML', () => {
        if (respType === 'document') return respValue;
        if ((respType === '' || respType === 'text') && /xml|html/i.test(effectiveMime)) {
          try { return new DOMParser().parseFromString(decodeText(), /html/i.test(effectiveMime) ? 'text/html' : 'application/xml'); } catch (e) {}
        }
        return null;
      });
      const emit = () => {
        if (xhr.__rtAborted) return;
        try { xhr.dispatchEvent(new Event('readystatechange')); } catch (e) {}
        try { xhr.dispatchEvent(new ProgressEvent('progress', { lengthComputable: true, loaded: bytes.byteLength, total: bytes.byteLength })); } catch (e) {}
        try { xhr.dispatchEvent(new ProgressEvent('load', { lengthComputable: true, loaded: bytes.byteLength, total: bytes.byteLength })); } catch (e) {}
        try { xhr.dispatchEvent(new ProgressEvent('loadend', { lengthComputable: true, loaded: bytes.byteLength, total: bytes.byteLength })); } catch (e) {}
      };
      if (asyncMode) queueMicrotask(emit);
      else emit();
    };
    const clearVirtualProps = xhr => {
      ['readyState', 'status', 'statusText', 'responseURL', 'response', 'responseText', 'responseXML'].forEach(prop => {
        try { delete xhr[prop]; } catch (e) {}
      });
    };
    XMLHttpRequest.prototype.open = function (method, url, async) {
      clearVirtualProps(this);
      const nextUrl = typeof url === 'string' ? rewriteGameUrl(url) : url;
      this.__rtMethod = String(method || 'GET').toUpperCase();
      this.__rtUrl = String(nextUrl || '');
      this.__rtAsync = async !== false;
      this.__rtHasRange = false;
      this.__rtOverrideMime = '';
      this.__rtAborted = false;
      this.__rtVirtualHeaders = null;
      this.__rtCachedText = undefined;
      const args = Array.prototype.slice.call(arguments);
      args[1] = nextUrl;
      return origOpen.apply(this, args);
    };
    if (typeof origSetHeader === 'function') {
      XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
        if (String(name || '').toLowerCase() === 'range') this.__rtHasRange = true;
        return origSetHeader.apply(this, arguments);
      };
    }
    if (typeof origOverrideMime === 'function') {
      XMLHttpRequest.prototype.overrideMimeType = function (mime) {
        this.__rtOverrideMime = String(mime || '');
        return origOverrideMime.apply(this, arguments);
      };
    }
    if (typeof origGetHeader === 'function') {
      XMLHttpRequest.prototype.getResponseHeader = function (name) {
        if (this.__rtVirtualHeaders) {
          return this.__rtVirtualHeaders[String(name || '').toLowerCase()] || null;
        }
        return origGetHeader.apply(this, arguments);
      };
    }
    if (typeof origGetAllHeaders === 'function') {
      XMLHttpRequest.prototype.getAllResponseHeaders = function () {
        if (this.__rtVirtualHeaders) {
          return Object.entries(this.__rtVirtualHeaders).map(([k, v]) => k + ': ' + v).join('\r\n');
        }
        return origGetAllHeaders.apply(this, arguments);
      };
    }
    const origAbort = XMLHttpRequest.prototype.abort;
    if (typeof origAbort === 'function') {
      XMLHttpRequest.prototype.abort = function () {
        this.__rtAborted = true;
        return origAbort.apply(this, arguments);
      };
    }
    XMLHttpRequest.prototype.send = function () {
      const target = extractStreamTarget(this.__rtUrl);
      if (target && this.__rtAsync === false) {
        const syncLookup = getParentLookup('__rtSyncGameLookup');
        if (syncLookup) {
          const hit = syncLookup(target.id, target.relPath);
          if (hit && (hit.status === 200 || hit.status === 404)) {
            fulfillVirtualXhr(this, hit.status, target.href, hit.type, hit.bytes, false);
            return;
          }
        }
      }
      if (target && this.__rtAsync !== false && !this.__rtHasRange && !looksLikeHtmlPath(target.relPath)) {
        const asyncLookup = getParentLookup('__rtAsyncGameLookup');
        if (asyncLookup) {
          const sendArgs = arguments;
          asyncLookup(target.id, target.relPath).then(hit => {
            if (this.__rtAborted) return;
            if (hit && hit.encoded) {
              origSend.apply(this, sendArgs);
              return;
            }
            fulfillVirtualXhr(this, (hit && hit.status) || 404, target.href, hit && hit.type, hit && hit.buffer, true);
          }).catch(() => {
            if (this.__rtAborted) return;
            origSend.apply(this, sendArgs);
          });
          return;
        }
      }
      if (!this.__rtHtmlCheckAttached) {
        this.__rtHtmlCheckAttached = true;
        this.addEventListener('loadend', () => {
          try {
            if (this.__rtVirtualHeaders) return;
            const urlStr = this.responseURL || this.__rtUrl || '';
            const textBody = (!this.responseType || this.responseType === 'text') ? this.responseText : '';
            if (!looksLikeHtmlPath(urlStr) && typeof textBody === 'string' && /^\s*(?:<!doctype|<html)/i.test(textBody)) {
              report('warn', 'Unexpected HTML (' + this.status + ') for XHR: ' + urlStr);
            }
          } catch (e) {}
        });
      }
      return origSend.apply(this, arguments);
    };
  }
  window.addEventListener('error', event => {
    if (event.target && event.target !== window) {
      const target = event.target; let url = target.currentSrc || target.src || target.href || '';
      if (url) url = String(url).split('?')[0].split('#')[0];
      report('error', url ? 'Player resource failed: ' + url : 'Player resource failed to load');
      return;
    }
    const location = [event.filename, event.lineno ? ':' + event.lineno : '', event.colno ? ':' + event.colno : ''].join('');
    report('error', (event.message || 'Uncaught player error') + (location ? ' — ' + location : ''));
  }, true);
  window.addEventListener('unhandledrejection', event => report('error', 'Player promise rejected: ' + format(event.reason)));
  ['error', 'warn'].forEach(level => {
    const original = console[level];
    console[level] = function () {
      const args = Array.prototype.slice.call(arguments);
      report(level, args.map(format).join(' '));
      return original.apply(console, args);
    };
  });
};

const prepareLive2dHtml = (page, live2dInfo = null) => {
  if (!page || typeof page !== 'string') return page;
  let out = page.replace(/<script\b([^>]*?)\bsrc\s*=\s*(["'])([^"']+)\2([^>]*)>/gi, (full, pre, quote, src, post) => {
    const isExternal = /^(?:https?:)?\/\//i.test(src.trim());
    if (!isExternal) return full;
    const runtimePath = resolveLive2dRuntimePath(src);
    if (!runtimePath) return full;
    return `<script${pre}src=${quote}/${runtimePath}${quote}${post}>`;
  });
  const info = live2dInfo && live2dInfo.needed ? live2dInfo : detectLive2dMarkers([], [out]);
  if (!info.needed) return out;
  const hasCoreTag = /live2dcubismcore(?:\.min)?\.js/i.test(out);
  const hasLegacyTag = /(?:^|[/"'\\])live2d(?:\.min)?\.js/i.test(out);
  const hasPixiLive2dTag = /pixi-live2d-display/i.test(out);
  const headTags = [];
  if ((info.cubism4 || !info.cubism2) && !hasCoreTag) {
    headTags.push('<script src="/runtime/live2d/live2dcubismcore.min.js"></script>');
  }
  if ((info.cubism2 || !info.cubism4) && !hasLegacyTag) {
    headTags.push('<script src="/runtime/live2d/live2d.min.js"></script>');
  }
  if (headTags.length) {
    const injectStr = headTags.join('');
    const headMatch = /<head[^>]*>/i.exec(out);
    if (headMatch) out = out.slice(0, headMatch.index + headMatch[0].length) + injectStr + out.slice(headMatch.index + headMatch[0].length);
    else out = injectStr + out;
  }
  if (info.pixiLive2d && !hasPixiLive2dTag) {
    const pixiTag = '<script src="/runtime/live2d/pixi-live2d-display.min.js"></script>';
    const pixiMatch = /<script\b[^>]*\bsrc\s*=\s*["'][^"']*pixi(?:\.min)?\.js(?:[?#][^"']*)?["'][^>]*>\s*<\/script>/i.exec(out);
    if (pixiMatch) {
      const pos = pixiMatch.index + pixiMatch[0].length;
      out = out.slice(0, pos) + pixiTag + out.slice(pos);
    } else {
      const bodyEnd = /<\/body>/i.exec(out);
      if (bodyEnd) out = out.slice(0, bodyEnd.index) + pixiTag + out.slice(bodyEnd.index);
      else out += pixiTag;
    }
  }
  return out;
};

const AUDIO_PATCH_FN = function (oggDecoderUrl) {
  if (window.__rtAudioPatchApplied) return;
  window.__rtAudioPatchApplied = true;
  const trackedCtxs = new Set();
  const blockedMedia = new Set();
  let oggDecoderPromise = null;
  let oggQueue = Promise.resolve();

  const isOggMagic = buf => {
    if (!buf || buf.byteLength < 4) return false;
    const view = new Uint8Array(buf, 0, 4);
    return view[0] === 0x4f && view[1] === 0x67 && view[2] === 0x67 && view[3] === 0x53;
  };
  let nativeOggSupported = false;
  try {
    const a = document.createElement('audio');
    nativeOggSupported = Boolean(a && (a.canPlayType('audio/ogg; codecs="vorbis"') || a.canPlayType('audio/ogg')));
  } catch (e) {}

  const ensureOggDecoder = () => {
    if (!oggDecoderPromise) {
      oggDecoderPromise = (async () => {
        if (!window['ogg-vorbis-decoder']?.OggVorbisDecoder) {
          await new Promise((resolve, reject) => {
            const s = document.createElement('script');
            s.charset = 'UTF-8';
            s.crossOrigin = 'anonymous';
            s.src = oggDecoderUrl;
            s.onload = () => resolve();
            s.onerror = () => reject(new Error('Failed to load Ogg Vorbis decoder'));
            (document.head || document.documentElement).appendChild(s);
          });
        }
        const Ctor = window['ogg-vorbis-decoder']?.OggVorbisDecoder;
        if (!Ctor) throw new Error('OggVorbisDecoder unavailable');
        const dec = new Ctor();
        if (dec.ready) await dec.ready;
        return dec;
      })().catch(err => { oggDecoderPromise = null; throw err; });
    }
    return oggDecoderPromise;
  };

  const decodeOggPcm = bytes => {
    const job = oggQueue.then(async () => {
      const dec = await ensureOggDecoder();
      try {
        const res = await dec.decodeFile(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
        await dec.reset?.();
        return res;
      } catch (err) {
        try { await dec.reset?.(); } catch (e) {}
        throw err;
      }
    });
    oggQueue = job.catch(() => {});
    return job;
  };

  const encodeWav = (channels, sampleRate) => {
    const numChannels = Math.max(1, channels.length);
    const numSamples = channels[0]?.length || 0;
    const blockAlign = numChannels * 2;
    const dataSize = numSamples * blockAlign;
    const buf = new ArrayBuffer(44 + dataSize);
    const dv = new DataView(buf);
    const writeStr = (off, str) => { for (let i = 0; i < str.length; i++) dv.setUint8(off + i, str.charCodeAt(i)); };
    writeStr(0, 'RIFF');
    dv.setUint32(4, 36 + dataSize, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true);
    dv.setUint16(22, numChannels, true);
    dv.setUint32(24, sampleRate, true);
    dv.setUint32(28, sampleRate * blockAlign, true);
    dv.setUint16(32, blockAlign, true);
    dv.setUint16(34, 16, true);
    writeStr(36, 'data');
    dv.setUint32(40, dataSize, true);
    let offset = 44;
    for (let i = 0; i < numSamples; i++) {
      for (let ch = 0; ch < numChannels; ch++) {
        const sample = Math.max(-1, Math.min(1, channels[ch][i] || 0));
        dv.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
        offset += 2;
      }
    }
    return buf;
  };

  const getAllContexts = () => {
    const out = new Set(trackedCtxs);
    try {
      const al = window.EJS_emulator?.Module?.AL?.currentCtx;
      if (al?.audioCtx) out.add(al.audioCtx);
      al?.sources?.forEach?.(s => { if (s?.gain?.context) out.add(s.gain.context); });
    } catch (e) {}
    try { if (window.WebAudio?._context) out.add(window.WebAudio._context); } catch (e) {}
    try { if (window.PIXI?.sound?.context?.audioContext) out.add(window.PIXI.sound.context.audioContext); } catch (e) {}
    return out;
  };

  const unlockAllAudio = () => {
    getAllContexts().forEach(ctx => {
      if (!ctx || ctx.state === 'closed') return;
      if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
        try {
          const p = ctx.resume();
          if (p && typeof p.then === 'function') p.catch(() => {});
        } catch (e) {}
        try {
          const buf = ctx.createBuffer(1, 1, 22050);
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.connect(ctx.destination);
          src.start(0);
        } catch (e) {}
      }
    });
    if (blockedMedia.size) {
      Array.from(blockedMedia).forEach(el => {
        try {
          const p = el.play();
          if (p && typeof p.then === 'function') p.then(() => blockedMedia.delete(el)).catch(() => {});
        } catch (e) {}
      });
    }
  };

  ['touchstart', 'touchend', 'pointerdown', 'pointerup', 'mousedown', 'click', 'keydown'].forEach(evt => {
    window.addEventListener(evt, unlockAllAudio, { capture: true, passive: true });
  });

  ['AudioContext', 'webkitAudioContext'].forEach(name => {
    const Orig = window[name];
    if (typeof Orig !== 'function' || Orig.__rtWrapped) return;
    const Wrapped = function () {
      const ctx = new Orig(...arguments);
      trackedCtxs.add(ctx);
      return ctx;
    };
    Wrapped.prototype = Orig.prototype;
    Object.setPrototypeOf(Wrapped, Orig);
    Wrapped.__rtWrapped = true;
    window[name] = Wrapped;
    const origDecode = Orig.prototype.decodeAudioData;
    if (typeof origDecode === 'function' && !origDecode.__rtOggWrapped) {
      const wrappedDecode = function (audioData, successCb, errorCb) {
        const ctx = this;
        const isOgg = audioData instanceof ArrayBuffer && isOggMagic(audioData);
        if (isOgg) {
          const copy = new Uint8Array(audioData.slice(0));
          const promise = decodeOggPcm(copy).then(res => {
            if (!res || !res.samplesDecoded || !res.channelData?.length) {
              throw new Error('Empty Ogg Vorbis decode result');
            }
            const audioBuf = ctx.createBuffer(res.channelData.length, res.samplesDecoded, res.sampleRate || 44100);
            for (let ch = 0; ch < res.channelData.length; ch++) {
              if (typeof audioBuf.copyToChannel === 'function') audioBuf.copyToChannel(res.channelData[ch], ch);
              else audioBuf.getChannelData(ch).set(res.channelData[ch]);
            }
            if (typeof successCb === 'function') successCb(audioBuf);
            return audioBuf;
          }).catch(err => {
            if (typeof errorCb === 'function') { errorCb(err); return undefined; }
            throw err;
          });
          return promise;
        }
        if (successCb || errorCb) {
          return origDecode.call(ctx, audioData, successCb, errorCb);
        }
        return origDecode.call(ctx, audioData);
      };
      wrappedDecode.__rtOggWrapped = true;
      Orig.prototype.decodeAudioData = wrappedDecode;
    }
  });

  if (typeof HTMLMediaElement === 'function' && HTMLMediaElement.prototype) {
    const mediaSrcDesc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src');
    const origMediaPlay = HTMLMediaElement.prototype.play;
    const origSetAttr = Element.prototype.setAttribute;
    const transcodeOggMedia = (el, rawUrl) => {
      if (!rawUrl || /^(?:blob:|data:)/i.test(rawUrl) || !mediaSrcDesc?.set) return false;
      if (el.__rtOggLoading === rawUrl) return true;
      el.__rtOggLoading = rawUrl;
      el.__rtOriginalSrc = rawUrl;
      const token = (el.__rtOggToken = (el.__rtOggToken || 0) + 1);
      el.__rtOggPromise = (async () => {
        const res = await fetch(rawUrl);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const buf = await res.arrayBuffer();
        if (el.__rtOggToken !== token) return;
        let finalUrl;
        if (isOggMagic(buf)) {
          const decoded = await decodeOggPcm(new Uint8Array(buf));
          if (el.__rtOggToken !== token) return;
          const wavBuf = encodeWav(decoded.channelData, decoded.sampleRate || 44100);
          finalUrl = URL.createObjectURL(new Blob([wavBuf], { type: 'audio/wav' }));
        } else {
          finalUrl = URL.createObjectURL(new Blob([buf], { type: res.headers.get('content-type') || 'audio/mp4' }));
        }
        if (el.__rtPrevBlobUrl) { try { URL.revokeObjectURL(el.__rtPrevBlobUrl); } catch (e) {} }
        el.__rtPrevBlobUrl = finalUrl;
        mediaSrcDesc.set.call(el, finalUrl);
        try { if (typeof el.load === 'function') el.load(); } catch (e) {}
      })().catch(() => {
        if (el.__rtOggToken === token) mediaSrcDesc.set.call(el, rawUrl);
      }).finally(() => {
        if (el.__rtOggToken === token) el.__rtOggPromise = null;
      });
      return true;
    };

    if (!nativeOggSupported && mediaSrcDesc && typeof mediaSrcDesc.set === 'function' && !mediaSrcDesc.set.__rtOggWrapped) {
      const origSet = mediaSrcDesc.set;
      const wrappedSet = function (val) {
        const s = String(val || '');
        if (/\.ogg(?:[?#].*)?$/i.test(s) && !/^(?:blob:|data:)/i.test(s)) {
          transcodeOggMedia(this, s);
          return;
        }
        this.__rtOriginalSrc = '';
        this.__rtOggLoading = '';
        return origSet.call(this, val);
      };
      wrappedSet.__rtOggWrapped = true;
      try {
        Object.defineProperty(HTMLMediaElement.prototype, 'src', {
          configurable: mediaSrcDesc.configurable !== false,
          enumerable: mediaSrcDesc.enumerable !== false,
          get: function () { return this.__rtOriginalSrc || mediaSrcDesc.get.call(this); },
          set: wrappedSet
        });
      } catch (e) {}
      if (typeof origSetAttr === 'function' && !origSetAttr.__rtOggWrapped) {
        const wrappedSetAttr = function (name, value) {
          if (this instanceof HTMLMediaElement && String(name).toLowerCase() === 'src') {
            const s = String(value || '');
            if (/\.ogg(?:[?#].*)?$/i.test(s) && !/^(?:blob:|data:)/i.test(s)) {
              transcodeOggMedia(this, s);
              return;
            }
            this.__rtOriginalSrc = '';
            this.__rtOggLoading = '';
          }
          return origSetAttr.call(this, name, value);
        };
        wrappedSetAttr.__rtOggWrapped = true;
        Element.prototype.setAttribute = wrappedSetAttr;
      }
      if (typeof window.Audio === 'function' && !window.Audio.__rtOggWrapped) {
        const OrigAudio = window.Audio;
        const WrappedAudio = function (src) {
          const el = new OrigAudio();
          if (src !== undefined && src !== null && src !== '') {
            el.src = String(src);
          }
          return el;
        };
        WrappedAudio.prototype = OrigAudio.prototype;
        try { Object.setPrototypeOf(WrappedAudio, OrigAudio); } catch (e) {}
        WrappedAudio.__rtOggWrapped = true;
        window.Audio = WrappedAudio;
      }
    }

    if (typeof origMediaPlay === 'function' && !origMediaPlay.__rtWrapped) {
      const wrappedPlay = function () {
        const el = this;
        const playWithFallback = () => {
          const p = origMediaPlay.call(el);
          if (p && typeof p.catch === 'function') {
            return p.catch(err => {
              if (err?.name === 'NotAllowedError') {
                blockedMedia.add(el);
              } else if (!nativeOggSupported && err?.name === 'NotSupportedError' && (el.__rtOriginalSrc || el.currentSrc || el.getAttribute?.('src'))) {
                const candidate = el.__rtOriginalSrc || el.currentSrc || el.getAttribute('src');
                if (candidate && !/^(?:blob:|data:)/i.test(candidate)) {
                  transcodeOggMedia(el, candidate);
                  if (el.__rtOggPromise) {
                    return el.__rtOggPromise.then(() => origMediaPlay.call(el).catch(e2 => {
                      if (e2?.name === 'NotAllowedError') blockedMedia.add(el);
                      throw e2;
                    }));
                  }
                }
              }
              throw err;
            });
          }
          return p;
        };
        if (el.__rtOggPromise) {
          return el.__rtOggPromise.then(() => playWithFallback());
        }
        return playWithFallback();
      };
      wrappedPlay.__rtWrapped = true;
      HTMLMediaElement.prototype.play = wrappedPlay;
    }
  }
};

const MOBILE_ENGINE_BRIDGE_FN = function (engineSystem) {
  if (window.__rtMobileEngineBridge) return;
  window.__rtMobileEngineBridge = true;
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
  const isMobile = isIOS || (navigator.maxTouchPoints || 0) > 0 || /Android|Mobile/i.test(ua);

  // Prevent blocking browser alerts (e.g. legacy Unity WebGL mobile warning)
  const origAlert = window.alert;
  window.alert = function (text) {
    try {
      window.parent.postMessage({ type: 'rt-console', level: 'warn', message: 'Engine notice: ' + String(text || '') }, '*');
    } catch (e) {}
    if (/mobile|browser|support|webgl/i.test(String(text || ''))) return;
    if (isMobile) return;
    try { return origAlert?.apply(window, arguments); } catch (e) {}
  };

  // Keep mobile GPU/WASM memory safe on high-DPR phones for heavy engines (Unity/Unreal/Ren'Py/RPGM/VN)
  if (isMobile) {
    const nativeDpr = Number(window.devicePixelRatio) || 1;
    const maxDpr = isIOS ? 1.25 : 1.5;
    if (nativeDpr > maxDpr) {
      try {
        Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => maxDpr });
      } catch (e) {}
    }
    const nativeCores = Number(navigator.hardwareConcurrency) || 4;
    if (nativeCores > 4) {
      try {
        Object.defineProperty(navigator, 'hardwareConcurrency', { configurable: true, get: () => 4 });
      } catch (e) {}
    }
  }

  // Ensure inline <video> playback so iOS does not hijack cutscenes into native fullscreen player
  const ensureInlineVideo = el => {
    if (!el || el.tagName !== 'VIDEO') return;
    try {
      el.playsInline = true;
      el.setAttribute('playsinline', '');
      el.setAttribute('webkit-playsinline', '');
    } catch (e) {}
  };
  if (document.createElement) {
    const origCreate = document.createElement.bind(document);
    document.createElement = function (tag) {
      const el = origCreate.apply(document, arguments);
      if (String(tag || '').toLowerCase() === 'video') ensureInlineVideo(el);
      return el;
    };
  }
  if (typeof HTMLVideoElement === 'function' && HTMLVideoElement.prototype?.play) {
    const origVideoPlay = HTMLVideoElement.prototype.play;
    HTMLVideoElement.prototype.play = function () {
      ensureInlineVideo(this);
      return origVideoPlay.apply(this, arguments);
    };
  }

  // Mobile viewport, touch ergonomics & inline video observer
  const installMobileViewportAndCss = () => {
    const head = document.head || document.documentElement;
    if (head && !document.querySelector('meta[name="viewport"][content*="viewport-fit"]')) {
      let vp = document.querySelector('meta[name="viewport"]');
      if (!vp) {
        vp = document.createElement('meta');
        vp.name = 'viewport';
        head.prepend(vp);
      }
      vp.content = 'width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover';
    }
    if (head && !document.getElementById('rt-mobile-engine-style')) {
      const style = document.createElement('style');
      style.id = 'rt-mobile-engine-style';
      const lockOverflow = ['unity', 'unreal', 'renpy', 'rpgm'].includes(String(engineSystem || ''));
      style.textContent =
        'html,body{margin:0;overscroll-behavior:none;-webkit-touch-callout:none;-webkit-user-select:none;user-select:none;touch-action:manipulation;' +
        (lockOverflow ? 'width:100%;height:100%;overflow:hidden;' : '') +
        '}input,textarea,select,[contenteditable]{-webkit-user-select:text;user-select:text;}canvas{touch-action:none;max-width:100%;max-height:100%;}';
      head.appendChild(style);
    }
    document.querySelectorAll('video').forEach(ensureInlineVideo);
  };
  installMobileViewportAndCss();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', installMobileViewportAndCss, { once: true });
  }
  if (typeof MutationObserver === 'function' && document.documentElement) {
    new MutationObserver(mutations => {
      for (let i = 0; i < mutations.length; i++) {
        const added = mutations[i].addedNodes;
        for (let j = 0; j < added.length; j++) {
          const n = added[j];
          if (n && n.tagName === 'VIDEO') ensureInlineVideo(n);
          else if (n && n.querySelectorAll) n.querySelectorAll('video').forEach(ensureInlineVideo);
        }
      }
    }).observe(document.documentElement, { childList: true, subtree: true });
  }

  // Quick two-finger tap opens Right-Click / Escape pause menu in VN, Ren'Py, RPGM on mobile when overlay is hidden
  if (isMobile) {
    let twoStart = 0, twoPoints = null;
    window.addEventListener('touchstart', e => {
      if (document.documentElement.dataset.rtTouchOverlay === 'on') { twoStart = 0; return; }
      if (e.touches && e.touches.length === 2) {
        twoStart = Date.now();
        twoPoints = [
          { x: e.touches[0].clientX, y: e.touches[0].clientY },
          { x: e.touches[1].clientX, y: e.touches[1].clientY }
        ];
      } else if (e.touches && e.touches.length !== 1) {
        twoStart = 0;
      }
    }, { capture: true, passive: true });
    window.addEventListener('touchend', e => {
      if (!twoStart || !twoPoints || e.touches.length > 0) return;
      const dt = Date.now() - twoStart;
      twoStart = 0;
      if (dt > 320) return;
      const ct = e.changedTouches?.[0];
      if (ct && Math.hypot(ct.clientX - twoPoints[0].x, ct.clientY - twoPoints[0].y) > 28 &&
          Math.hypot(ct.clientX - twoPoints[1].x, ct.clientY - twoPoints[1].y) > 28) return;
      const cx = (twoPoints[0].x + twoPoints[1].x) / 2;
      const cy = (twoPoints[0].y + twoPoints[1].y) / 2;
      const target = document.elementFromPoint(cx, cy) || document.body || document.documentElement;
      try {
        target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: cx, clientY: cy, button: 2, buttons: 2 }));
      } catch (err) {}
      try {
        const kd = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true });
        const ku = new KeyboardEvent('keyup', { key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true });
        (document.activeElement || target).dispatchEvent(kd);
        setTimeout(() => { try { (document.activeElement || target).dispatchEvent(ku); } catch (e2) {} }, 60);
      } catch (err) {}
    }, { capture: true, passive: true });
  }
};

const addCtl = (h, includeControls = true, controlScope = 'default', fallbackScope = 'default', live2dInfo = null) => {
  const captureDefault = true;
  const oggDecoderUrl = new URL('runtime/audio/ogg-vorbis-decoder.min.js', location.href).href;
  const engineHint = activeEngineSystem || '';
  const DR = getDesktopRunner();
  const streamScope = providerId || controlScope || 'default';
  const nodeShimScript = includeControls && DR?.DESKTOP_NODE_SHIM_FN
    ? ';(' + DR.DESKTOP_NODE_SHIM_FN.toString() + ')(' + JSON.stringify(streamScope) + ')'
    : '';
  const diagnostics = '<script>(' + PLAYER_LOG_FN.toString() + ')(' + JSON.stringify(captureDefault) + ');(' + AUDIO_PATCH_FN.toString() + ')(' + JSON.stringify(oggDecoderUrl) + ');(' + MOBILE_ENGINE_BRIDGE_FN.toString() + ')(' + JSON.stringify(engineHint) + ')' + nodeShimScript + ';</script>';
  const CM = window.__retrotitlesControls;
  const resolvedMap = CM ? CM.resolvePlayerMapping(controlMappings, controlScope, fallbackScope, 0) : {};
  const inputPrefs = CM ? CM.readPrefs() : { movementMode: 'both', mirrorStickAndDpad: true, bridgePhysicalInput: true, joystickAsAnalogGamepad: true, hapticFeedback: true, deadzone: 0.18 };
  const specsTable = CM ? CM.buildKeyboardLookupForSpecs() : {};
  const defFull = CM ? CM.PRESETS.default.bindings : {};
  const configuredLayout = Object.prototype.hasOwnProperty.call(controlLayouts, controlScope) ? { ...(controlLayouts[controlScope] || {}) } : { ...(controlLayouts.default || {}), ...(controlLayouts[fallbackScope] || {}) };
  const initialTouchVisible = typeof shouldShowTouchControls === 'function' ? shouldShowTouchControls() : false;
  const controls = includeControls ? '<script>(' + CTRL_FN.toString() + ')(' + JSON.stringify(controlScope) + ',' + JSON.stringify(fallbackScope) + ',' + JSON.stringify(resolvedMap) + ',' + JSON.stringify(configuredLayout) + ',' + JSON.stringify(inputPrefs) + ',' + JSON.stringify(specsTable) + ',' + JSON.stringify(defFull) + ',' + JSON.stringify(initialTouchVisible) + ')</script>' : '';
  let page = includeControls ? prepareLive2dHtml(h, live2dInfo) : h;
  const head = /<head[^>]*>/i.exec(page);
  if (head) page = page.slice(0, head.index + head[0].length) + diagnostics + page.slice(head.index + head[0].length);
  else page = diagnostics + page;
  let i = -1, m; const re = /<\/body>/gi; while ((m = re.exec(page))) i = m.index;
  return i < 0 ? page + controls : page.slice(0, i) + controls + page.slice(i);
};

let streamUrl = null, provider = null, providerId = null, loadSequence = 0, activeReader = null, customControlsAvailable = true, activeRom = null, activeGameRecord = null, activeControlScope = 'default', activeEngineSystem = '';
const activePlaySession = { record: null, startedAt: 0, timer: 0, coverTimers: [], coverSaved: false };
function flushPlaySession() {
  if (!activePlaySession.record || !activePlaySession.startedAt) return;
  const now = Date.now();
  const delta = Math.max(0, now - activePlaySession.startedAt);
  activePlaySession.startedAt = document.visibilityState === 'hidden' ? 0 : now;
  if (delta >= 1000) {
    window.__retrotitlesAddPlaytime?.(activePlaySession.record, delta);
  }
}
function clearPlaySession() {
  flushPlaySession();
  if (activePlaySession.timer) clearInterval(activePlaySession.timer);
  activePlaySession.timer = 0;
  while (activePlaySession.coverTimers.length) clearTimeout(activePlaySession.coverTimers.pop());
  activePlaySession.record = null;
  activePlaySession.startedAt = 0;
  activePlaySession.coverSaved = false;
}
async function attemptAutoCover(record) {
  if (!record?.path || activePlaySession.coverSaved || activePlaySession.record !== record || $('stage').style.display === 'none') return;
  try {
    let blob = await window.__retrotitlesUpscaler?.captureFrameBlob?.({ maxWidth: 480, maxHeight: 360 });
    if (!blob) {
      const emu = activeEmulatorInstance();
      if (emu && typeof emu.screenshot === 'function') {
        const shot = emu.screenshot();
        if (shot instanceof Uint8Array && shot.byteLength > 0) {
          blob = new Blob([shot], { type: 'image/png' });
        } else if (typeof shot === 'string' && shot.startsWith('data:image/')) {
          blob = await fetch(shot).then(r => r.blob()).catch(() => null);
        }
      }
    }
    if (blob && activePlaySession.record === record) {
      const saved = await window.__retrotitlesSaveAutoCover?.(record, blob);
      if (saved) activePlaySession.coverSaved = true;
    }
  } catch (e) {}
}
function startPlaySession(record) {
  clearPlaySession();
  if (!record?.path) return;
  activePlaySession.record = record;
  activePlaySession.startedAt = document.visibilityState === 'hidden' ? 0 : Date.now();
  activePlaySession.timer = setInterval(() => {
    if ($('stage').style.display !== 'none' && document.visibilityState !== 'hidden') {
      flushPlaySession();
    }
  }, 15000);
  [4500, 10500, 19000].forEach(delay => {
    activePlaySession.coverTimers.push(setTimeout(() => { attemptAutoCover(record); }, delay));
  });
}
window.addEventListener('pagehide', flushPlaySession);
async function prepareV86(source, filename, fileSize, streamed, loadId, title = 'x86 PC') {
  const assets = await resolveV86Assets();
  if (loadId !== loadSequence) return '';
  activeRom = { source, system: 'v86', title, filename, fileSize, streamed, cores: ['v86'], coreId: 'v86', loadId };
  return v86Page(source, filename, fileSize, streamed, assets, title);
}
const hasTouchInput = () => Boolean(navigator.maxTouchPoints > 0 || window.matchMedia?.('(pointer: coarse)').matches);
const canSW = () => 'serviceWorker' in navigator && window.isSecureContext;
function withTimeout(promise, milliseconds, message) {
  let timer;
  return Promise.race([Promise.resolve(promise), new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error(message)), milliseconds); })]).finally(() => clearTimeout(timer));
}
const newProviderId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
const STREAM_THRESHOLD = 32 * 1024 * 1024;
const sizeLabel = n => n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(0) + ' MB' : n >= 1e3 ? Math.round(n / 1e3) + ' KB' : n + ' B';

async function readFileBuffer(file, loadId, stage) {
  if (typeof file.stream !== 'function') {
    msg(stage + ' — reading ' + sizeLabel(file.size), true);
    const buffer = await file.arrayBuffer();
    if (loadId !== loadSequence) throw new DOMException('Load canceled', 'AbortError');
    return buffer;
  }
  const reader = file.stream().getReader(), chunks = [];
  activeReader = reader;
  let loaded = 0, lastReported = 0;
  try {
    while (true) {
      if (loadId !== loadSequence) throw new DOMException('Load canceled', 'AbortError');
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value); loaded += value.byteLength;
      if (loaded === file.size || loaded - lastReported >= Math.max(256 * 1024, file.size / 100)) {
        const percent = file.size ? Math.round((loaded / file.size) * 100) : 100;
        msg(stage + ' — ' + sizeLabel(loaded) + ' of ' + sizeLabel(file.size) + ' (' + percent + '%)', true, 'info', { done: loaded, total: file.size });
        lastReported = loaded;
      }
    }
  } finally {
    if (activeReader === reader) activeReader = null;
  }
  if (loadId !== loadSequence) throw new DOMException('Load canceled', 'AbortError');
  const bytes = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes.buffer;
}
const readFileText = async (file, loadId, stage) => new TextDecoder().decode(await readFileBuffer(file, loadId, stage));

const gameObjectUrls = new Set();
function createGameObjectURL(blob) { const url = URL.createObjectURL(blob); gameObjectUrls.add(url); return url; }

function cleanupGame() {
  clearPlaySession();
  window.__retrotitlesUpscaler?.detach?.();
  window.__retrotitlesUpscaler?.setActiveSystem?.('');
  if (activeRom) {
    try { $('fr').contentWindow?.__rtCleanup?.(); } catch (error) {}
  }
  clearTitleCanvasObservers();
  gameObjectUrls.forEach(url => URL.revokeObjectURL(url));
  gameObjectUrls.clear();
  const previousStreamId = providerId;
  activeRom = null; activeGameRecord = null; activeEngineSystem = ''; streamUrl = null; provider = null; providerId = null;
  window.__rtSyncGameLookup = null; window.__rtAsyncGameLookup = null;
  if (previousStreamId && 'serviceWorker' in navigator) {
    try { navigator.serviceWorker.controller?.postMessage({ type: 'rt-clear-active-stream', streamId: previousStreamId }); } catch (e) {}
  }
  $('fr').removeAttribute('srcdoc');
  $('fr').src = 'about:blank';
  $('stage').style.display = 'none';
  if ($('perf-hud')) $('perf-hud').hidden = true;
  $('player')?.classList.remove('has-top-touch-hud');
  $('save-manager').hidden = true;
  $('ctl').hidden = true;
  syncUpscalerUI();
  syncPlayEmpty();
}

function syncPlayEmpty() {
  const stageVisible = $('stage').style.display !== 'none';
  if ($('play-empty')) $('play-empty').hidden = stageVisible || playLoadingActive;
}

function cancelCurrentLoad() {
  if ($('load-cancel').hidden && !playLoadingActive && !activeLaunchKey) return;
  loadSequence++;
  activeLaunchKey = null;
  const reader = activeReader; activeReader = null;
  if (reader) reader.cancel().catch(() => {});
  setPlayLoading(false);
  msg('Load canceled.');
}

function setLoadedTitle(title, size = '') {
  $('title-name').textContent = title || 'Local title';
  $('title-size').textContent = size;
}

/* ==================== HERO SPOTLIGHT & QUICK SEARCH ==================== */
let spotlightCoverBlobUrl = null;
window.__retrotitlesOnLibraryData = ({ titles, state, displayName, systemLabel, formatPlaytime, fallbackCoverFor, openRecord, openFolderRecord }) => {
  const bg = $('spotlight-bg'), eyebrow = $('spotlight-eyebrow'), titleEl = $('spotlight-title'), metaEl = $('spotlight-meta'), btn = $('spotlight-play-btn'), btnLabel = $('spotlight-play-label');
  if (!bg || !titleEl || !btn) return;
  if (spotlightCoverBlobUrl) {
    URL.revokeObjectURL(spotlightCoverBlobUrl);
    spotlightCoverBlobUrl = null;
  }
  if (!titles || !titles.length) {
    eyebrow.textContent = 'LOCAL CONSOLE HUB';
    titleEl.innerHTML = 'Your local library, <em>upscaled.</em>';
    metaEl.textContent = '40+ retro systems · WebGL2 CAS & Edge-XBR · Auto-HDR tone mapping · Offline streaming';
    btnLabel.textContent = 'Choose a game';
    bg.src = 'src/assets/images/gamehub_hero_console_1795946685963.jpg';
    btn.onclick = () => $('f')?.click();
    return;
  }
  const top = titles[0];
  const key = (top.path || '').replace(/^\/+/, '').toLowerCase();
  const details = state?.games?.[key] || {};
  const label = displayName(top);
  eyebrow.textContent = state?.recent?.[key] ? 'CONTINUE PLAYING' : 'READY TO LAUNCH';
  titleEl.textContent = label;
  const sysText = top.isLibraryFolder
    ? ((top.system && top.system !== 'browser') ? (ENGINE_SYSTEM_LABELS[top.system] || systemLabel(top.system)) : 'Multi-file Web Build')
    : (ENGINE_SYSTEM_LABELS[top.system] || systemLabel(top.system || '') || top.name.split('.').pop().toUpperCase());
  const playedText = typeof formatPlaytime === 'function' ? formatPlaytime(state?.playtime?.[key] || 0) : '';
  metaEl.textContent = [sysText, sizeLabel(top.size), playedText, 'WebGL2 Upscaler & Auto-HDR Ready'].filter(Boolean).join(' · ');
  btnLabel.textContent = state?.recent?.[key] ? 'Resume Session' : 'Launch Title';

  if (details.coverBlob instanceof Blob && details.coverBlob.type.startsWith('image/')) {
    spotlightCoverBlobUrl = URL.createObjectURL(details.coverBlob);
    bg.src = spotlightCoverBlobUrl;
  } else {
    bg.src = fallbackCoverFor(top);
  }
  btn.onclick = () => {
    const run = top.isLibraryFolder ? openFolderRecord(top.path, btn) : openRecord(top, '', btn);
    run.catch(err => msg('Could not launch ' + label + ': ' + err.message, false, 'error'));
  };
};

$('hub-quick-search')?.addEventListener('input', event => {
  const value = event.target.value;
  const libSearch = $('library-search');
  if (libSearch) {
    libSearch.value = value;
    libSearch.dispatchEvent(new Event('input', { bubbles: true }));
  }
  if ($('tab-library').getAttribute('aria-selected') !== 'true') activateTab('library');
});
$('hub-top-add-game')?.addEventListener('click', () => $('f')?.click());
$('hub-top-open-folder')?.addEventListener('click', () => $('fb')?.click());
$('spotlight-setup-btn')?.addEventListener('click', () => activateTab('setup'));
$('play-empty-browse')?.addEventListener('click', () => activateTab('library'));
$('play-empty-file')?.addEventListener('click', () => $('f')?.click());

/* ==================== FULL CONTROLS STUDIO & LIVE INTERACTIVE SVG ==================== */
const CM = window.__retrotitlesControls;
const controlActions = CM ? CM.ACTIONS.map(a => [a.id, a.label]) : [['up', 'Up'], ['down', 'Down'], ['left', 'Left'], ['right', 'Right'], ['a', 'A'], ['b', 'B'], ['x', 'X'], ['y', 'Y'], ['start', 'Start']];
const controlKeyNames = CM ? CM.KEY_OPTIONS : ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'W', 'A', 'S', 'D', 'Space', 'Enter'];
let controlMappings = readStoredObject('retrotitles-control-mappings', {});
let controlLayouts = readStoredObject('retrotitles-touch-layouts', {});
if (!controlMappings.default) {
  const legacyMapping = readStoredObject('gr-keys', null);
  if (legacyMapping) { controlMappings.default = legacyMapping; writeStoredValue('retrotitles-control-mappings', JSON.stringify(controlMappings)); }
}
let controlsSystem = 'default', controlsRecord = null, controlsPlayer = 0, controlsCategory = 'all';
if (readStoredValue('retrotitles-touch-default-v2', '') !== '1') {
  writeStoredValue('retrotitles-touch-controls', 'false');
  writeStoredValue('retrotitles-touch-default-v2', '1');
}
let touchControlsEnabled = readStoredValue('retrotitles-touch-controls', 'false') === 'true';
let touchManuallyShown = touchControlsEnabled;
let autoTouchOff = readStoredValue('retrotitles-auto-touch-off', 'true') !== 'false';
let inputPrefs = CM ? CM.readPrefs() : { movementMode: 'both', mirrorStickAndDpad: true, bridgePhysicalInput: true, joystickAsAnalogGamepad: true, touchOnlyMode: false, deadzone: 0.18 };
const listPhysicalGamepads = () => {
  try {
    return Array.from(navigator.getGamepads?.() || []).filter(g =>
      Boolean(g) && g.connected !== false && !(CM?.isVirtualGamepad?.(g)) &&
      ((g.buttons && g.buttons.length > 0) || (g.axes && g.axes.length > 0))
    );
  } catch (error) {
    return [];
  }
};
const anyGamepad = () => listPhysicalGamepads().length > 0;
const touchControlsBlockedByGamepad = () => !inputPrefs.touchOnlyMode && autoTouchOff && anyGamepad();
const shouldShowTouchControls = () => !touchControlsBlockedByGamepad() && (inputPrefs.touchOnlyMode || touchManuallyShown || touchControlsEnabled);
let padLockedTouch = touchControlsBlockedByGamepad();
let livePressedKeys = new Set();

function controlScope() { return controlsRecord ? 'game:' + controlsRecord.id : controlsSystem; }
function fullControlScopeKey() { return CM ? CM.scopeStorageKey(controlScope(), controlsPlayer) : controlScope(); }

function broadcastLiveControls() {
  const win = $('fr')?.contentWindow;
  if (!win || $('stage').style.display === 'none') return;
  const sys = activeRom?.system || (controlsRecord?.system || 'default');
  const fullMap = CM ? CM.resolvePlayerMapping(controlMappings, activeControlScope, sys, 0) : {};
  const payload = {
    type: 'rt-controls-update',
    prefs: inputPrefs,
    fullMap,
    ejsControls: CM ? applyTouchOnlyToEjsControls(CM.buildEjsDefaultControls(controlMappings, activeControlScope, sys), inputPrefs.touchOnlyMode) : null,
    ejsVirtualGamepad: CM ? CM.buildEjsVirtualGamepadSettings(sys, inputPrefs.movementMode) : null,
    ejsBridge: CM && !inputPrefs.touchOnlyMode ? CM.buildEjsBridgeTable(controlMappings, activeControlScope, sys, inputPrefs) : {}
  };
  try { win.postMessage(payload, '*'); } catch (e) {}
}

function syncMovementModeUI() {
  document.querySelectorAll('[data-movement-mode]').forEach(btn => {
    const active = btn.dataset.movementMode === inputPrefs.movementMode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
  if (inputPrefs.touchOnlyMode && !touchControlsEnabled) {
    touchControlsEnabled = true;
    writeStoredValue('retrotitles-touch-controls', 'true');
  }
  if ($('touch-controls-toggle')) $('touch-controls-toggle').checked = touchControlsEnabled;
  if ($('controls-mirror-stick')) $('controls-mirror-stick').checked = Boolean(inputPrefs.mirrorStickAndDpad);
  if ($('controls-touch-only')) $('controls-touch-only').checked = Boolean(inputPrefs.touchOnlyMode);
  if ($('controls-haptic-feedback')) $('controls-haptic-feedback').checked = inputPrefs.hapticFeedback !== false;
  if ($('controls-bridge-input')) {
    $('controls-bridge-input').checked = !inputPrefs.touchOnlyMode && Boolean(inputPrefs.bridgePhysicalInput);
    $('controls-bridge-input').disabled = Boolean(inputPrefs.touchOnlyMode);
  }
  if ($('controls-virtual-gamepad')) {
    $('controls-virtual-gamepad').checked = inputPrefs.touchOnlyMode || Boolean(inputPrefs.joystickAsAnalogGamepad);
    $('controls-virtual-gamepad').disabled = Boolean(inputPrefs.touchOnlyMode);
  }
  if ($('touch-controls-toggle')) {
    $('touch-controls-toggle').checked = touchControlsEnabled;
    $('touch-controls-toggle').disabled = Boolean(inputPrefs.touchOnlyMode);
  }
  if ($('ctl')) {
    const ctlLocked = Boolean(inputPrefs.touchOnlyMode) || touchControlsBlockedByGamepad();
    $('ctl').disabled = ctlLocked;
    $('ctl').setAttribute('aria-label', inputPrefs.touchOnlyMode ? 'Touch controls stay enabled in touchscreen-only mode' : touchControlsBlockedByGamepad() ? 'Touch controls disabled while a gamepad is connected' : 'Toggle screen touch controls');
  }
  const dzPct = Math.round((inputPrefs.deadzone || 0.18) * 100);
  if ($('controls-deadzone')) $('controls-deadzone').value = String(dzPct);
  if ($('controls-deadzone-val')) $('controls-deadzone-val').textContent = dzPct + '%';
  if ($('touch-preview-box')) $('touch-preview-box').dataset.mode = inputPrefs.movementMode;
  if ($('game-movement-mode')) $('game-movement-mode').value = inputPrefs.movementMode;
  const summary = $('touch-mode-summary');
  if (summary) {
    summary.textContent = inputPrefs.touchOnlyMode
      ? 'Touchscreen-only mode is active. On-screen controls stay enabled; keyboard and controller mappings are turned off.'
      : inputPrefs.movementMode === 'joystick'
        ? 'Joystick Only active: smooth 360° analog thumbstick handles movement (no directional cross buttons).'
        : inputPrefs.movementMode === 'dpad'
          ? 'D-Pad Only active: crisp directional buttons handle movement.'
          : 'Both Analog Joystick and D-Pad are active by default. Drag elements in Arrange Mode during play; layouts save per game.';
  }
}

function highlightSvgAction(action, active) {
  document.querySelectorAll('#hub-gamepad-svg [data-pad-action="' + action + '"]').forEach(el => {
    el.classList.toggle('is-active', active);
  });
  if (action && action.startsWith('l_')) {
    document.querySelector('[data-pad-stick="left"]')?.classList.toggle('is-active', active);
  } else if (action && action.startsWith('r_')) {
    document.querySelector('[data-pad-stick="right"]')?.classList.toggle('is-active', active);
  }
}

function startGamepadVisualizer() {
  if (gamepadLoopId) return;
  const loop = () => {
    const pads = listPhysicalGamepads();
    const pill = $('gamepad-live-pill');
    const pad = pads[controlsPlayer] || pads[0];
    const resolved = CM ? CM.resolvePlayerMapping(controlMappings, controlScope(), controlsSystem === 'default' ? '' : controlsSystem, controlsPlayer) : {};

    // Check which actions are currently triggered by physical keyboard keys
    const keyActiveActions = new Set();
    if (CM && $('tab-controls')?.getAttribute('aria-selected') === 'true') {
      for (const action of CM.ACTIONS) {
        const b = resolved[action.id];
        if (!b) continue;
        [b.key, b.alt].forEach(kName => {
          if (!kName) return;
          const s = CM.keySpec(kName);
          if (s.code && livePressedKeys.has(s.code)) keyActiveActions.add(action.id);
        });
      }
    }

    if (pill) {
      pill.textContent = pad
        ? (pad.id.slice(0, 24) + (pad.buttons.some(b => b.pressed) ? ' · INPUT' : ' · READY'))
        : (keyActiveActions.size ? 'KEYBOARD · ACTIVE' : 'Waiting for input');
    }

    document.querySelectorAll('#hub-gamepad-svg [data-pad-btn]').forEach(el => {
      const idx = el.dataset.padBtn;
      const act = el.dataset.padAction;
      let pressed = act ? keyActiveActions.has(act) : false;
      if (pad && /^\d+$/.test(idx)) pressed = pressed || Boolean(pad.buttons[Number(idx)]?.pressed);
      else if (pad && idx === 'l1') pressed = pressed || Boolean(pad.buttons[4]?.pressed);
      else if (pad && idx === 'r1') pressed = pressed || Boolean(pad.buttons[5]?.pressed);
      el.classList.toggle('is-active', pressed);
    });

    const leftStick = $('pad-stick-left');
    const rightStick = $('pad-stick-right');
    const dz = inputPrefs.deadzone || 0.18;
    if (leftStick) {
      let ax0 = pad && Math.abs(pad.axes[0] || 0) > dz ? pad.axes[0] : 0;
      let ax1 = pad && Math.abs(pad.axes[1] || 0) > dz ? pad.axes[1] : 0;
      if (keyActiveActions.has('l_left')) ax0 -= 1;
      if (keyActiveActions.has('l_right')) ax0 += 1;
      if (keyActiveActions.has('l_up')) ax1 -= 1;
      if (keyActiveActions.has('l_down')) ax1 += 1;
      ax0 = Math.max(-1, Math.min(1, ax0)); ax1 = Math.max(-1, Math.min(1, ax1));
      leftStick.setAttribute('cx', String(158 + ax0 * 10));
      leftStick.setAttribute('cy', String(146 + ax1 * 10));
      document.querySelector('[data-pad-stick="left"]')?.classList.toggle('is-active', Math.abs(ax0) > 0 || Math.abs(ax1) > 0 || keyActiveActions.has('l3'));
    }
    if (rightStick) {
      let ax2 = pad && Math.abs(pad.axes[2] || 0) > dz ? pad.axes[2] : 0;
      let ax3 = pad && Math.abs(pad.axes[3] || 0) > dz ? pad.axes[3] : 0;
      if (keyActiveActions.has('r_left')) ax2 -= 1;
      if (keyActiveActions.has('r_right')) ax2 += 1;
      if (keyActiveActions.has('r_up')) ax3 -= 1;
      if (keyActiveActions.has('r_down')) ax3 += 1;
      ax2 = Math.max(-1, Math.min(1, ax2)); ax3 = Math.max(-1, Math.min(1, ax3));
      rightStick.setAttribute('cx', String(262 + ax2 * 10));
      rightStick.setAttribute('cy', String(146 + ax3 * 10));
      document.querySelector('[data-pad-stick="right"]')?.classList.toggle('is-active', Math.abs(ax2) > 0 || Math.abs(ax3) > 0 || keyActiveActions.has('r3'));
    }

    gamepadLoopId = requestAnimationFrame(loop);
  };
  gamepadLoopId = requestAnimationFrame(loop);
}

window.addEventListener('keydown', e => { livePressedKeys.add(e.code); }, true);
window.addEventListener('keyup', e => { livePressedKeys.delete(e.code); }, true);
window.addEventListener('blur', () => { livePressedKeys.clear(); });

function stopGamepadVisualizer() {
  if (gamepadLoopId) cancelAnimationFrame(gamepadLoopId);
  gamepadLoopId = 0;
}

function setTouchControlsPreference(enabled, applyToCurrent = true) {
  const nextEnabled = inputPrefs.touchOnlyMode || Boolean(enabled);
  touchManuallyShown = nextEnabled;
  touchControlsEnabled = nextEnabled;
  const effective = nextEnabled && !touchControlsBlockedByGamepad();
  if ($('touch-controls-toggle')) $('touch-controls-toggle').checked = touchControlsEnabled;
  if ($('game-touch-controls')) $('game-touch-controls').checked = touchControlsEnabled;
  writeStoredValue('retrotitles-touch-controls', String(touchControlsEnabled));
  writeStoredValue('retrotitles-touch-default-v2', '1');
  setTouchControlsActive(effective);
  if (!applyToCurrent || $('stage').style.display === 'none') return;
  const emulator = activeEmulatorInstance();
  if (emulator) {
    try {
      emulator.changeSettingOption('virtual-gamepad', effective ? 'enabled' : 'disabled');
      emulator.toggleVirtualGamepad?.(effective);
      emulator.saveSettings?.();
    } catch (error) { msg('Could not update touch controls: ' + error.message, false, 'error'); }
    $('fr').contentWindow?.postMessage({ type: 'rt-touch-overlay', enabled: effective }, '*');
    syncGameSettings();
    return;
  }
  if (customControlsAvailable) {
    $('fr').contentWindow?.postMessage(effective ? 'gr-show' : 'gr-hide', '*');
  }
  $('fr').contentWindow?.postMessage({ type: 'rt-touch-overlay', enabled: effective }, '*');
  syncGameSettings();
}

function applyAutoTouchLock() {
  const locked = touchControlsBlockedByGamepad();
  if (locked === padLockedTouch) return;
  padLockedTouch = locked;
  renderControllerStatus();
  if ($('stage').style.display === 'none') {
    syncPlayTouchButton(shouldShowTouchControls());
    return;
  }

  const emulator = activeEmulatorInstance();
  if (locked) {
    setTouchControlsActive(false);
    try {
      emulator?.changeSettingOption('virtual-gamepad', 'disabled');
      emulator?.toggleVirtualGamepad?.(false);
      emulator?.saveSettings?.();
    } catch (error) {}
    $('fr').contentWindow?.postMessage({ type: 'rt-touch-overlay', enabled: false }, '*');
    if (customControlsAvailable) {
      $('fr').contentWindow?.postMessage('gr-hide', '*');
    }
  } else {
    const restore = shouldShowTouchControls();
    setTouchControlsActive(restore);
    if (emulator) {
      try {
        emulator.changeSettingOption('virtual-gamepad', restore ? 'enabled' : 'disabled');
        emulator.toggleVirtualGamepad?.(restore);
        emulator.saveSettings?.();
      } catch (error) {}
      $('fr').contentWindow?.postMessage({ type: 'rt-touch-overlay', enabled: restore }, '*');
    } else {
      if (customControlsAvailable) {
        $('fr').contentWindow?.postMessage(restore ? 'gr-show' : 'gr-hide', '*');
      }
      $('fr').contentWindow?.postMessage({ type: 'rt-touch-overlay', enabled: restore }, '*');
    }
  }
  syncGameSettings();
}

$('controls-auto-touch-off').checked = autoTouchOff;
$('controls-auto-touch-off').addEventListener('change', () => {
  autoTouchOff = $('controls-auto-touch-off').checked;
  writeStoredValue('retrotitles-auto-touch-off', String(autoTouchOff));
  applyAutoTouchLock();
});
$('controls-touch-only')?.addEventListener('change', () => {
  if (!CM) return;
  inputPrefs = CM.savePrefs({ touchOnlyMode: $('controls-touch-only').checked });
  syncMovementModeUI();
  if (inputPrefs.touchOnlyMode) setTouchControlsPreference(true);
  applyAutoTouchLock();
  broadcastLiveControls();
  syncGameSettings();
});

function renderControllerStatus() {
  const status = $('controller-status'), gamepads = $('gamepad-mapping-list');
  try {
    const connected = listPhysicalGamepads();
    status.textContent = connected.length
      ? connected.map(g => g.id || 'Connected controller').join(', ') + ' connected.' + (autoTouchOff ? ' On-screen touch controls auto-hidden.' : ' Press buttons or sticks to test.')
      : 'Connect a USB/Bluetooth controller or press mapped keyboard keys to test live inputs. Click any SVG control to bind.';
    const modeLabel = inputPrefs.movementMode === 'joystick' ? 'Joystick Only' : inputPrefs.movementMode === 'dpad' ? 'D-Pad Only' : 'Joystick + D-Pad (Default)';
    gamepads.textContent = 'Movement: ' + modeLabel + (inputPrefs.mirrorStickAndDpad ? ' · Mirror Stick ↔ D-Pad ON' : '') + ' · Active Port: Player ' + (controlsPlayer + 1);
  } catch (error) {
    status.textContent = 'Controller status unavailable: ' + error.message;
  }
}

function captureGamepadInput(onCapture, onCancel) {
  const standardPadBtns = {
    0: 'BUTTON_1', 1: 'BUTTON_2', 2: 'BUTTON_3', 3: 'BUTTON_4',
    4: 'LEFT_TOP_SHOULDER', 5: 'RIGHT_TOP_SHOULDER',
    6: 'LEFT_BOTTOM_SHOULDER', 7: 'RIGHT_BOTTOM_SHOULDER',
    8: 'SELECT', 9: 'START', 10: 'LEFT_STICK', 11: 'RIGHT_STICK',
    12: 'DPAD_UP', 13: 'DPAD_DOWN', 14: 'DPAD_LEFT', 15: 'DPAD_RIGHT'
  };
  const axisMap = [
    ['LEFT_STICK_X:-1', 'LEFT_STICK_X:+1'],
    ['LEFT_STICK_Y:-1', 'LEFT_STICK_Y:+1'],
    ['RIGHT_STICK_X:-1', 'RIGHT_STICK_X:+1'],
    ['RIGHT_STICK_Y:-1', 'RIGHT_STICK_Y:+1']
  ];
  let raf = 0;
  const cleanup = () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onEsc, true);
  };
  const onEsc = ev => {
    if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); cleanup(); onCancel(); }
  };
  window.addEventListener('keydown', onEsc, true);
  const startAt = performance.now();
  const poll = () => {
    if (performance.now() - startAt > 8000) { cleanup(); onCancel(); return; }
    const pads = listPhysicalGamepads();
    const pad = pads[controlsPlayer] || pads[0];
    if (pad) {
      for (let i = 0; i < pad.buttons.length; i++) {
        if (pad.buttons[i]?.pressed) {
          cleanup();
          onCapture(standardPadBtns[i] || String(i));
          return;
        }
      }
      for (let a = 0; a < Math.min(4, pad.axes.length); a++) {
        const v = pad.axes[a];
        if (v < -0.65) { cleanup(); onCapture(axisMap[a][0]); return; }
        if (v > 0.65) { cleanup(); onCapture(axisMap[a][1]); return; }
      }
    }
    raf = requestAnimationFrame(poll);
  };
  raf = requestAnimationFrame(poll);
}

function renderKeyboardMappings() {
  if (!CM) return;
  const systemSelect = $('controls-system'), profileSelect = $('controls-profile'), playerSelect = $('controls-player');
  const scope = controlScope(), storageScope = fullControlScopeKey();
  const resolved = CM.resolvePlayerMapping(controlMappings, scope, controlsSystem === 'default' ? '' : controlsSystem, controlsPlayer);
  const container = $('keyboard-mapping-list');

  if (systemSelect) { systemSelect.value = controlsSystem; systemSelect.disabled = Boolean(controlsRecord); }
  if (playerSelect) playerSelect.value = String(controlsPlayer);
  $('controls-scope-note').textContent = controlsRecord
    ? 'Per-game profile for ' + (controlsRecord.name || controlsRecord.path) + ' (Player ' + (controlsPlayer + 1) + ').'
    : 'Player ' + (controlsPlayer + 1) + ' — Click Primary or Alt to capture any key, or Pad to capture a controller button/axis.';

  const matchingPreset = Object.entries(CM.PRESETS).find(([, preset]) =>
    CM.ACTIONS.filter(a => preset.bindings[a.id]).every(a => (resolved[a.id]?.key || '') === (preset.bindings[a.id]?.key || ''))
  );
  if (profileSelect) profileSelect.value = matchingPreset && ['default', 'classic', 'action_rpg'].includes(matchingPreset[0]) ? matchingPreset[0] : 'custom';

  // Count key conflicts across visible actions
  const keyUsageCount = {};
  for (const action of CM.ACTIONS) {
    const k = resolved[action.id]?.key;
    if (k) keyUsageCount[k] = (keyUsageCount[k] || 0) + 1;
  }

  const visibleActions = controlsCategory === 'all' ? CM.ACTIONS : CM.ACTIONS.filter(a => a.category === controlsCategory);

  container.replaceChildren(...visibleActions.map(action => {
    const entry = resolved[action.id] || CM.defaultBindingFor(action.id, controlsPlayer);
    const hasConflict = Boolean(entry.key && keyUsageCount[entry.key] > 1);
    const row = document.createElement('div');
    row.className = 'lp-mapping-row' + (hasConflict ? ' has-conflict' : '');
    row.dataset.actionRow = action.id;
    row.addEventListener('mouseenter', () => highlightSvgAction(action.id, true));
    row.addEventListener('mouseleave', () => highlightSvgAction(action.id, false));

    const labelWrap = document.createElement('div');
    labelWrap.className = 'hub-map-label';
    const tag = document.createElement('span');
    tag.className = 'hub-map-tag';
    tag.textContent = action.short;
    const title = document.createElement('span');
    title.textContent = action.label;
    labelWrap.append(tag, title);

    const controlsWrap = document.createElement('div');
    controlsWrap.className = 'hub-mapping-inputs';

    const saveBinding = patch => {
      if (!isSafeObjKey(storageScope)) return;
      const currentScope = Object.prototype.hasOwnProperty.call(controlMappings, storageScope) ? cleanPlainObject(controlMappings[storageScope]) : {};
      const nextEntry = { ...entry, ...patch };
      controlMappings[storageScope] = { ...currentScope, [action.id]: nextEntry };
      if (writeStoredValue('retrotitles-control-mappings', JSON.stringify(controlMappings))) {
        renderKeyboardMappings();
        broadcastLiveControls();
        msg('Updated ' + action.label + ' for Player ' + (controlsPlayer + 1) + '.');
      }
    };

    // Primary Key Capture
    const keySpecInfo = CM.keySpec(entry.key);
    const primaryBtn = document.createElement('button');
    primaryBtn.type = 'button';
    primaryBtn.className = 'hub-key-capture' + (!entry.key ? ' is-unbound' : '');
    primaryBtn.textContent = keySpecInfo.label || 'Unbound';
    primaryBtn.title = 'Primary key — click and press any key (Esc to cancel)';
    primaryBtn.dataset.capturePrimary = action.id;
    primaryBtn.addEventListener('click', () => {
      if (primaryBtn.classList.contains('is-listening')) return;
      primaryBtn.classList.add('is-listening');
      primaryBtn.textContent = 'Press key…';
      highlightSvgAction(action.id, true);
      const cleanup = () => {
        primaryBtn.classList.remove('is-listening');
        highlightSvgAction(action.id, false);
        window.removeEventListener('keydown', onKey, true);
        window.removeEventListener('blur', onBlur);
      };
      const onBlur = () => { primaryBtn.textContent = keySpecInfo.label || 'Unbound'; cleanup(); };
      const onKey = ev => {
        ev.preventDefault(); ev.stopPropagation();
        if (ev.key === 'Escape') { primaryBtn.textContent = keySpecInfo.label || 'Unbound'; cleanup(); return; }
        const mapped = CM.normalizeCapturedKey(ev);
        cleanup();
        if (mapped) saveBinding({ key: mapped });
        else { primaryBtn.textContent = keySpecInfo.label || 'Unbound'; msg('Unrecognized key.', false, 'warn'); }
      };
      window.addEventListener('keydown', onKey, true);
      window.addEventListener('blur', onBlur);
    });

    // Alt Key Capture
    const altSpecInfo = CM.keySpec(entry.alt);
    const altBtn = document.createElement('button');
    altBtn.type = 'button';
    altBtn.className = 'hub-key-capture is-alt' + (!entry.alt ? ' is-unbound' : '');
    altBtn.textContent = entry.alt ? 'Alt: ' + altSpecInfo.label : '+ Alt';
    altBtn.title = 'Secondary / Alt key — click and press any key';
    altBtn.addEventListener('click', () => {
      if (altBtn.classList.contains('is-listening')) return;
      altBtn.classList.add('is-listening');
      altBtn.textContent = 'Press alt…';
      const cleanup = () => {
        altBtn.classList.remove('is-listening');
        window.removeEventListener('keydown', onKey, true);
        window.removeEventListener('blur', onBlur);
      };
      const onBlur = () => { altBtn.textContent = entry.alt ? 'Alt: ' + altSpecInfo.label : '+ Alt'; cleanup(); };
      const onKey = ev => {
        ev.preventDefault(); ev.stopPropagation();
        if (ev.key === 'Escape') { altBtn.textContent = entry.alt ? 'Alt: ' + altSpecInfo.label : '+ Alt'; cleanup(); return; }
        const mapped = CM.normalizeCapturedKey(ev);
        cleanup();
        if (mapped) saveBinding({ alt: mapped });
      };
      window.addEventListener('keydown', onKey, true);
      window.addEventListener('blur', onBlur);
    });

    // Gamepad Capture
    const padBtn = document.createElement('button');
    padBtn.type = 'button';
    padBtn.className = 'hub-key-capture is-pad' + (!entry.pad ? ' is-unbound' : '');
    padBtn.textContent = entry.pad ? CM.padLabel(entry.pad) : '+ Pad';
    padBtn.title = 'Gamepad button or stick axis — click and press on controller';
    padBtn.addEventListener('click', () => {
      if (padBtn.classList.contains('is-listening')) return;
      padBtn.classList.add('is-listening');
      padBtn.textContent = 'Press pad…';
      captureGamepadInput(
        val => { padBtn.classList.remove('is-listening'); saveBinding({ pad: val }); },
        () => { padBtn.classList.remove('is-listening'); padBtn.textContent = entry.pad ? CM.padLabel(entry.pad) : '+ Pad'; }
      );
    });

    // Quick Dropdown Fallback for Primary Key
    const select = document.createElement('select');
    select.setAttribute('aria-label', action.label + ' key dropdown');
    CM.KEY_OPTIONS.forEach(k => select.add(new Option(CM.keySpec(k).label || 'Unbound', k)));
    select.value = CM.KEY_OPTIONS.includes(entry.key) ? entry.key : '';
    select.addEventListener('change', () => saveBinding({ key: select.value }));

    // Clear / Reset Row buttons
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button'; clearBtn.className = 'hub-key-clear'; clearBtn.textContent = '×'; clearBtn.title = 'Unbind action';
    clearBtn.addEventListener('click', () => saveBinding({ key: '', alt: '', pad: '' }));

    const rowResetBtn = document.createElement('button');
    rowResetBtn.type = 'button'; rowResetBtn.className = 'hub-key-row-reset'; rowResetBtn.textContent = '↺'; rowResetBtn.title = 'Reset to default';
    rowResetBtn.addEventListener('click', () => saveBinding(CM.defaultBindingFor(action.id, controlsPlayer)));

    controlsWrap.append(primaryBtn, altBtn, padBtn, select, clearBtn, rowResetBtn);
    row.append(labelWrap, controlsWrap);
    return row;
  }));
  syncMovementModeUI();
  renderControllerStatus();
}

// Clickable SVG buttons & sticks jump directly to capturing that action
document.querySelectorAll('#hub-gamepad-svg .pad-interactive').forEach(el => {
  el.addEventListener('click', () => {
    const actionId = el.dataset.padAction;
    if (!actionId) return;
    if (controlsCategory !== 'all') {
      controlsCategory = 'all';
      document.querySelectorAll('[data-map-cat]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mapCat === 'all')));
      renderKeyboardMappings();
    }
    const targetBtn = document.querySelector('[data-capture-primary="' + actionId + '"]');
    if (targetBtn) {
      targetBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
      targetBtn.click();
    }
  });
});

document.querySelectorAll('[data-movement-mode]').forEach(btn => {
  btn.addEventListener('click', () => {
    if (!CM) return;
    inputPrefs = CM.savePrefs({ movementMode: btn.dataset.movementMode });
    syncMovementModeUI();
    renderControllerStatus();
    broadcastLiveControls();
    msg('Movement mode: ' + btn.textContent.trim() + '.');
  });
});
$('controls-mirror-stick')?.addEventListener('change', () => {
  if (!CM) return;
  inputPrefs = CM.savePrefs({ mirrorStickAndDpad: $('controls-mirror-stick').checked });
  renderControllerStatus();
  broadcastLiveControls();
});
$('controls-bridge-input')?.addEventListener('change', () => {
  if (!CM) return;
  inputPrefs = CM.savePrefs({ bridgePhysicalInput: $('controls-bridge-input').checked });
  broadcastLiveControls();
});
$('controls-virtual-gamepad')?.addEventListener('change', () => {
  if (!CM) return;
  inputPrefs = CM.savePrefs({ joystickAsAnalogGamepad: $('controls-virtual-gamepad').checked });
  broadcastLiveControls();
});
$('controls-haptic-feedback')?.addEventListener('change', () => {
  if (!CM) return;
  inputPrefs = CM.savePrefs({ hapticFeedback: $('controls-haptic-feedback').checked });
  broadcastLiveControls();
});
$('controls-deadzone')?.addEventListener('input', () => {
  if (!CM) return;
  const val = Number($('controls-deadzone').value) / 100;
  inputPrefs = CM.savePrefs({ deadzone: val });
  $('controls-deadzone-val').textContent = Math.round(val * 100) + '%';
  broadcastLiveControls();
});

document.querySelectorAll('[data-map-cat]').forEach(btn => {
  btn.addEventListener('click', () => {
    controlsCategory = btn.dataset.mapCat || 'all';
    document.querySelectorAll('[data-map-cat]').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
    renderKeyboardMappings();
  });
});

$('controls-system').add(new Option('Global Default (All Systems & Browser)', 'default'));
Array.from($('core-select').options).filter(option => option.value).forEach(option => $('controls-system').add(new Option(option.textContent, option.value)));
$('controls-system').addEventListener('change', () => { controlsSystem = $('controls-system').value || 'default'; controlsRecord = null; renderKeyboardMappings(); });
$('controls-player')?.addEventListener('change', () => { controlsPlayer = Number($('controls-player').value) || 0; renderKeyboardMappings(); });

$('controls-profile').addEventListener('change', () => {
  if (!CM) return;
  const preset = CM.PRESETS[$('controls-profile').value]; if (!preset) return;
  const storageScope = fullControlScopeKey();
  const next = {};
  CM.ACTIONS.forEach(a => {
    const p = preset.bindings[a.id];
    next[a.id] = p ? { key: p.key || '', alt: p.alt || '', pad: p.pad || a.defaultPad } : CM.defaultBindingFor(a.id, controlsPlayer);
  });
  controlMappings[storageScope] = next;
  if (writeStoredValue('retrotitles-control-mappings', JSON.stringify(controlMappings))) {
    renderKeyboardMappings();
    broadcastLiveControls();
    msg('Applied ' + $('controls-profile').selectedOptions[0].textContent + ' preset.');
  }
});

$('controls-reset').addEventListener('click', () => {
  if (!CM) return;
  const storageScope = fullControlScopeKey();
  if (controlsSystem === 'default' && !controlsRecord && controlsPlayer === 0) {
    delete controlMappings.default;
  } else {
    delete controlMappings[storageScope];
  }
  if (writeStoredValue('retrotitles-control-mappings', JSON.stringify(controlMappings))) {
    renderKeyboardMappings();
    broadcastLiveControls();
    msg('Reset Player ' + (controlsPlayer + 1) + ' bindings to default.');
  }
});

$('controls-export-json')?.addEventListener('click', () => {
  const payload = { version: 2, prefs: inputPrefs, mappings: controlMappings, touchLayouts: controlLayouts };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  window.__retrotitlesDownloadBlob(blob, 'retrotitles-keymap.json');
  msg('Exported keymap profile JSON.');
});
$('controls-import-json-btn')?.addEventListener('click', () => $('controls-import-json')?.click());
$('controls-import-json')?.addEventListener('change', async e => {
  const file = e.target.files?.[0]; e.target.value = '';
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid keymap file.');
    if (parsed.mappings && typeof parsed.mappings === 'object' && !Array.isArray(parsed.mappings)) {
      const cleanMappings = {};
      for (const [scopeKey, scopeVal] of Object.entries(parsed.mappings)) {
        if (!isSafeObjKey(scopeKey) || !scopeVal || typeof scopeVal !== 'object' || Array.isArray(scopeVal)) continue;
        const cleanScope = {};
        for (const [actionId, entry] of Object.entries(scopeVal)) {
          if (!isSafeObjKey(actionId)) continue;
          if (typeof entry === 'string') cleanScope[actionId] = entry.slice(0, 32);
          else if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
            cleanScope[actionId] = {
              key: typeof entry.key === 'string' ? entry.key.slice(0, 32) : '',
              alt: typeof entry.alt === 'string' ? entry.alt.slice(0, 32) : '',
              pad: typeof entry.pad === 'string' ? entry.pad.slice(0, 32) : ''
            };
          }
        }
        cleanMappings[scopeKey] = cleanScope;
      }
      controlMappings = cleanMappings;
      writeStoredValue('retrotitles-control-mappings', JSON.stringify(controlMappings));
    }
    if (parsed.prefs && typeof parsed.prefs === 'object' && !Array.isArray(parsed.prefs) && CM) {
      inputPrefs = CM.savePrefs(parsed.prefs);
    }
    if (parsed.touchLayouts && typeof parsed.touchLayouts === 'object' && !Array.isArray(parsed.touchLayouts)) {
      const cleanLayouts = {};
      for (const [scopeKey, layoutVal] of Object.entries(parsed.touchLayouts)) {
        if (!isSafeObjKey(scopeKey) || !layoutVal || typeof layoutVal !== 'object' || Array.isArray(layoutVal)) continue;
        const safeLayout = {};
        for (const key of ['stick', 'pad', 'a', 'b', 'x', 'y', 'l1', 'r1', 'select', 'start']) {
          const pos = layoutVal[key];
          if (!pos || !Number.isFinite(Number(pos.x)) || !Number.isFinite(Number(pos.y))) continue;
          safeLayout[key] = { x: Math.max(4, Math.min(96, Number(pos.x))), y: Math.max(6, Math.min(94, Number(pos.y))) };
        }
        cleanLayouts[scopeKey] = safeLayout;
      }
      controlLayouts = cleanLayouts;
      writeStoredValue('retrotitles-touch-layouts', JSON.stringify(controlLayouts));
    }
    renderKeyboardMappings();
    broadcastLiveControls();
    msg('Imported control profile from ' + file.name + '.');
  } catch (err) {
    msg('Could not import keymap JSON: ' + err.message, false, 'error');
  }
});

$('touch-controls-toggle').checked = touchControlsEnabled;
$('touch-controls-toggle').addEventListener('change', () => setTouchControlsPreference($('touch-controls-toggle').checked));
let lastPadPollState = anyGamepad();
const syncGamepadConnectionState = () => {
  const connectedNow = anyGamepad();
  if (connectedNow !== lastPadPollState || touchControlsBlockedByGamepad() !== padLockedTouch) {
    lastPadPollState = connectedNow;
    renderControllerStatus();
    applyAutoTouchLock();
  }
};
window.addEventListener('gamepadconnected', () => { lastPadPollState = anyGamepad(); renderControllerStatus(); applyAutoTouchLock(); });
window.addEventListener('gamepaddisconnected', () => { lastPadPollState = anyGamepad(); renderControllerStatus(); applyAutoTouchLock(); });
setInterval(() => { if (!document.hidden) syncGamepadConnectionState(); }, 300);
window.__retrotitlesOpenControls = record => { controlsRecord = record; controlsSystem = record.system || 'default'; renderKeyboardMappings(); activateTab('controls'); };
syncMovementModeUI();
renderKeyboardMappings();

/* ==================== UPSCALER & AUTO-HDR DRAWER WIRING ==================== */
function formatSystemName(system) {
  if (!system) return '';
  if (system === 'html5' || system === 'browser') return 'HTML5 / Browser';
  const opt = Array.from($('core-select')?.options || []).find(o => o.value === system);
  return opt?.textContent || system.toUpperCase();
}

function syncUpscalerUI() {
  const up = window.__retrotitlesUpscaler;
  if (!up) return;
  const cfg = up.getConfig();
  if ($('up-pipeline')) $('up-pipeline').value = cfg.pipeline;
  if ($('up-shader')) $('up-shader').value = cfg.shader;
  if ($('up-fps-boost')) $('up-fps-boost').checked = Boolean(cfg.fpsBoost);
  if ($('up-smooth-strength')) {
    const s = Number(cfg.smoothStrength ?? 65);
    $('up-smooth-strength').value = String(s);
    $('up-smooth-strength').disabled = !cfg.fpsBoost;
    if ($('up-smooth-strength-val')) $('up-smooth-strength-val').textContent = s + '%';
  }
  if ($('up-dpr-cap')) $('up-dpr-cap').value = cfg.dprCap || 'native';
  if ($('up-perf-hud')) $('up-perf-hud').value = cfg.perfHudMode || 'compact';
  if ($('game-perf-hud')) $('game-perf-hud').value = cfg.perfHudMode || 'compact';
  if ($('up-auto-system-presets')) $('up-auto-system-presets').checked = cfg.autoSystemPresets !== false;
  if ($('up-hdr-mode')) $('up-hdr-mode').value = cfg.hdrMode;
  if ($('up-hdr-peak')) { $('up-hdr-peak').value = String(cfg.hdrPeak); $('up-hdr-peak-val').textContent = cfg.hdrPeak + '%'; }
  if ($('up-sharpness')) { $('up-sharpness').value = String(cfg.sharpness); $('up-sharpness-val').textContent = cfg.sharpness + '%'; }
  if ($('up-vibrance')) { $('up-vibrance').value = String(cfg.vibrance); $('up-vibrance-val').textContent = cfg.vibrance + '%'; }
  if ($('up-scanlines')) { $('up-scanlines').value = String(cfg.scanlines); $('up-scanlines-val').textContent = cfg.scanlines + '%'; }
  if ($('up-contrast')) { $('up-contrast').value = String(cfg.contrast); $('up-contrast-val').textContent = cfg.contrast + '%'; }
  const info = up.getSystemProfileInfo?.();
  if ($('up-system-profile') && info) {
    const sysName = info.system ? formatSystemName(info.system) : '';
    $('up-system-profile').textContent = !info.system
      ? 'Global preset'
      : info.source === 'saved'
        ? sysName + ' · Saved preset'
        : info.source === 'recommended'
          ? sysName + ' · Auto preset'
          : sysName + ' · Global';
  }
  if ($('up-system-reset') && info) {
    $('up-system-reset').hidden = !(info.system && info.source === 'saved');
  }
  document.querySelectorAll('[data-upscale-preset]').forEach(btn => {
    btn.setAttribute('aria-pressed', String(btn.dataset.upscalePreset === cfg.preset));
  });
}

$('upscaler-drawer-toggle')?.addEventListener('click', () => {
  const drawer = $('upscaler-drawer');
  const nextHidden = !drawer.hidden;
  drawer.hidden = nextHidden;
  $('upscaler-drawer-toggle').setAttribute('aria-expanded', String(!nextHidden));
});

document.querySelectorAll('[data-upscale-preset]').forEach(btn => {
  btn.addEventListener('click', () => {
    window.__retrotitlesUpscaler?.updateConfig({ preset: btn.dataset.upscalePreset });
    syncUpscalerUI();
  });
});

$('up-system-reset')?.addEventListener('click', () => {
  window.__retrotitlesUpscaler?.resetSystemPreset();
  syncUpscalerUI();
});

[
  ['up-pipeline', 'pipeline', 'value'],
  ['up-shader', 'shader', 'value'],
  ['up-hdr-mode', 'hdrMode', 'value'],
  ['up-hdr-peak', 'hdrPeak', 'number'],
  ['up-sharpness', 'sharpness', 'number'],
  ['up-vibrance', 'vibrance', 'number'],
  ['up-scanlines', 'scanlines', 'number'],
  ['up-contrast', 'contrast', 'number'],
  ['up-smooth-strength', 'smoothStrength', 'number'],
  ['up-dpr-cap', 'dprCap', 'value'],
  ['up-perf-hud', 'perfHudMode', 'value']
].forEach(([id, key, type]) => {
  const el = $(id);
  if (!el) return;
  const evtName = el.tagName === 'SELECT' ? 'change' : 'input';
  el.addEventListener(evtName, event => {
    const val = type === 'number' ? Number(event.target.value) : event.target.value;
    window.__retrotitlesUpscaler?.updateConfig({ [key]: val });
    syncUpscalerUI();
  });
});

$('up-fps-boost')?.addEventListener('change', event => {
  window.__retrotitlesUpscaler?.updateConfig({ fpsBoost: event.target.checked });
  syncUpscalerUI();
});

$('up-auto-system-presets')?.addEventListener('change', event => {
  window.__retrotitlesUpscaler?.updateConfig({ autoSystemPresets: event.target.checked });
  syncUpscalerUI();
});

syncUpscalerUI();
window.__retrotitlesUpscaler?.onTelemetry(t => {
  const badge = $('stage-telemetry-badge');
  const hud = $('perf-hud');
  const stageHidden = $('stage').style.display === 'none';
  if (stageHidden) {
    if (badge) badge.textContent = 'Standby';
    if (hud) hud.hidden = true;
    return;
  }
  const hudMode = t.perfHudMode || window.__retrotitlesUpscaler?.getConfig?.().perfHudMode || 'compact';
  if (hud) {
    if (hudMode === 'off') {
      hud.hidden = true;
    } else {
      hud.hidden = false;
      hud.dataset.mode = hudMode === 'detailed' ? 'detailed' : 'compact';
      const hz = Number(t.displayHz) || 60;
      const fps = Number(t.fps || 0);
      const ft = Number(t.frameTimeMs || 0);
      const maxFt = Number(t.maxFrameTimeMs || ft);
      const gameFps = Number(t.gameFps || 0);
      const low1 = Number(t.onePercentLowFps || 0);
      const drops = Number(t.droppedFrames || 0);
      const passMs = Number(t.shaderPassMs || 0);
      const targetFt = 1000 / hz;
      if ($('perf-hud-fps')) $('perf-hud-fps').textContent = fps > 0 ? String(fps) : '--';
      if ($('perf-hud-ft')) $('perf-hud-ft').textContent = ft > 0 ? ft.toFixed(1) : '--.-';
      if ($('perf-hud-hz')) $('perf-hud-hz').textContent = hz + 'Hz';
      const hasGameFps = gameFps > 0 && Math.abs(gameFps - fps) > 2;
      if ($('perf-hud-game-wrap')) $('perf-hud-game-wrap').hidden = !hasGameFps;
      if ($('perf-hud-game-sep')) $('perf-hud-game-sep').hidden = !hasGameFps;
      if ($('perf-hud-game') && hasGameFps) $('perf-hud-game').textContent = String(gameFps);
      const isDetailed = hudMode === 'detailed';
      if ($('perf-hud-detail')) $('perf-hud-detail').hidden = !isDetailed;
      if (isDetailed) {
        if ($('perf-hud-low1')) $('perf-hud-low1').textContent = low1 > 0 ? String(low1) : '--';
        if ($('perf-hud-drops')) $('perf-hud-drops').textContent = String(drops);
        if ($('perf-hud-pass')) $('perf-hud-pass').textContent = t.mode === 'webgl2' ? passMs.toFixed(2) + 'ms' : '--';
      }
      const tier = (fps > 0 && (fps < hz * 0.72 || maxFt > targetFt * 2.1))
        ? 'drop'
        : (fps > 0 && (fps < hz * 0.90 || maxFt > targetFt * 1.45))
          ? 'warn'
          : 'ok';
      hud.dataset.tier = tier;
    }
  }
  if (!badge) return;
  const dims = t.sourceWidth && t.outputWidth ? `${t.sourceWidth}×${t.sourceHeight} → ${t.outputWidth}×${t.outputHeight} (${t.scale})` : '';
  const cs = t.colorSpace === 'display-p3' ? ' · P3' : '';
  const fpsText = t.fps ? `${t.fps} FPS` : '';
  badge.textContent = [t.status, fpsText, dims].filter(Boolean).join(' · ') + cs;
});

/* ==================== SETUP & RUNTIMES PANEL ==================== */
async function refreshSetupPanel() {
  const setup = window.__retrotitlesSetup;
  if (!setup) return;
  const env = await setup.inspectEnvironment();

  const envGrid = $('setup-env-grid');
  if (envGrid) {
    const cards = [
      { label: 'THREADS & ISOLATION', title: env.crossOriginIsolated ? 'COOP/COEP Active' : 'Single-Thread Mode', detail: env.sharedArrayBuffer ? 'SharedArrayBuffer ready for PSP & DOS' : 'Fallback cores used', ok: env.crossOriginIsolated },
      { label: 'HOST GPU COMPOSITOR', title: env.webgl2 ? 'WebGL2 Hardware Ready' : 'SVG/CSS Fallback', detail: env.displayP3 ? 'Display-P3 Wide Color Gamut active' : 'Standard sRGB gamut active', ok: env.webgl2 },
      { label: 'LOCAL CORES ON DISK', title: env.localEmulatorJS ? 'Local Runtimes Verified' : 'CDN Automatic Mode', detail: `EJS: ${env.localEmulatorJS ? 'OK' : 'CDN'} · Ruffle: ${env.localRuffle ? 'OK' : 'CDN'} · Py: ${env.localPyodide ? 'OK' : 'CDN'} · Live2D: ${env.localLive2D ? 'OK' : 'CDN'} · v86: ${env.localV86 ? 'OK' : 'CDN'}`, ok: env.localEmulatorJS },
      { label: 'OFFLINE CACHE & BIOS', title: `${env.cachedRuntimeCount} cached · ${env.biosCount} BIOS`, detail: 'Stored privately in browser storage', ok: env.cachedRuntimeCount > 0 || env.biosCount > 0 }
    ];
    envGrid.replaceChildren(...cards.map(card => {
      const box = document.createElement('div');
      box.className = 'hub-env-card';
      const top = document.createElement('div');
      top.className = 'hub-env-card-top';
      const lbl = document.createElement('span'); lbl.textContent = card.label;
      const indicator = document.createElement('span');
      indicator.className = card.ok ? 'hub-env-ok' : 'hub-env-warn';
      indicator.textContent = card.ok ? 'READY' : 'INFO';
      top.append(lbl, indicator);
      const heading = document.createElement('strong'); heading.textContent = card.title;
      const desc = document.createElement('span'); desc.className = 'hub-dim'; desc.style.fontSize = '12px'; desc.textContent = card.detail;
      box.append(top, heading, desc);
      return box;
    }));
  }

  const packsEl = $('setup-packs-list');
  if (packsEl) {
    packsEl.replaceChildren(...Object.entries(setup.PACKS).map(([key, pack]) => {
      const row = document.createElement('div');
      row.className = 'hub-pack-row';
      const info = document.createElement('div'); info.className = 'hub-pack-info';
      const strong = document.createElement('strong'); strong.textContent = pack.label;
      const count = document.createElement('span'); count.textContent = pack.files.length + ' local runtime packages';
      info.append(strong, count);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'lp-button';
      btn.textContent = 'Pre-Cache Offline';
      btn.onclick = () => runPackCache([key]);
      row.append(info, btn);
      return row;
    }));
  }

  const biosListEl = $('setup-bios-list');
  if (biosListEl) {
    if (!env.biosList.length) {
      const li = document.createElement('li');
      li.className = 'lp-library-empty';
      li.textContent = 'No BIOS files saved yet. Upload firmware above or when prompted on launch.';
      biosListEl.replaceChildren(li);
    } else {
      biosListEl.replaceChildren(...env.biosList.map(rec => {
        const li = document.createElement('li');
        li.className = 'lp-library-row';
        const info = document.createElement('div'); info.className = 'lp-file-name';
        const t = document.createElement('span'); t.className = 'lp-file-title'; t.textContent = rec.name;
        const m = document.createElement('span'); m.className = 'lp-save-size'; m.textContent = rec.system.toUpperCase() + ' · ' + sizeLabel(rec.size);
        info.append(t, m);
        const del = document.createElement('button');
        del.type = 'button'; del.className = 'lp-button'; del.textContent = 'Remove';
        del.onclick = async () => {
          await setup.removeBios(rec.system);
          const prev = uploadedBios.get(rec.system);
          if (prev) { URL.revokeObjectURL(prev); uploadedBios.delete(rec.system); }
          refreshSetupPanel();
        };
        li.append(info, del);
        return li;
      }));
    }
  }
}

async function runPackCache(packKeys) {
  const setup = window.__retrotitlesSetup;
  if (!setup) return;
  const wrap = $('setup-progress-wrap'), bar = $('setup-progress-bar'), text = $('setup-progress-text'), pct = $('setup-progress-pct');
  wrap.hidden = false;
  let totalCached = 0;
  try {
    for (const key of packKeys) {
      const res = await setup.cachePack(key, ({ done, total, current }) => {
        const p = total ? Math.round((done / total) * 100) : 0;
        bar.value = p;
        pct.textContent = p + '%';
        text.textContent = 'Caching ' + current.split('/').pop() + '…';
      });
      totalCached += res.cached;
    }
    text.textContent = 'Cached ' + totalCached + ' runtime files for offline play.';
    bar.value = 100; pct.textContent = '100%';
    $('local-runtime').checked = true;
    $('runtime-note').hidden = false;
    writeStoredValue('retrotitles-local-runtimes', 'true');
    msg('Offline runtime setup complete (' + totalCached + ' assets cached).');
    await refreshSetupPanel();
  } catch (err) {
    text.textContent = 'Cache error: ' + err.message;
    msg('Could not cache runtimes: ' + err.message, false, 'error');
  }
}

$('setup-rescan')?.addEventListener('click', () => refreshSetupPanel());
$('setup-auto-all')?.addEventListener('click', () => runPackCache(['essentials', 'classics']));

/* ==================== SAVE & FILE MANAGERS ==================== */
window.__retrotitlesSaveManager({ $, msg, sizeLabel, getTitleName: () => name });
window.__retrotitlesFileManager({
  $, msg, sizeLabel,
  openFile: (file, record, systemOverride) => load(file, { ingested: true, source: 'library', record, systemOverride }),
  openFolder: (files, paths, record) => loadFolder(files, paths, 0, { record }),
  isLaunchingKey: key => Boolean(activeLaunchKey && activeLaunchKey === key),
  onLaunchStart: ({ key, title, meta }) => {
    activeLaunchKey = key;
    setPlayLoading(true, { title, meta, status: 'Reading local file from device storage…' });
    msg('Loading ' + title + '…', true);
  },
  onLaunchEnd: key => {
    if (!key || activeLaunchKey === key) activeLaunchKey = null;
    if ($('stage').style.display === 'none') setPlayLoading(false);
  },
  onLaunchFocus: () => {
    activateTab('play');
  },
  extractArchive: async file => {
    const extension = file.name.split('.').pop().toLowerCase();
    if (extension === 'zip') return zipEntries(file);
    if (extension === 'rar') {
      if (file.size >= STREAM_THRESHOLD && !window.confirm('RAR extraction needs the whole archive in browser memory. Continue?')) return [];
      return extractRarEntries(await readFileBuffer(file, loadSequence, 'Reading RAR archive'), loadSequence);
    }
    if (extension === '7z') {
      if (file.size >= STREAM_THRESHOLD && !window.confirm('7z extraction needs the whole archive in browser memory. Continue?')) return [];
      return extract7zEntries(await readFileBuffer(file, loadSequence, 'Reading 7z archive'));
    }
    return [];
  }
});

async function clearAllLocalData() {
  if (!window.confirm('Delete indexed game files, BIOS vault, saves, settings, and cached runtime data? Files on your computer will not be deleted.')) return;
  const button = $('delete-all-data'), status = $('delete-all-status');
  button.disabled = true; status.textContent = 'Clearing local data…';
  try {
    if (!$('load-cancel').hidden) cancelCurrentLoad();
    const frame = $('fr');
    const unloaded = new Promise(resolve => {
      let timer;
      const finish = () => { clearTimeout(timer); frame.removeEventListener('load', finish); resolve(); };
      frame.addEventListener('load', finish, { once: true }); timer = setTimeout(finish, 1500);
    });
    cleanupGame(); await unloaded;
    await window.__retrotitlesClearIndexedFiles?.();
    await window.__retrotitlesClearEmulatorStorage?.();
    await window.__retrotitlesClearRuntimeCache?.();
    await window.__retrotitlesSetup?.clearBiosVault?.();
    const preferenceKeys = [];
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (key && (key.startsWith('retrotitles-') || key === 'gr-keys' || key === 'ejs-settings' || /^ejs-.+-settings$/.test(key))) preferenceKeys.push(key);
    }
    preferenceKeys.forEach(key => localStorage.removeItem(key));
    status.textContent = 'Local data cleared. Reloading…';
    location.reload();
  } catch (error) {
    status.textContent = 'Could not clear all data: ' + error.message;
  } finally {
    button.disabled = false;
  }
}

async function ensureStreamServiceWorker(timeoutMessage) {
  const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  try { await reg.update(); } catch (e) {}
  const pending = reg.installing || reg.waiting;
  if (pending && pending.state !== 'activated') {
    await withTimeout(new Promise(resolve => {
      if (pending.state === 'activated') { resolve(); return; }
      const onState = () => {
        if (pending.state === 'activated' || pending.state === 'redundant') {
          pending.removeEventListener('statechange', onState);
          resolve();
        }
      };
      pending.addEventListener('statechange', onState);
    }), 15000, timeoutMessage).catch(() => {});
  }
  await withTimeout(navigator.serviceWorker.ready, 20000, timeoutMessage);
  if (!navigator.serviceWorker.controller) {
    await withTimeout(new Promise(resolve => {
      if (navigator.serviceWorker.controller) { resolve(); return; }
      const onCtrl = () => {
        navigator.serviceWorker.removeEventListener('controllerchange', onCtrl);
        resolve();
      };
      navigator.serviceWorker.addEventListener('controllerchange', onCtrl);
    }), 1200, '').catch(() => {});
  }
}

function notifySwActiveStream(streamId) {
  if (!('serviceWorker' in navigator) || !streamId) return;
  try {
    navigator.serviceWorker.controller?.postMessage({ type: 'rt-set-active-stream', streamId });
    navigator.serviceWorker.ready.then(reg => {
      reg.active?.postMessage({ type: 'rt-set-active-stream', streamId });
    }).catch(() => {});
  } catch (e) {}
}

async function streamLocalFile(file, loadId = loadSequence) {
  if (!canSW()) throw new Error('Streaming large local files needs HTTPS or localhost.');
  msg('Starting local streaming service…', true);
  try {
    await ensureStreamServiceWorker('Local streaming service timed out.');
  } catch (e) { throw new Error('Could not start local streaming service: ' + (e.message || '')); }
  if (loadId !== loadSequence) return false;
  providerId = newProviderId();
  const normalizedTarget = norm(file.name);
  provider = async path => norm(path) === normalizedTarget ? { blob: file, type: file.type || mimeOf(file.name) } : {};
  notifySwActiveStream(providerId);
  streamUrl = new URL('__game/' + providerId + '/' + encodeURIComponent(file.name), location.href).href;
  return true;
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.onmessage = async e => {
    if (!e.data || typeof e.data.path !== 'string' || !e.ports[0]) return;
    if (e.data.streamId !== providerId) { e.ports[0].close(); return; }
    let r = {}; try { r = (provider && await provider(e.data.path, Boolean(e.data.isNavigate))) || {}; } catch (x) {}
    const port = e.ports[0];
    try {
      if (r.blob && typeof r.blob.arrayBuffer === 'function' && r.blob.size <= 24 * 1024 * 1024) {
        const buffer = await r.blob.arrayBuffer();
        port.postMessage({ buffer, type: r.type || r.blob.type || 'application/octet-stream', encoding: r.encoding || '' }, [buffer]);
      } else {
        port.postMessage(r);
      }
    } catch (err) {
      try { port.postMessage(r); } catch (e2) {}
    } finally {
      port.close();
    }
  };
}

async function zipEntries(file) {
  msg('Inspecting ZIP directory…', true);
  const zr = new window.__zip.ZipReader(new window.__zip.BlobReader(file));
  return (await zr.getEntries()).filter(e => !e.directory).map(e => ({ name: e.filename, get: () => e.getData(new window.__zip.BlobWriter()) }));
}

function stableStreamIdFor(seed) {
  const clean = String(seed || '').trim().toLowerCase();
  if (!clean) return newProviderId();
  let h1 = 0x811c9dc5, h2 = 0x9e3779b9;
  for (let i = 0; i < clean.length; i++) {
    const c = clean.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return 'title-' + h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

async function streamFrom(entries, loadId = loadSequence, indexOverride = '') {
  const names = entries.map(e => e.name).filter(n => !n.startsWith('__MACOSX'));
  const idx = indexOverride || findStreamIndex(names);
  if (!idx) throw new Error('No start page was found in this folder or archive.');
  const base = idx.includes('/') ? idx.slice(0, idx.lastIndexOf('/') + 1) : '';
  const map = new Map(), low = new Map();
  const relevant = entries.filter(entry => !norm(entry.name).startsWith('__MACOSX') && norm(entry.name).slice(0, base.length).toLowerCase() === base.toLowerCase());
  for (let i = 0; i < relevant.length; i++) {
    if (loadId !== loadSequence) throw new DOMException('Load canceled', 'AbortError');
    const entry = relevant[i], normalizedName = norm(entry.name), key = norm(normalizedName.slice(base.length));
    map.set(key, entry); low.set(key.toLowerCase(), entry);
    if (i === relevant.length - 1 || i % 100 === 0) {
      msg('Preparing stream — ' + (i + 1) + ' of ' + relevant.length + ' files', true, 'info', { done: i + 1, total: relevant.length });
      await new Promise(resolve => setTimeout(resolve, 0));
    }
  }
  const indexRel = norm(idx.slice(base.length));
  const cache = new Map();
  const syncMap = new Map();
  let syncBytesTotal = 0;
  const MAX_SYNC_FILE_BYTES = 1024 * 1024;
  const MAX_SYNC_TOTAL_BYTES = 24 * 1024 * 1024;
  const isWwwBase = /(?:^|\/)www\/$/i.test(base);
  const lookupEntry = relPath => {
    let e = map.get(relPath) || low.get(relPath.toLowerCase());
    if (!e) {
      e = map.get(relPath + '.br') || low.get((relPath + '.br').toLowerCase())
        || map.get(relPath + '.gz') || low.get((relPath + '.gz').toLowerCase());
    }
    if (!e && /\.(?:br|gz)$/i.test(relPath)) {
      const bare = relPath.replace(/\.(br|gz)$/i, '');
      e = map.get(bare) || low.get(bare.toLowerCase());
    }
    return e;
  };
  const resolveEntry = (rawPath, isNavigate = false) => {
    const cleaned = norm(rawPath);
    let path = cleaned;
    if (!cleaned) {
      if (!isNavigate) return null;
      path = indexRel;
    } else if (!isNavigate && cleaned.toLowerCase() === indexRel.toLowerCase()) {
      return null;
    }
    let e = lookupEntry(path);
    if (!e && isWwwBase && /^www\//i.test(path)) {
      e = lookupEntry(path.slice(4));
    }
    if (!e && !isNavigate) {
      if (/\.m4a$/i.test(path)) {
        const altOgg = path.replace(/\.m4a$/i, '.ogg');
        e = lookupEntry(altOgg);
        if (!e && isWwwBase && /^www\//i.test(altOgg)) e = lookupEntry(altOgg.slice(4));
      } else if (/\.ogg$/i.test(path)) {
        const altM4a = path.replace(/\.ogg$/i, '.m4a');
        e = lookupEntry(altM4a);
        if (!e && isWwwBase && /^www\//i.test(altM4a)) e = lookupEntry(altM4a.slice(4));
      }
    }
    return e ? { entry: e, path, keyLower: norm(e.name).slice(base.length).toLowerCase() } : null;
  };
  const cacheForSync = async (keyLower, blob, type) => {
    if (!blob || blob.size > MAX_SYNC_FILE_BYTES || syncBytesTotal + blob.size > MAX_SYNC_TOTAL_BYTES || syncMap.has(keyLower)) return;
    try {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      syncBytesTotal += bytes.byteLength;
      syncMap.set(keyLower, { bytes, type });
    } catch (err) {}
  };
  const syncDataCandidates = [];
  map.forEach((entry, key) => {
    if (/\.(?:json|csv|tsv|txt|mtn|xml|yaml|yml|ini|cfg|conf|toml|properties|svg|glsl|vert|frag|obj|mtl|atlas|fnt|plist|lang|loc)$/i.test(key)) {
      syncDataCandidates.push([key.toLowerCase(), entry]);
    }
  });
  syncDataCandidates.sort((a, b) => {
    const aIsMap = /(?:^|\/)map\d+\.json$/i.test(a[0]);
    const bIsMap = /(?:^|\/)map\d+\.json$/i.test(b[0]);
    if (aIsMap !== bIsMap) return aIsMap ? 1 : -1;
    return a[0].length - b[0].length;
  });
  for (let i = 0; i < syncDataCandidates.length && i < 2000 && syncBytesTotal < MAX_SYNC_TOTAL_BYTES; i += 16) {
    if (loadId !== loadSequence) throw new DOMException('Load canceled', 'AbortError');
    const slice = syncDataCandidates.slice(i, i + 16);
    await Promise.all(slice.map(async ([keyLower, entry]) => {
      try {
        const blob = await entry.get();
        await cacheForSync(keyLower, blob, mimeOf(entry.name.replace(/\.(br|gz)$/i, '')));
      } catch (err) {}
    }));
  }
  const extraScanTexts = [];
  for (const probeKey of ['js/plugins.js', 'js/plugins/plugins.js']) {
    const pEntry = low.get(probeKey);
    if (pEntry) {
      try {
        const pb = await pEntry.get();
        if (pb && pb.size <= 512 * 1024) extraScanTexts.push(await pb.text());
      } catch (err) {}
    }
  }
  const idxEntry = low.get(indexRel.toLowerCase());
  if (idxEntry) {
    try {
      const ib = await idxEntry.get();
      if (ib && ib.size <= 512 * 1024) extraScanTexts.push(await ib.text());
    } catch (err) {}
  }
  const live2dInfo = detectLive2dMarkers(Array.from(map.keys()), extraScanTexts);
  if (live2dInfo.needed) {
    await Promise.all([
      fetchLive2dRuntimeAsset('runtime/live2d/live2dcubismcore.min.js'),
      fetchLive2dRuntimeAsset('runtime/live2d/live2d.min.js'),
      live2dInfo.pixiLive2d ? fetchLive2dRuntimeAsset('runtime/live2d/pixi-live2d-display.min.js') : Promise.resolve(null)
    ]);
  }
  try {
    await ensureStreamServiceWorker('Streaming service timed out.');
  } catch (e) { throw Object.assign(new Error('Service worker unavailable'), { noSW: true }); }
  if (loadId !== loadSequence) return false;
  providerId = stableStreamIdFor(activeGameRecord?.path || activeGameRecord?.name || name || idx);
  notifySwActiveStream(providerId);
  const activeStreamId = providerId;
  provider = async (path, isNavigate = false) => {
    const resolved = resolveEntry(path, isNavigate);
    if (!resolved) {
      const l2dRuntime = !isNavigate ? resolveLive2dRuntimePath(path) : '';
      if (l2dRuntime) {
        const asset = await fetchLive2dRuntimeAsset(l2dRuntime);
        if (asset) return { blob: asset.blob, type: 'text/javascript', encoding: '' };
      }
      return {};
    }
    const e = resolved.entry;
    let blob = cache.get(e);
    if (!blob) { blob = await e.get(); cache.set(e, blob); if (cache.size > 2) cache.delete(cache.keys().next().value); }
    const enc = /\.br$/i.test(e.name) ? 'br' : /\.gz$/i.test(e.name) ? 'gzip' : '';
    let type = mimeOf(e.name.replace(/\.(br|gz)$/i, ''));
    if (!enc) await cacheForSync(resolved.keyLower, blob, type);
    if (resolved.path.toLowerCase() === indexRel.toLowerCase()) { blob = new Blob([addCtl(await blob.text(), true, activeControlScope, activeControlScope, live2dInfo)], { type: 'text/html' }); type = 'text/html'; }
    return { blob, type, encoding: enc };
  };
  window.__rtSyncGameLookup = (id, rawPath) => {
    if (id !== activeStreamId) return { status: 404, type: 'text/plain; charset=utf-8' };
    const resolved = resolveEntry(rawPath, false);
    if (!resolved) {
      const l2dRuntime = resolveLive2dRuntimePath(rawPath);
      if (l2dRuntime) {
        const syncHit = live2dResolvedAssets.get(l2dRuntime);
        if (syncHit && syncHit.bytes) return { status: 200, type: 'text/javascript', bytes: syncHit.bytes };
      }
      return { status: 404, type: 'text/plain; charset=utf-8' };
    }
    if (/\.(?:br|gz)$/i.test(resolved.entry.name)) return { status: 0, encoded: true };
    const cached = syncMap.get(resolved.keyLower);
    if (cached) return { status: 200, type: cached.type, bytes: cached.bytes };
    return { status: 0, pending: true };
  };
  window.__rtAsyncGameLookup = async (id, rawPath) => {
    if (id !== activeStreamId) return { status: 404, type: 'text/plain; charset=utf-8' };
    const res = await provider(rawPath, false);
    if (!res || !res.blob) return { status: 404, type: 'text/plain; charset=utf-8' };
    if (res.encoding) return { status: 0, encoded: true };
    return { status: 200, type: res.type || 'application/octet-stream', buffer: await res.blob.arrayBuffer() };
  };
  streamUrl = new URL('__game/' + providerId + '/' + indexRel.split('/').map(encodeURIComponent).join('/'), location.href).href;
  return true;
}

function engineWebExport(entries) {
  const names = entries.map(entry => norm(entry.name));
  return inspectWebEngine(names);
}

async function zipRequiresStreaming(entries, index) {
  const entry = entries.find(item => norm(item.name).toLowerCase() === norm(index).toLowerCase());
  if (!entry) return false;
  const page = await entry.get();
  const doc = new DOMParser().parseFromString(await page.text(), 'text/html');
  return Boolean(doc.querySelector('script[type="module"],link[rel~="modulepreload"]'));
}

async function tryStream(file, loadId = loadSequence, entries = null) {
  if (!canSW()) return false;
  try { return await streamFrom(entries || await zipEntries(file), loadId); } catch (e) { if (e.noSW) return false; throw e; }
}

async function streamRomArchive(entries, romEntry, loadId) {
  if (!canSW()) return false;
  try {
    await ensureStreamServiceWorker('Archive streaming timed out.');
  } catch (error) { throw new Error('Could not start local archive streaming: ' + (error.message || '')); }
  if (loadId !== loadSequence) return false;
  const exact = new Map(), folded = new Map();
  entries.forEach(entry => {
    const path = norm(entry.name);
    if (!path || path.startsWith('__MACOSX/')) return;
    exact.set(path, entry); folded.set(path.toLowerCase(), entry);
  });
  const cache = new Map();
  providerId = newProviderId();
  notifySwActiveStream(providerId);
  provider = async path => {
    path = norm(path);
    const entry = exact.get(path) || folded.get(path.toLowerCase());
    if (!entry) return {};
    let blob = cache.get(entry);
    if (!blob) { blob = await entry.get(); cache.set(entry, blob); if (cache.size > 2) cache.delete(cache.keys().next().value); }
    return { blob, type: mimeOf(entry.name) };
  };
  const romPath = norm(romEntry.name);
  streamUrl = new URL('__game/' + providerId + '/' + romPath.split('/').map(encodeURIComponent).join('/'), location.href).href;
  return true;
}

function showStream(controls = true, page = '') {
  portable = false; html = page;
  if ($('code')) $('code').value = '/* Streaming mode active. Keep this page open while playing. */';
  customControlsAvailable = controls;
  $('ctl').hidden = !controls;
  $('fr').setAttribute('sandbox', 'allow-scripts allow-same-origin allow-pointer-lock allow-forms allow-modals');
  $('stage').style.display = 'block'; setPlayLoading(false); activateTab('play'); play();
}

async function loadFolder(files, paths = [], requestedLoadId = 0, { record = null } = {}) {
  if (!files.length) return;
  if (activeReader) activeReader.cancel().catch(() => {});
  const loadId = requestedLoadId || ++loadSequence;
  if (loadId !== loadSequence) return;
  const folderName = (paths[0] || files[0].webkitRelativePath || files[0].name).split('/')[0] || 'Local folder';
  const folderRecord = record?.path ? record : { path: folderName, name: folderName };
  cleanupGame(); activeGameRecord = folderRecord; activeControlScope = 'default'; customControlsAvailable = true; name = folderName; resetTouchControls(); setLoadedTitle(name, files.length + ' files');
  setPlayLoading(true, { title: folderName, meta: files.length + ' files · Folder build', status: 'Checking ' + files.length + ' folder files…' });
  msg('Checking ' + files.length + ' folder files…', true);
  try {
    const rawEntries = files.map((f, index) => ({ name: paths[index] || f.webkitRelativePath || f.name, get: async () => f }));
    const DR = getDesktopRunner();
    const expanded = DR
      ? await DR.expandDesktopContainers(rawEntries, { ensureJSZip, onProgress: text => msg(text, true) })
      : { entries: rawEntries, unpackedContainers: [], exeInspections: [] };
    if (loadId !== loadSequence) return;
    const entries = expanded.entries;
    const names = entries.map(entry => entry.name);
    const webEngine = inspectWebEngine(names);
    if (webEngine?.system === 'rpgm' && webEngine.missing?.length) {
      throw new Error((webEngine.fullName || 'RPGM') + ' export is incomplete. Missing: ' + webEngine.missing.join(', '));
    }
    if (!webEngine && DR?.hasRenpyDesktopProject(names)) {
      if (!canSW()) {
        throw new Error(isIOSWebKit()
          ? 'Desktop Ren\'Py streaming needs Service Workers. On iPhone/iPad, open RetroTitles in Safari over HTTPS/localhost.'
          : 'Desktop Ren\'Py streaming needs HTTPS or localhost.');
      }
      const renpyPkg = DR.prepareRenpyDesktopEntries(entries, folderName);
      activeEngineSystem = 'renpy';
      const streamed = await streamFrom(renpyPkg.entries, loadId, renpyPkg.index);
      if (!streamed || loadId !== loadSequence) return;
      setLoadedTitle(name, "Ren'Py · " + renpyPkg.entries.length + ' files');
      msg("Running desktop Ren'Py script (" + folderName + ').');
      showStream();
      return;
    }
    const desktopEngine = !webEngine ? inspectDesktopEngine(names) : null;
    if (desktopEngine) throw new Error(desktopEngine.message);
    if (isDesktopRpgMaker(names)) throw new Error(desktopRpgMakerMessage);
    const rpgProject = inspectRpgMaker(names);
    if (rpgProject?.missing.length) throw new Error((rpgProject.name || 'RPGM') + ' export is incomplete. Missing: ' + rpgProject.missing.join(', '));
    if (rpgProject) {
      msg('Checking ' + rpgProject.name + ' scripts…', true);
      const missingScripts = await findMissingRpgMakerScripts(entries, rpgProject.index);
      if (loadId !== loadSequence) return;
      if (missingScripts.length) throw new Error(rpgProject.name + ' missing scripts: ' + missingScripts.join(', '));
    }
    const streamIndex = webEngine?.index || rpgProject?.index || findStreamIndex(names);
    if (!streamIndex) {
      const cueEntry = entries.find(e => /\.cue$/i.test(e.name));
      const romEntry = cueEntry || entries.find(e => CORES[e.name.split('.').pop().toLowerCase()]);
      const dosExec = entries.find(e => /\.(exe|com|bat|conf)$/i.test(e.name));
      if (dosExec && /\.exe$/i.test(dosExec.name)) {
        const execFile = await dosExec.get();
        const exeInfo = DR ? await DR.inspectExePayload(execFile) : inspectExeBuffer(await execFile.slice(0, 262144).arrayBuffer());
        if (exeInfo.isWindowsPE) {
          throw new Error(exeInfo.engineName
            ? dosExec.name + ' is a native Windows ' + exeInfo.engineName + ' (' + (exeInfo.arch || 'PE') + ') binary, not a DOS program. Select a Web/HTML5 export or full unpacked folder (www/, package.nw, app.asar, or game/*.rpy).'
            : dosExec.name + ' is a Windows PE executable, not a DOS program. For VN, Ren\'Py, Unity, RPGM, or Unreal Engine titles, open its Web/HTML5 export or unpacked folder.');
        }
      }
      if (romEntry || dosExec) {
        const target = romEntry || dosExec;
        const ext = target.name.split('.').pop().toLowerCase();
        const sys = dosExec ? 'dos' : (CORES[ext] || await window.__retrotitlesSetup?.promptSystemChoice?.({ filename: folderName, ext, candidates: AMBIGUOUS_CANDIDATES[ext] || ['psx', 'dos'] }));
        if (sys === 'v86' && canSW()) {
          const targetBlob = await target.get();
          if (await streamRomArchive(entries, target, loadId)) {
            html = addCtl(await prepareV86(streamUrl, target.name, targetBlob.size || 0, true, loadId, folderName), false);
            if (loadId !== loadSequence) return;
            setLoadedTitle(name, ENGINE_SYSTEM_LABELS.v86 + ' · ' + files.length + ' files');
            msg('Booting ' + target.name + ' in ' + ENGINE_SYSTEM_LABELS.v86 + '.');
            showStream(false, html);
            return;
          }
        }
        if (sys && sys !== 'v86' && await streamRomArchive(entries, target, loadId)) {
          html = addCtl(await prepareRom(streamUrl, sys, folderName, true, loadId), false);
          if (loadId !== loadSequence) return;
          showIsolationWarning(sys);
          msg('Streaming ' + target.name + ' as ' + sys + '.');
          showStream(false, html);
          return;
        }
      }
      throw new Error('No start page (HTML), supported engine (VN, Ren\'Py, Unity, RPGM, Unreal Engine), or recognized ROM was found in this folder.');
    }
    if (!canSW()) {
      throw new Error(isIOSWebKit()
        ? 'Multi-file folder streaming needs Service Workers. On iPhone/iPad, open RetroTitles in Safari over HTTPS/localhost.'
        : 'Folder mode needs HTTPS or localhost.');
    }
    if (webEngine?.system) activeEngineSystem = webEngine.system;
    else if (rpgProject) activeEngineSystem = 'rpgm';
    const streamed = await streamFrom(entries, loadId, streamIndex);
    if (!streamed || loadId !== loadSequence) return;
    const engineTitle = webEngine?.name || (rpgProject ? 'RPGM' : '');
    if (engineTitle) {
      setLoadedTitle(name, engineTitle + ' · ' + entries.length + ' files');
      msg('Streaming ' + engineTitle + ' (' + entries.length + ' files).');
    } else {
      msg('Streaming folder (' + entries.length + ' files).');
    }
    showStream();
  } catch (e) { if (loadId === loadSequence) msg(e.message, false, 'error'); }
  finally {
    if (loadId === loadSequence && $('stage').style.display === 'none') setPlayLoading(false);
  }
}

function show(open) {
  if ($('code')) $('code').value = html.length > 1.5e6 ? '/* Code is large (' + Math.round(html.length / 1e6) + ' MB). */' : html;
  $('ctl').hidden = !customControlsAvailable;
  $('fr').setAttribute('sandbox', 'allow-scripts allow-same-origin allow-pointer-lock allow-forms allow-modals');
  $('stage').style.display = 'block'; setPlayLoading(false); activateTab('play'); play();
}

let touchControlsOn = false;
function syncPlayTouchButton(active) {
  const button = $('play-touch-toggle');
  if (!button) return;
  const locked = touchControlsBlockedByGamepad();
  const touchOnly = Boolean(inputPrefs.touchOnlyMode);
  button.hidden = $('stage').style.display === 'none';
  button.disabled = locked || touchOnly;
  button.classList.toggle('lp-touch-active', !locked && Boolean(active || touchOnly));
  button.setAttribute('aria-pressed', String(!locked && Boolean(active || touchOnly)));
  button.setAttribute('aria-label', locked
    ? 'Touch controls disabled while a gamepad is connected'
    : touchOnly
      ? 'Touch controls stay enabled in touchscreen-only mode'
      : 'Toggle touch controls');
  button.textContent = locked
    ? 'Touch controls locked by gamepad'
    : touchOnly
      ? 'Touch controls stay on'
      : active
        ? 'Hide touch controls'
        : 'Show touch controls';
}
function setTouchControlsActive(active) {
  const locked = touchControlsBlockedByGamepad();
  touchControlsOn = (inputPrefs.touchOnlyMode || Boolean(active)) && !locked;
  if ($('ctl')) {
    $('ctl').disabled = Boolean(inputPrefs.touchOnlyMode) || locked;
    $('ctl').setAttribute('aria-pressed', String(touchControlsOn));
    $('ctl').classList.toggle('lp-touch-active', touchControlsOn);
  }
  if ($('ctl-label')) {
    $('ctl-label').textContent = locked
      ? 'Touch controls locked by gamepad'
      : inputPrefs.touchOnlyMode
        ? 'Touch controls stay on'
        : touchControlsOn
          ? 'Hide screen controls'
          : 'Show screen controls';
  }
  $('player')?.classList.toggle('has-top-touch-hud', Boolean(touchControlsOn && customControlsAvailable));
  syncPlayTouchButton(touchControlsOn);
}
function resetTouchControls() { setTouchControlsActive(false); }

function syncEmulatorDisplaySettings() {
  try {
    $('fr').contentWindow?.postMessage({ type: 'rt-display-settings', settings: displaySettings }, '*');
    applyTitleCanvasSettings();
  } catch (error) {}
}

let observedTitleDocument = null, titleCanvasResizeObserver = null, titleCanvasMutationObserver = null, titleCanvasSettingsFrame = 0;
function scheduleTitleCanvasSettings() {
  if (titleCanvasSettingsFrame) return;
  titleCanvasSettingsFrame = requestAnimationFrame(() => { titleCanvasSettingsFrame = 0; applyTitleCanvasSettings(); });
}
function clearTitleCanvasObservers() {
  titleCanvasResizeObserver?.disconnect(); titleCanvasMutationObserver?.disconnect();
  if (titleCanvasSettingsFrame) cancelAnimationFrame(titleCanvasSettingsFrame);
  titleCanvasSettingsFrame = 0; titleCanvasResizeObserver = null; titleCanvasMutationObserver = null; observedTitleDocument = null;
}

function applyTitleCanvasSettings() {
  if (activeRom) { clearTitleCanvasObservers(); return; }
  let doc; try { doc = $('fr').contentDocument; } catch (error) { return; }
  if (!doc?.documentElement) return;
  if (doc !== observedTitleDocument) {
    clearTitleCanvasObservers();
    observedTitleDocument = doc;
    if (typeof ResizeObserver === 'function') {
      titleCanvasResizeObserver = new ResizeObserver(scheduleTitleCanvasSettings);
      titleCanvasResizeObserver.observe($('fr'));
    }
    titleCanvasMutationObserver = new MutationObserver(scheduleTitleCanvasSettings);
    titleCanvasMutationObserver.observe(doc.documentElement, { attributes: true, attributeFilter: ['width', 'height'], childList: true, subtree: true });
  }
  const canvases = Array.from(doc.querySelectorAll('canvas'));
  let primaryCanvas = null, primaryArea = 0;
  canvases.forEach(canvas => {
    const area = (canvas.width || 0) * (canvas.height || 0);
    if (area > primaryArea && !canvas.hidden && doc.defaultView?.getComputedStyle?.(canvas)?.display !== 'none') {
      primaryCanvas = canvas;
      primaryArea = area;
    }
  });
  const isNativeWebEngine = ['vn', 'renpy', 'unity', 'rpgm', 'unreal', 'godot'].includes(activeEngineSystem);
  const keepEngineLayout = isNativeWebEngine && (!displaySettings.aspectRatio || displaySettings.aspectRatio === 'auto') && (!displaySettings.displayScale || displaySettings.displayScale === 'fit') && !displaySettings.integerScaling;
  canvases.forEach(canvas => {
    const cs = doc.defaultView?.getComputedStyle?.(canvas);
    if (canvas.hidden || cs?.display === 'none') return;
    if (keepEngineLayout || (primaryCanvas && canvas !== primaryCanvas && (cs?.position === 'absolute' || cs?.position === 'fixed'))) {
      const idClass = (canvas.id + ' ' + canvas.className).toLowerCase();
      if (keepEngineLayout || !/^(?:gamecanvas|canvas)$/.test((canvas.id || '').toLowerCase()) || /live2d/.test(idClass)) {
        const imgRender = displaySettings.upscaleFilter === 'nearest' ? 'pixelated' : 'auto';
        if (canvas.style.imageRendering !== imgRender) canvas.style.imageRendering = imgRender;
        return;
      }
    }
    const parent = canvas.parentElement, bounds = parent?.getBoundingClientRect();
    const availableWidth = bounds?.width || $('fr').clientWidth;
    const availableHeight = bounds?.height || $('fr').clientHeight;
    const sourceWidth = canvas.width || availableWidth, sourceHeight = canvas.height || availableHeight;
    const pixelPerfect = displaySettings.integerScaling || displaySettings.displayScale === 'integer';
    let width, height;
    if (pixelPerfect) {
      const scale = Math.max(1, Math.floor(Math.min(availableWidth / sourceWidth, availableHeight / sourceHeight)));
      width = sourceWidth * scale; height = sourceHeight * scale;
    } else if (displaySettings.aspectRatio === 'stretch') {
      const scale = displaySettings.displayScale === '150' ? 1.5 : displaySettings.displayScale === '200' ? 2 : 1;
      width = availableWidth * scale; height = availableHeight * scale;
    } else {
      const ratio = displaySettings.aspectRatio === '4:3' ? 4 / 3 : displaySettings.aspectRatio === '16:9' ? 16 / 9 : sourceWidth / sourceHeight;
      const fitWidth = Math.min(availableWidth, availableHeight * ratio), scale = displaySettings.displayScale === '150' ? 1.5 : displaySettings.displayScale === '200' ? 2 : 1;
      width = fitWidth * scale; height = fitWidth / ratio * scale;
    }
    const imgRender = displaySettings.upscaleFilter === 'nearest' ? 'pixelated' : 'auto';
    const wPx = Math.round(width) + 'px';
    const hPx = Math.round(height) + 'px';
    const key = imgRender + '|' + wPx + '|' + hPx;
    if (canvas.__rtStyledKey === key) return;
    canvas.__rtStyledKey = key;
    canvas.style.imageRendering = imgRender;
    canvas.style.width = wPx;
    canvas.style.height = hPx;
    canvas.style.display = 'block';
    canvas.style.margin = 'auto';
  });
}

window.addEventListener('resize', scheduleTitleCanvasSettings);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    flushPlaySession();
  } else if ($('stage').style.display !== 'none' && activePlaySession.record) {
    activePlaySession.startedAt = Date.now();
  }
  if (!activeRom) return;
  const emulator = activeEmulatorInstance();
  if (document.hidden) {
    if (displaySettings.pauseOnHidden) emulator?.pause?.();
    if (displaySettings.muteOnHidden) applyGameAudioMuted(true);
  } else {
    if (displaySettings.pauseOnHidden) emulator?.resume?.();
    if (displaySettings.muteOnHidden) applyGameAudio();
  }
});

function activeEmulatorInstance() {
  if ($('stage').style.display === 'none' || !activeRom) return null;
  try {
    const emulator = $('fr').contentWindow?.EJS_emulator;
    return emulator?.gameManager && typeof emulator.changeSettingOption === 'function' ? emulator : null;
  } catch (error) { return null; }
}
function gameMediaTargets() {
  try { return Array.from($('fr').contentDocument?.querySelectorAll('audio,video') || []); } catch (error) { return []; }
}

function syncGameSettings() {
  const active = $('stage').style.display !== 'none', emulator = activeEmulatorInstance(), media = gameMediaTargets(), ready = Boolean(emulator);
  $('game-settings-status').textContent = !active
    ? 'Open a title to adjust live session settings.'
    : ready ? 'WebGL2 Upscaler & Auto-HDR run live in the Play Stage drawer. Core shaders & volume apply live.'
    : 'Visual filters & WebGL2 Auto-HDR apply to the active stage.';
  $('game-shader').disabled = !ready || !emulator.config?.shaders;
  $('game-custom-shader').disabled = $('game-shader').disabled;
  $('game-renderer').disabled = !ready || !emulator.supportsWebgl2;
  $('game-vsync').disabled = !ready; $('game-fps').disabled = !ready;
  ['game-player-visual-filter', 'game-upscale-filter', 'game-display-scale', 'game-aspect-ratio', 'game-integer-scaling'].forEach(id => $(id).disabled = !active);
  $('game-vsync').checked = ready ? emulator.getSettingValue?.('vsync') !== 'disabled' : displaySettings.vsync !== false;
  $('game-fps').checked = ready ? emulator.getSettingValue?.('fps') === 'show' : Boolean(displaySettings.performanceOverlay);
  if ($('game-perf-hud')) $('game-perf-hud').value = window.__retrotitlesUpscaler?.getConfig?.().perfHudMode || 'compact';
  $('game-renderer').value = displaySettings.renderer;
  $('game-player-visual-filter').value = displaySettings.playerVisualFilter;
  $('game-upscale-filter').value = displaySettings.upscaleFilter;
  $('game-display-scale').value = displaySettings.displayScale;
  $('game-aspect-ratio').value = displaySettings.aspectRatio;
  $('game-integer-scaling').checked = displaySettings.integerScaling;
  $('game-pause-on-hidden').checked = Boolean(displaySettings.pauseOnHidden);
  $('game-mute-on-hidden').checked = Boolean(displaySettings.muteOnHidden);
  if (activeRom) {
    const system = activeRom.system, hasOverride = Object.prototype.hasOwnProperty.call(shaderOverrides, system);
    const shader = hasOverride ? shaderOverrides[system] : 'default';
    $('game-shader').value = Array.from($('game-shader').options).some(option => option.value === shader) ? shader : 'custom';
    $('game-custom-shader').value = $('game-shader').value === 'custom' && shader !== 'default' ? shader : '';
  } else {
    $('game-shader').value = 'default'; $('game-custom-shader').value = '';
  }
  const mediaAudio = media.length > 0, hasAudio = Boolean(ready && typeof emulator.setVolume === 'function') || mediaAudio;
  $('game-mute').disabled = !active || !hasAudio; $('game-volume').disabled = !active || !hasAudio;
  if (ready && typeof emulator.setVolume === 'function') {
    $('game-mute').checked = Boolean(emulator.muted);
    $('game-volume').value = String(Math.round((Number(emulator.volume) || 0) * 100));
  } else if (mediaAudio) {
    $('game-mute').checked = media.every(element => element.muted);
    $('game-volume').value = String(Math.round(media[0].volume * 100));
  } else { $('game-mute').checked = false; $('game-volume').value = '50'; }
  const touchLocked = touchControlsBlockedByGamepad();
  $('game-touch-controls').disabled = inputPrefs.touchOnlyMode || touchLocked || !active;
  const touchActive = touchLocked ? false : inputPrefs.touchOnlyMode ? true : shouldShowTouchControls();
  $('game-touch-controls').checked = inputPrefs.touchOnlyMode || (touchLocked ? touchControlsEnabled : touchActive);
  $('play-touch-toggle').hidden = !active;
  setTouchControlsActive(touchActive);
  $('game-save-now').disabled = $('save-now').disabled;
  $('game-open-saves').disabled = $('save-manager').hidden;
}

function applyGameShader(value) {
  const emulator = activeEmulatorInstance();
  if (!emulator || !activeRom) throw new Error('Live shaders require an active EmulatorJS title.');
  const system = activeRom.system;
  if (value === 'default') delete shaderOverrides[system];
  else shaderOverrides[system] = value;
  writeStoredValue('retrotitles-shader-overrides', JSON.stringify(shaderOverrides));
  document.querySelectorAll('[data-system-shader]').forEach(select => {
    if (select.dataset.systemShader === system) select.value = shaderOverrides[system] || '';
  });
  emulator.changeSettingOption('shader', shaderOverrides[system] || emulatorShader);
  emulator.saveSettings?.();
}

function applyGameAudioMuted(muted) {
  const emulator = activeEmulatorInstance();
  if (emulator && typeof emulator.setVolume === 'function') {
    emulator.muted = muted;
    emulator.setVolume(muted ? 0 : (Number(emulator.volume) || 0));
  } else {
    gameMediaTargets().forEach(element => { element.muted = muted; });
  }
}
function applyGameAudio() {
  const volume = Number($('game-volume').value) / 100, muted = $('game-mute').checked || volume === 0, emulator = activeEmulatorInstance();
  $('game-mute').checked = muted;
  try {
    if (emulator && typeof emulator.setVolume === 'function') {
      emulator.volume = volume; emulator.muted = muted; emulator.setVolume(muted ? 0 : volume); emulator.saveSettings?.(); return;
    }
    gameMediaTargets().forEach(element => { element.volume = volume; element.muted = muted; });
  } catch (error) { msg('Could not update audio: ' + error.message, false, 'error'); }
}

function clearEmulatorRendererOverride(emulator) {
  if (typeof emulator.getLocalStorageKey !== 'function') return;
  const key = emulator.getLocalStorageKey();
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch (e) {}
  if (saved.settings && typeof saved.settings === 'object') delete saved.settings.webgl2Enabled;
  try { localStorage.setItem(key, JSON.stringify(saved)); } catch (e) {}
  if (emulator.settings) delete emulator.settings.webgl2Enabled;
  if (emulator.allSettings) delete emulator.allSettings.webgl2Enabled;
  emulator.saveSettings?.();
}

function updateGameRenderer(value) {
  displaySettings.renderer = value; persistDisplaySettings();
  const emulator = activeEmulatorInstance();
  if (!emulator) return;
  if (value === 'auto') clearEmulatorRendererOverride(emulator);
  else { emulator.changeSettingOption('webgl2Enabled', value === 'webgl2' ? 'enabled' : 'disabled'); emulator.saveSettings?.(); }
  $('game-settings-status').textContent = 'Renderer preference saved. Restart title to apply.';
}

async function restartCurrentGame() {
  if (!activeRom) { play(); return; }
  const game = activeRom, loadId = ++loadSequence; game.loadId = loadId;
  if (game.system === 'v86') {
    const page = await prepareV86(game.source, game.filename, game.fileSize, game.streamed, loadId, game.title);
    if (loadId !== loadSequence) return;
    html = game.streamed ? addCtl(page, false) : page;
    play();
    return;
  }
  const page = romPage(game.source, game.system, game.title, game.streamed, game.coreId, game.biosPath, game.runtimeRoot);
  html = game.streamed ? addCtl(page, false) : page;
  play();
}

function play() {
  setTouchControlsActive(shouldShowTouchControls());
  const currentSys = activeRom?.system || activeEngineSystem || activeGameRecord?.system || 'html5';
  window.__retrotitlesUpscaler?.setActiveSystem?.(currentSys);
  syncUpscalerUI();
  const f = $('fr');
  f.onload = () => {
    const showControls = shouldShowTouchControls();
    setTouchControlsActive(showControls);
    if (customControlsAvailable) {
      f.contentWindow?.postMessage(showControls ? 'gr-show' : 'gr-hide', '*');
    }
    f.contentWindow?.postMessage({ type: 'rt-touch-overlay', enabled: showControls }, '*');
    try {
      const cw = f.contentWindow;
      if (cw && !cw.__rtPadListenersAttached) {
        cw.__rtPadListenersAttached = true;
        cw.addEventListener('gamepadconnected', () => { lastPadPollState = anyGamepad(); renderControllerStatus(); applyAutoTouchLock(); });
        cw.addEventListener('gamepaddisconnected', () => { lastPadPollState = anyGamepad(); renderControllerStatus(); applyAutoTouchLock(); });
      }
    } catch (e) {}
    syncEmulatorDisplaySettings();
    syncGameSettings();
  };
  if (streamUrl && !html) { f.removeAttribute('srcdoc'); f.src = streamUrl; }
  else { f.removeAttribute('src'); f.srcdoc = html; }
  window.__retrotitlesUpscaler?.attach($('player'), $('fr'), $('upscaler-canvas'));
  if (activeGameRecord) startPlaySession(activeGameRecord);
}

$('game-settings-open').addEventListener('click', () => { syncGameSettings(); $('game-settings-dialog').showModal(); });
$('game-shader').addEventListener('change', () => {
  if ($('game-shader').value === 'custom') { $('game-custom-shader').focus(); return; }
  try { applyGameShader($('game-shader').value); } catch (error) { msg('Could not apply shader: ' + error.message, false, 'error'); }
});
$('game-custom-shader').addEventListener('change', () => {
  const shader = $('game-custom-shader').value.trim();
  try { applyGameShader(shader || 'default'); } catch (error) { msg('Could not apply shader: ' + error.message, false, 'error'); }
});
$('game-vsync').addEventListener('change', () => {
  displaySettings.vsync = $('game-vsync').checked; persistDisplaySettings(); $('vsync-setting').checked = displaySettings.vsync;
  try { activeEmulatorInstance()?.changeSettingOption('vsync', displaySettings.vsync ? 'enabled' : 'disabled'); } catch (e) {}
});
$('game-fps').addEventListener('change', () => {
  displaySettings.performanceOverlay = $('game-fps').checked; persistDisplaySettings(); $('performance-overlay').checked = displaySettings.performanceOverlay;
  try { activeEmulatorInstance()?.changeSettingOption('fps', displaySettings.performanceOverlay ? 'show' : 'hide'); } catch (e) {}
});
$('game-perf-hud')?.addEventListener('change', () => {
  window.__retrotitlesUpscaler?.updateConfig({ perfHudMode: $('game-perf-hud').value });
  syncUpscalerUI();
});
$('game-player-visual-filter').addEventListener('change', () => setPlayerVisualFilter($('game-player-visual-filter').value));
$('game-upscale-filter').addEventListener('change', () => {
  displaySettings.upscaleFilter = $('game-upscale-filter').value; $('upscale-filter').value = displaySettings.upscaleFilter; persistDisplaySettings(); syncEmulatorDisplaySettings();
});
$('game-display-scale').addEventListener('change', () => {
  displaySettings.displayScale = $('game-display-scale').value; $('display-scale').value = displaySettings.displayScale; displaySettings.integerScaling = displaySettings.displayScale === 'integer'; $('integer-scaling').checked = displaySettings.integerScaling; $('game-integer-scaling').checked = displaySettings.integerScaling; persistDisplaySettings(); syncEmulatorDisplaySettings();
});
$('game-aspect-ratio').addEventListener('change', () => {
  displaySettings.aspectRatio = $('game-aspect-ratio').value; $('aspect-ratio').value = displaySettings.aspectRatio; persistDisplaySettings(); syncEmulatorDisplaySettings();
});
$('game-integer-scaling').addEventListener('change', () => {
  displaySettings.integerScaling = $('game-integer-scaling').checked; $('integer-scaling').checked = displaySettings.integerScaling; if (displaySettings.integerScaling) displaySettings.displayScale = 'integer'; else if (displaySettings.displayScale === 'integer') displaySettings.displayScale = 'fit'; $('display-scale').value = displaySettings.displayScale; $('game-display-scale').value = displaySettings.displayScale; persistDisplaySettings(); syncEmulatorDisplaySettings();
});
$('game-pause-on-hidden').addEventListener('change', () => { displaySettings.pauseOnHidden = $('game-pause-on-hidden').checked; $('pause-on-hidden').checked = displaySettings.pauseOnHidden; persistDisplaySettings(); });
$('game-mute-on-hidden').addEventListener('change', () => { displaySettings.muteOnHidden = $('game-mute-on-hidden').checked; $('mute-on-hidden').checked = displaySettings.muteOnHidden; persistDisplaySettings(); });
$('game-renderer').addEventListener('change', () => { try { updateGameRenderer($('game-renderer').value); } catch (error) { msg(error.message, false, 'error'); } });
$('game-mute').addEventListener('change', () => { if (!$('game-mute').checked && Number($('game-volume').value) === 0) $('game-volume').value = '50'; applyGameAudio(); });
$('game-volume').addEventListener('input', () => { if (Number($('game-volume').value) > 0) $('game-mute').checked = false; applyGameAudio(); });
$('game-touch-controls').addEventListener('change', () => setTouchControlsPreference($('game-touch-controls').checked));
$('game-movement-mode')?.addEventListener('change', () => {
  if (!CM) return;
  inputPrefs = CM.savePrefs({ movementMode: $('game-movement-mode').value });
  syncMovementModeUI();
  renderControllerStatus();
  broadcastLiveControls();
});
$('game-controls-link').addEventListener('click', () => {
  $('game-settings-dialog').close();
  if (activeGameRecord) window.__retrotitlesOpenControls(activeGameRecord);
  else { controlsRecord = null; controlsSystem = activeRom?.system || 'default'; renderKeyboardMappings(); activateTab('controls'); }
});
$('game-save-now').addEventListener('click', () => $('save-now').click());
$('game-open-saves').addEventListener('click', () => { $('game-settings-dialog').close(); $('save-manager').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
window.addEventListener('message', event => {
  if (event.source === $('fr').contentWindow && event.data?.type === 'rt-emulator-ready') {
    const showControls = shouldShowTouchControls();
    setTouchControlsActive(showControls);
    $('fr').contentWindow?.postMessage({ type: 'rt-touch-overlay', enabled: showControls }, '*');
    sendSafeAreaToFrame();
    syncGameSettings();
  }
});
$('fr').addEventListener('load', () => {
  sendSafeAreaToFrame();
  syncGameSettings();
});

/* ==================== THEATER MODE & FULLSCREEN ==================== */
let softFullscreen = false, fullscreenScrollY = 0;
let safeProbeEl = null, fullscreenSyncTimers = [];
const hasNativeFullscreen = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);
const isStandaloneMode = () => Boolean(
  window.navigator?.standalone
  || window.matchMedia?.('(display-mode: standalone)')?.matches
);
function syncThemeColorMeta(active) {
  const meta = document.getElementById('rt-theme-color') || document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', active ? '#000000' : '#f7f9fd');
}
function readHostEnvSafeArea() {
  if (!safeProbeEl && document.body) {
    safeProbeEl = document.createElement('div');
    safeProbeEl.setAttribute('aria-hidden', 'true');
    safeProbeEl.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none;z-index:-1;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
    document.body.appendChild(safeProbeEl);
  }
  if (!safeProbeEl) return { top: 0, right: 0, bottom: 0, left: 0 };
  const cs = getComputedStyle(safeProbeEl);
  return {
    top: Math.max(0, Math.round(parseFloat(cs.paddingTop) || 0)),
    right: Math.max(0, Math.round(parseFloat(cs.paddingRight) || 0)),
    bottom: Math.max(0, Math.round(parseFloat(cs.paddingBottom) || 0)),
    left: Math.max(0, Math.round(parseFloat(cs.paddingLeft) || 0))
  };
}
function syncIosPwaMode() {
  const root = document.documentElement;
  if (!root) return;
  const iosPwa = isIOSWebKit() && isStandaloneMode();
  root.classList.toggle('rt-ios-pwa', iosPwa);
  if (!iosPwa) {
    root.classList.remove('rt-ios-pwa-translucent');
    return;
  }
  const env = readHostEnvSafeArea();
  root.classList.toggle('rt-ios-pwa-translucent', env.top > 0);
}
function computeFullscreenInsets() {
  const env = readHostEnvSafeArea();
  const vv = window.visualViewport;
  const standaloneIos = isIOSWebKit() && isStandaloneMode();
  const rawVw = Math.round(vv ? vv.width : window.innerWidth);
  const rawVh = Math.round(vv ? vv.height : window.innerHeight);
  const vw = Math.max(1, standaloneIos ? Math.max(rawVw, window.innerWidth || 0) : rawVw);
  const vh = Math.max(1, standaloneIos ? Math.max(rawVh, window.innerHeight || 0) : rawVh);
  const vTop = standaloneIos ? 0 : Math.max(0, Math.round(vv ? vv.offsetTop : 0));
  const vLeft = standaloneIos ? 0 : Math.max(0, Math.round(vv ? vv.offsetLeft : 0));
  const isLandscape = vw > vh;
  let top = isLandscape ? 0 : env.top;
  if (standaloneIos && document.documentElement.classList.contains('rt-ios-pwa-translucent') && !isLandscape) {
    top = Math.max(top, 54);
  }
  let bottom = env.bottom;
  if (isIOSWebKit()) {
    const maxDim = Math.max(window.screen?.width || 0, window.screen?.height || 0);
    const hasGestureBar = env.bottom > 0 || maxDim >= 780;
    if (hasGestureBar) {
      const minClearance = standaloneIos
        ? (isLandscape ? 24 : 42)
        : (isLandscape ? 24 : 50);
      bottom = Math.max(bottom, env.bottom > 0 ? env.bottom + (isLandscape ? 4 : standaloneIos ? 8 : 14) : minClearance);
    }
  }
  return {
    top,
    right: isLandscape ? 0 : env.right,
    bottom,
    left: isLandscape ? 0 : env.left,
    frameTop: isLandscape ? env.top : 0,
    frameRight: isLandscape ? env.right : 0,
    frameLeft: isLandscape ? env.left : 0,
    isLandscape,
    vw,
    vh,
    vTop,
    vLeft
  };
}
function sendSafeAreaToFrame(insets = null) {
  const win = $('fr')?.contentWindow;
  if (!win) return;
  const active = softFullscreen || hasNativeFullscreen();
  const safe = active ? (insets || computeFullscreenInsets()) : null;
  try {
    win.postMessage({ type: 'rt-safe-area', top: safe ? Math.max(safe.top, safe.frameTop) : 0, right: safe ? Math.max(safe.right, safe.frameRight) : 0, bottom: safe?.bottom || 0, left: safe ? Math.max(safe.left, safe.frameLeft) : 0, fullscreen: active, hostPadded: false }, '*');
  } catch (e) {}
}
function notifyFrameResize() {
  const win = $('fr')?.contentWindow;
  if (!win) return;
  try { win.dispatchEvent(new Event('resize')); } catch (e) {}
}
function syncFullscreenViewport() {
  const player = $('player');
  if (!player) return;
  const active = softFullscreen || hasNativeFullscreen();
  if (!active) {
    player.classList.remove('is-landscape');
    ['--rt-fs-top', '--rt-fs-right', '--rt-fs-bottom', '--rt-fs-left', '--rt-fs-width', '--rt-fs-height', '--rt-safe-top', '--rt-safe-right', '--rt-safe-bottom', '--rt-safe-left'].forEach(prop => {
      player.style.removeProperty(prop);
    });
    sendSafeAreaToFrame();
    notifyFrameResize();
    window.__retrotitlesUpscaler?.measurePlayerBox?.();
    return;
  }
  syncIosPwaMode();
  const insets = computeFullscreenInsets();
  player.classList.toggle('is-landscape', insets.isLandscape);
  const setOrClearSafeProp = (prop, value) => {
    if (value > 0) player.style.setProperty(prop, value + 'px');
    else player.style.removeProperty(prop);
  };
  setOrClearSafeProp('--rt-safe-top', insets.top);
  setOrClearSafeProp('--rt-safe-right', insets.right);
  setOrClearSafeProp('--rt-safe-bottom', insets.bottom);
  setOrClearSafeProp('--rt-safe-left', insets.left);
  sendSafeAreaToFrame(insets);
  notifyFrameResize();
  window.__retrotitlesUpscaler?.measurePlayerBox?.();
}
function clearFullscreenTimers() {
  while (fullscreenSyncTimers.length) clearTimeout(fullscreenSyncTimers.pop());
}
const lockFullscreenTouchScroll = event => {
  if (!softFullscreen) return;
  event.preventDefault();
};
function syncFullscreenControls() {
  const active = softFullscreen || hasNativeFullscreen();
  $('fs').setAttribute('aria-pressed', String(active));
  $('fs-label').textContent = active ? 'Exit fullscreen' : 'Fullscreen';
  syncThemeColorMeta(active);
  syncFullscreenViewport();
}
function setSoftFullscreen(active) {
  softFullscreen = active;
  clearFullscreenTimers();
  $('stage').classList.toggle('lp-fullscreen-active', active);
  $('player').classList.toggle('lp-soft-fullscreen', active);
  document.documentElement.classList.toggle('lp-fullscreen-lock', active);
  document.body.classList.toggle('lp-fullscreen-lock', active);
  if (active) {
    window.scrollTo(0, 0);
    document.addEventListener('touchmove', lockFullscreenTouchScroll, { passive: false });
    syncFullscreenViewport();
    fullscreenSyncTimers.push(setTimeout(syncFullscreenViewport, 60));
    fullscreenSyncTimers.push(setTimeout(syncFullscreenViewport, 180));
    fullscreenSyncTimers.push(setTimeout(syncFullscreenViewport, 380));
    fullscreenSyncTimers.push(setTimeout(syncFullscreenViewport, 650));
  } else {
    document.removeEventListener('touchmove', lockFullscreenTouchScroll, { passive: false });
    syncFullscreenViewport();
    window.scrollTo(0, fullscreenScrollY);
    requestAnimationFrame(() => window.scrollTo(0, fullscreenScrollY));
  }
  syncFullscreenControls();
}
async function exitFullscreen() {
  if (softFullscreen) setSoftFullscreen(false);
  try {
    if (document.fullscreenElement && document.exitFullscreen) await document.exitFullscreen();
    else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
  } catch (e) {}
  syncFullscreenControls();
  if (!hasTouchInput()) $('fs').focus({ preventScroll: true });
}
async function enterFullscreen() {
  const player = $('player'), request = player.requestFullscreen || player.webkitRequestFullscreen;
  if (request) {
    try { await request.call(player); if (hasNativeFullscreen()) { syncFullscreenControls(); return; } } catch (e) {}
  }
  fullscreenScrollY = window.scrollY || window.pageYOffset || 0;
  setSoftFullscreen(true);
  if (!hasTouchInput()) $('fs-exit').focus({ preventScroll: true });
}
async function toggleFullscreen() { if (softFullscreen || hasNativeFullscreen()) await exitFullscreen(); else await enterFullscreen(); }
document.addEventListener('fullscreenchange', syncFullscreenControls);
document.addEventListener('webkitfullscreenchange', syncFullscreenControls);
window.addEventListener('resize', () => {
  syncIosPwaMode();
  if (softFullscreen || hasNativeFullscreen()) syncFullscreenViewport();
});
window.addEventListener('orientationchange', () => {
  syncIosPwaMode();
  if (!softFullscreen && !hasNativeFullscreen()) return;
  syncFullscreenViewport();
  setTimeout(syncFullscreenViewport, 80);
  setTimeout(syncFullscreenViewport, 220);
  setTimeout(syncFullscreenViewport, 460);
  setTimeout(syncFullscreenViewport, 750);
});
window.visualViewport?.addEventListener('resize', () => { if (softFullscreen) syncFullscreenViewport(); });
window.visualViewport?.addEventListener('scroll', () => { if (softFullscreen) syncFullscreenViewport(); });
requestAnimationFrame(syncIosPwaMode);
window.addEventListener('load', syncIosPwaMode);
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && softFullscreen) { e.preventDefault(); exitFullscreen(); }
  else if (e.key === 'Escape' && document.querySelector('.hub-shell')?.classList.contains('is-theater')) {
    setTheaterMode(false);
  }
});

function setTheaterMode(enabled) {
  const shell = document.querySelector('.hub-shell');
  const btn = $('popout-game');
  const lbl = $('theater-label');
  if (!shell || !btn) return;
  const active = Boolean(enabled);
  shell.classList.toggle('is-theater', active);
  btn.setAttribute('aria-pressed', String(active));
  if (lbl) lbl.textContent = active ? 'Exit Theater' : 'Theater';
}
$('popout-game')?.addEventListener('click', () => {
  const active = document.querySelector('.hub-shell')?.classList.contains('is-theater');
  setTheaterMode(!active);
});

function showIsolationWarning(system) {
  const button = $('copy-diagnostic');
  button.hidden = true; button.onclick = null;
  if (window.crossOriginIsolated || !requiresSharedArrayBuffer(system)) return;
  const diagnostic = 'System: ' + system + '\nURL: ' + location.href + '\ncrossOriginIsolated: ' + Boolean(window.crossOriginIsolated) + '\nSharedArrayBuffer: ' + (typeof SharedArrayBuffer === 'function');
  msg('Note: ' + system + ' benefits from COOP/COEP headers for multi-threading. Launching single-thread mode.', false, 'warn');
  button.hidden = false;
  button.onclick = async () => {
    try { await navigator.clipboard.writeText(diagnostic); msg('Copied isolation diagnostic.'); }
    catch (error) { msg('Copy blocked. Open Console for diagnostic details.', false, 'warn'); }
  };
}

async function openArchiveGame(entries, selectedCore, loadId) {
  let games = entries.filter(entry => {
    const extension = entry.name.split('.').pop().toLowerCase();
    return selectedCore
      ? CORES[extension] === selectedCore || (selectedCore === 'dos' && ['exe', 'com', 'bat'].includes(extension)) || (selectedCore === 'v86' && ['iso', 'img', 'ima', 'vfd'].includes(extension)) || ['bin', 'cue', 'chd', 'iso'].includes(extension)
      : Boolean(CORES[extension]);
  });
  if (games.some(entry => entry.name.toLowerCase().endsWith('.cue'))) {
    games = games.filter(entry => entry.name.toLowerCase().endsWith('.cue'));
  }
  if (!games.length) return false;
  if (loadId !== loadSequence) return true;
  const entry = games[0];
  const ext = entry.name.split('.').pop().toLowerCase();
  const sys = selectedCore || CORES[ext];
  if (sys === 'v86') {
    const blob = await entry.get();
    if (loadId !== loadSequence) return true;
    const streamed = canSW() && await streamRomArchive(entries, entry, loadId);
    if (loadId !== loadSequence) return true;
    const src = streamed ? streamUrl : createGameObjectURL(blob);
    html = addCtl(await prepareV86(src, entry.name.split('/').pop(), blob.size || 0, streamed, loadId, entry.name.split('/').pop()), false);
    if (loadId !== loadSequence) return true;
    portable = false;
    msg('Booting ' + entry.name + ' in ' + ENGINE_SYSTEM_LABELS.v86 + '.');
    if (streamed) showStream(false, html); else show(true);
    return true;
  }
  if (sys && canSW()) {
    if (!await streamRomArchive(entries, entry, loadId) || loadId !== loadSequence) return true;
    html = addCtl(await prepareRom(streamUrl, sys, entry.name.split('/').pop(), true, loadId), false);
    if (loadId !== loadSequence) return true;
    portable = false;
    msg('Streaming ' + entry.name + ' from archive.');
    showIsolationWarning(sys);
    showStream(false, html);
    return true;
  }
  const blob = await entry.get();
  const gameFile = new File([blob], entry.name.split('/').pop(), { type: blob.type || 'application/octet-stream' });
  await load(gameFile, { ingested: true, systemOverride: sys, record: activeGameRecord });
  return true;
}

/* ==================== MAIN TITLE LOADER ==================== */
async function load(file, { ingested = false, source = 'picker', record = null, systemOverride = '' } = {}) {
  if (!file) return;
  const ext = file.name.split('.').pop().toLowerCase();
  let selectedCore = systemOverride || $('core-select').value || CORES[ext] || '';

  const DR = getDesktopRunner();
  let exeOverlayInfo = null;

  if (!selectedCore && ['rgssad', 'rgss2a', 'rgss3a', 'rpyc', 'xp3', 'pfs'].includes(ext)) {
    const engineLabel = ext === 'rpyc' ? "Ren'Py" : ['xp3', 'pfs'].includes(ext) ? 'VN' : 'RPGM';
    throw new Error(ext === 'rpyc'
      ? 'Select the full Ren\'Py game folder (or ZIP containing game/*.rpyc and assets) so scripts and images run together.'
      : 'This is a desktop ' + engineLabel + ' archive (.' + ext + '). Open the full unpacked game folder or Web/HTML5 export instead.');
  }

  if (!selectedCore && ext === 'exe') {
    const exeInfo = DR ? await DR.inspectExePayload(file) : inspectExeBuffer(await file.slice(0, 262144).arrayBuffer());
    if (exeInfo.isWindowsPE) {
      if (exeInfo.embeddedZipOffset >= 0) {
        exeOverlayInfo = exeInfo;
      } else if (exeInfo.engineName === "Ren'Py") {
        throw new Error(file.name + ' is a Windows Ren\'Py launcher (' + (exeInfo.arch || 'PE') + '). Open the full game folder (with game/*.rpa or *.rpy/*.rpyc) or Web/HTML5 export.');
      } else if (exeInfo.engineName === 'RPGM' || exeInfo.engineName === 'VN') {
        throw new Error(file.name + ' is a Windows ' + exeInfo.engineName + ' launcher (' + (exeInfo.arch || 'PE') + ') without an embedded bundle. Open the full game folder (containing www/, package.nw, or resources/app.asar).');
      } else {
        throw new Error(exeInfo.engineName
          ? file.name + ' is a native compiled Windows ' + exeInfo.engineName + ' (' + (exeInfo.arch || 'PE') + ') executable, not a DOS program. Select its WebGL/HTML5 export folder or ZIP to run locally in this browser.'
          : file.name + ' is a Windows PE executable, not an MS-DOS program. For VN, Ren\'Py, Unity, RPGM, or Unreal Engine titles, open the full game folder (www/, package.nw, app.asar, game/) or Web/HTML5 export.');
      }
    }
  }

  // Interactive prompt for ambiguous ROM / executable / disk formats instead of dead-end errors
  if (!selectedCore && !exeOverlayInfo && ['bin', 'cue', 'chd', 'iso', 'img', 'ima', 'vfd', 'ccd', 'tap', 'dsk', 'exe', 'com', 'bat'].includes(ext)) {
    const chosen = await window.__retrotitlesSetup?.promptSystemChoice?.({
      filename: file.name,
      ext,
      candidates: AMBIGUOUS_CANDIDATES[ext] || [],
      defaultSystem: ['exe', 'com', 'bat'].includes(ext) ? 'dos' : (AMBIGUOUS_CANDIDATES[ext]?.[0] || '')
    });
    if (!chosen) return;
    selectedCore = chosen;
    if (record?.id) await window.__retrotitlesUpdateRecordSystem?.(record.id, chosen);
  }

  activeControlScope = record ? 'game:' + record.id : selectedCore || 'default';
  const titleName = file.name.replace(/\.[^.]+$/, '') || 'Local title';
  const arcadeRomZip = ext === 'zip' && ['arcade', 'mame'].includes(selectedCore);
  const archiveZip = ext === 'zip' && !selectedCore;

  if (activeReader) activeReader.cancel().catch(() => {});
  const loadId = ++loadSequence;
  if (!ingested) {
    const savedRecords = await window.__retrotitlesIngestFiles([file], { source, onProgress: reportIngestProgress });
    if (Array.isArray(savedRecords) && savedRecords[0]) {
      record = savedRecords[0];
      activeControlScope = 'game:' + record.id;
      if (selectedCore && record.id && !record.system) {
        window.__retrotitlesUpdateRecordSystem?.(record.id, selectedCore).catch(() => {});
      }
      window.__retrotitlesMarkPlayed?.(record);
    }
  }
  if (loadId !== loadSequence) return;

  const isEmulatorCore = Boolean(selectedCore && selectedCore !== 'v86');
  customControlsAvailable = !selectedCore;
  let titleType = selectedCore === 'v86'
    ? ENGINE_SYSTEM_LABELS.v86
    : selectedCore
      ? 'EmulatorJS (' + selectedCore + ')'
      : exeOverlayInfo
        ? (exeOverlayInfo.engineName || 'Desktop Bundle') + ' (.exe)'
        : ({ zip: 'ZIP archive', rar: 'RAR archive', '7z': '7z archive', rpa: "Ren'Py Archive", asar: 'Electron ASAR', html: 'HTML5', htm: 'HTML5', js: 'JavaScript', py: 'Python', swf: 'Flash' })[ext] || 'Local file';

  cleanupGame();
  activeGameRecord = record;
  $('copy-diagnostic').hidden = true;
  $('runtime-help').hidden = !isEmulatorCore;
  $('save-manager').hidden = !(isEmulatorCore && window.indexedDB);
  $('stage').style.display = 'none';
  resetTouchControls();
  name = titleName;
  setLoadedTitle(name, sizeLabel(file.size));
  portable = true;
  streamUrl = null;
  setPlayLoading(true, {
    title: titleName,
    meta: titleType + ' · ' + sizeLabel(file.size),
    status: 'Preparing ' + titleType + ' — ' + file.name
  });
  msg('Preparing ' + titleType + ' — ' + file.name, true);

  try {
    let open = false, ctl = true, entries = null, loadedHtml = '';

    if (exeOverlayInfo) {
      msg('Unpacking embedded desktop runtime from ' + file.name + '…', true);
      const rawOverlay = await DR.extractZipOverlayEntries(file, exeOverlayInfo.embeddedZipOffset, ensureJSZip);
      if (loadId !== loadSequence) return;
      const expanded = await DR.expandDesktopContainers(rawOverlay, { ensureJSZip, onProgress: t => msg(t, true) });
      if (loadId !== loadSequence) return;
      entries = expanded.entries;
      const overlayNames = entries.map(e => e.name);
      const webEngine = inspectWebEngine(overlayNames);
      if (webEngine?.system === 'rpgm' && webEngine.missing?.length) {
        throw new Error((webEngine.fullName || 'RPGM') + ' bundle in ' + file.name + ' is incomplete. Missing: ' + webEngine.missing.join(', '));
      }
      if (!webEngine && DR.hasRenpyDesktopProject(overlayNames)) {
        if (!canSW()) throw new Error('Embedded Ren\'Py bundles require HTTPS or localhost streaming.');
        const renpyPkg = DR.prepareRenpyDesktopEntries(entries, titleName);
        activeEngineSystem = 'renpy';
        if (await streamFrom(renpyPkg.entries, loadId, renpyPkg.index)) {
          setLoadedTitle(name, "Ren'Py · " + sizeLabel(file.size));
          msg("Running embedded Ren'Py bundle from " + file.name + '.');
          showStream();
          return;
        }
      }
      const rpgProject = inspectRpgMaker(overlayNames);
      const streamIndex = webEngine?.index || rpgProject?.index || findStreamIndex(overlayNames);
      if (streamIndex) {
        if (!canSW()) throw new Error('Embedded desktop web bundles require HTTPS or localhost streaming.');
        if (webEngine?.system) activeEngineSystem = webEngine.system;
        else if (rpgProject) activeEngineSystem = 'rpgm';
        else if (exeOverlayInfo.engineSystem) activeEngineSystem = exeOverlayInfo.engineSystem;
        if (await streamFrom(entries, loadId, streamIndex)) {
          const engLabel = webEngine?.name || (rpgProject ? 'RPGM' : exeOverlayInfo.engineName || 'Desktop Web');
          setLoadedTitle(name, engLabel + ' · ' + sizeLabel(file.size));
          msg('Running embedded ' + engLabel + ' bundle from ' + file.name + '.');
          showStream();
          return;
        }
      }
      throw new Error('Extracted embedded payload from ' + file.name + ', but no HTML/RPGM/Ren\'Py entrypoint was found. Open the full game folder instead.');
    }

    if ((ext === 'rpa' || ext === 'asar') && !selectedCore) {
      if (!DR) throw new Error('Desktop archive runtime failed to load.');
      msg('Unpacking .' + ext + ' archive…', true);
      const rawArc = ext === 'rpa' ? await DR.extractRpaEntries(file) : await DR.extractAsarEntries(file);
      if (loadId !== loadSequence) return;
      const expanded = await DR.expandDesktopContainers(rawArc, { ensureJSZip, onProgress: t => msg(t, true) });
      if (loadId !== loadSequence) return;
      entries = expanded.entries;
      const arcNames = entries.map(e => e.name);
      const webEngine = inspectWebEngine(arcNames);
      if (!webEngine && DR.hasRenpyDesktopProject(arcNames)) {
        if (!canSW()) throw new Error('Archive streaming requires HTTPS or localhost.');
        const renpyPkg = DR.prepareRenpyDesktopEntries(entries, titleName);
        activeEngineSystem = 'renpy';
        if (await streamFrom(renpyPkg.entries, loadId, renpyPkg.index)) {
          setLoadedTitle(name, "Ren'Py · " + sizeLabel(file.size));
          msg("Running Ren'Py archive " + file.name + '.');
          showStream();
          return;
        }
      }
      const rpgProject = inspectRpgMaker(arcNames);
      const streamIndex = webEngine?.index || rpgProject?.index || findStreamIndex(arcNames);
      if (streamIndex) {
        if (!canSW()) throw new Error('Archive streaming requires HTTPS or localhost.');
        if (webEngine?.system) activeEngineSystem = webEngine.system;
        else if (rpgProject) activeEngineSystem = 'rpgm';
        if (await streamFrom(entries, loadId, streamIndex)) {
          const engLabel = webEngine?.name || (rpgProject ? 'RPGM' : ext.toUpperCase());
          setLoadedTitle(name, engLabel + ' · ' + sizeLabel(file.size));
          msg('Streaming ' + engLabel + ' from ' + file.name + '.');
          showStream();
          return;
        }
      }
      throw new Error(ext === 'rpa'
        ? file.name + ' contains unpacked assets without .rpy/.rpyc scripts. Select the full Ren\'Py game folder instead.'
        : 'No playable web entry or Ren\'Py scripts found inside ' + file.name + '.');
    }

    if (ext === '7z') {
      const buf = await readFileBuffer(file, loadId, 'Reading 7z archive');
      const rawArcEntries = await extract7zEntries(buf, pct => msg('Unpacking 7z archive — ' + pct + '%', true, 'info', { done: pct, total: 100 }), () => loadId !== loadSequence);
      if (loadId !== loadSequence) return;
      const expanded7z = (!selectedCore && DR)
        ? await DR.expandDesktopContainers(rawArcEntries, { ensureJSZip, onProgress: t => msg(t, true) })
        : { entries: rawArcEntries };
      if (loadId !== loadSequence) return;
      const arcEntries = expanded7z.entries;
      const arcNames = arcEntries.map(e => e.name);
      const webEngine = !selectedCore ? inspectWebEngine(arcNames) : null;
      if (!selectedCore && !webEngine && DR?.hasRenpyDesktopProject(arcNames)) {
        if (!canSW()) throw new Error('Desktop Ren\'Py streaming requires HTTPS or localhost.');
        const renpyPkg = DR.prepareRenpyDesktopEntries(arcEntries, titleName);
        activeEngineSystem = 'renpy';
        if (await streamFrom(renpyPkg.entries, loadId, renpyPkg.index)) {
          setLoadedTitle(name, "Ren'Py · " + sizeLabel(file.size));
          msg("Running Ren'Py script from " + file.name + '.');
          showStream();
          return;
        }
      }
      const desktopEngine = !selectedCore && !webEngine ? inspectDesktopEngine(arcNames) : null;
      if (desktopEngine) throw new Error(desktopEngine.message);
      if (isDesktopRpgMaker(arcNames)) throw new Error(desktopRpgMakerMessage);
      if (webEngine?.system === 'rpgm' && webEngine.missing?.length) {
        throw new Error((webEngine.fullName || 'RPGM') + ' export is incomplete. Missing: ' + webEngine.missing.join(', '));
      }
      if (!webEngine && await openArchiveGame(arcEntries, selectedCore, loadId)) return;
      const engine = webEngine || engineWebExport(arcEntries);
      const streamIndex = engine?.index || findStreamIndex(arcNames);
      if (streamIndex && canSW()) {
        if (engine?.system) activeEngineSystem = engine.system;
        if (await streamFrom(arcEntries, loadId, streamIndex)) {
          if (engine?.name) {
            setLoadedTitle(name, engine.name + ' · ' + sizeLabel(file.size));
            msg('Streaming ' + engine.name + ' build from ' + file.name + '.');
          }
          showStream();
          return;
        }
      }
      if (!selectedCore) {
        const chosen = await window.__retrotitlesSetup?.promptSystemChoice?.({ filename: file.name, ext: '7z', candidates: AMBIGUOUS_CANDIDATES.zip });
        if (chosen && await openArchiveGame(arcEntries, chosen, loadId)) return;
      }
      throw new Error('No playable ROM or web build (VN, Ren\'Py, Unity, RPGM, Unreal Engine) was found inside this 7z archive.');
    }

    if (ext === 'zip' && !arcadeRomZip) {
      msg('Inspecting ZIP contents…', true);
      const rawZipEntries = await zipEntries(file);
      if (loadId !== loadSequence) return;
      if (selectedCore) {
        if (await openArchiveGame(rawZipEntries, selectedCore, loadId)) return;
        msg('No supported ' + selectedCore + ' ROM found in this ZIP.', false, 'warn');
        return;
      }
      const expandedZip = DR
        ? await DR.expandDesktopContainers(rawZipEntries, { ensureJSZip, onProgress: t => msg(t, true) })
        : { entries: rawZipEntries };
      if (loadId !== loadSequence) return;
      entries = expandedZip.entries;
      const names = entries.map(entry => entry.name);
      const webEngine = inspectWebEngine(names);
      if (!webEngine && DR?.hasRenpyDesktopProject(names)) {
        if (!canSW()) throw new Error('Desktop Ren\'Py streaming requires HTTPS or localhost.');
        const renpyPkg = DR.prepareRenpyDesktopEntries(entries, titleName);
        activeEngineSystem = 'renpy';
        const streamed = await streamFrom(renpyPkg.entries, loadId, renpyPkg.index);
        if (!streamed || loadId !== loadSequence) return;
        setLoadedTitle(name, "Ren'Py · " + sizeLabel(file.size));
        msg("Running Ren'Py project from " + file.name + '.');
        showStream();
        return;
      }
      const desktopEngine = !webEngine ? inspectDesktopEngine(names) : null;
      if (desktopEngine) throw new Error(desktopEngine.message);
      if (isDesktopRpgMaker(names)) throw new Error(desktopRpgMakerMessage);
      const rpgProject = inspectRpgMaker(names);
      if (rpgProject?.missing.length) throw new Error((rpgProject.name || 'RPGM') + ' export incomplete. Missing: ' + rpgProject.missing.join(', '));
      if (rpgProject) {
        const missingScripts = await findMissingRpgMakerScripts(entries, rpgProject.index);
        if (loadId !== loadSequence) return;
        if (missingScripts.length) throw new Error(rpgProject.name + ' missing scripts: ' + missingScripts.join(', '));
        if (!canSW()) throw new Error('RPGM projects require HTTPS or localhost streaming.');
        activeEngineSystem = 'rpgm';
        const streamed = await streamFrom(entries, loadId, rpgProject.index);
        if (!streamed || loadId !== loadSequence) return;
        setLoadedTitle(name, 'RPGM · ' + sizeLabel(file.size));
        msg('Streaming RPGM project (' + rpgProject.name + ').');
        showStream(); return;
      }
      if (!webEngine && !findStreamIndex(names) && await openArchiveGame(entries, selectedCore, loadId)) return;
    }

    if (archiveZip) {
      if (!entries) entries = await zipEntries(file);
      if (loadId !== loadSequence) return;
      const engine = engineWebExport(entries);
      const streamIndex = engine?.index || findStreamIndex(entries.map(entry => entry.name));
      if (!streamIndex) {
        const chosen = await window.__retrotitlesSetup?.promptSystemChoice?.({
          filename: file.name,
          ext: 'zip',
          candidates: AMBIGUOUS_CANDIDATES.zip
        });
        if (chosen) {
          if (await openArchiveGame(entries, chosen, loadId)) return;
          if (['arcade', 'mame', 'dos'].includes(chosen)) {
            if (canSW() && await streamLocalFile(file, loadId)) {
              html = addCtl(await prepareRom(streamUrl, chosen, titleName, true, loadId), false);
              if (loadId !== loadSequence) return;
              showIsolationWarning(chosen); showStream(false, html); return;
            }
          }
        }
        msg('No browser start page or matching ROM was found in this ZIP.', false, 'warn');
        return;
      }
      const moduleBuild = await zipRequiresStreaming(entries, streamIndex);
      if (loadId !== loadSequence) return;
      if (engine || moduleBuild) {
        const buildName = engine?.name || 'JavaScript module';
        if (!canSW()) throw new Error(buildName + ' builds require HTTPS/localhost streaming.');
        if (engine?.system) activeEngineSystem = engine.system;
        const streamed = await streamFrom(entries, loadId, streamIndex);
        if (!streamed || loadId !== loadSequence) return;
        if (engine?.name) setLoadedTitle(name, engine.name + ' · ' + sizeLabel(file.size));
        msg('Streaming ' + buildName + ' build from ' + file.name + '.');
        showStream(); return;
      }
    }

    if (selectedCore === 'v86') {
      const streamed = canSW() && await streamLocalFile(file, loadId);
      if (loadId !== loadSequence) return;
      const src = streamed ? streamUrl : createGameObjectURL(file);
      html = addCtl(await prepareV86(src, file.name, file.size, streamed, loadId, titleName), false);
      if (loadId !== loadSequence) return;
      portable = false;
      setLoadedTitle(name, ENGINE_SYSTEM_LABELS.v86 + ' · ' + sizeLabel(file.size));
      msg('Booting ' + file.name + ' in ' + ENGINE_SYSTEM_LABELS.v86 + '.');
      if (streamed) showStream(false, html); else show(true);
      return;
    }

    if (selectedCore && canSW()) {
      if (!await streamLocalFile(file, loadId) || loadId !== loadSequence) return;
      html = addCtl(await prepareRom(streamUrl, selectedCore, titleName, true, loadId), false);
      if (loadId !== loadSequence) return;
      portable = false;
      msg('Ready (' + sizeLabel(file.size) + ') — streaming locally.');
      showIsolationWarning(selectedCore);
      showStream(false, html);
      return;
    }
    const effectiveThreshold = isIOSWebKit() ? 8 * 1024 * 1024 : STREAM_THRESHOLD;
    if (selectedCore && file.size >= effectiveThreshold) {
      const blobUrl = createGameObjectURL(file);
      html = addCtl(await prepareRom(blobUrl, selectedCore, titleName, true, loadId), false);
      if (loadId !== loadSequence) return;
      portable = false;
      msg('Ready (' + sizeLabel(file.size) + ') — local object stream.');
      showIsolationWarning(selectedCore);
      show(true);
      return;
    }
    if (ext === 'swf' && canSW() && (file.size >= 4 * 1024 * 1024 || isIOSWebKit())) {
      if (!await streamLocalFile(file, loadId) || loadId !== loadSequence) return;
      const ruffleUrl = await resolveRuffleUrl();
      html = addCtl(swfPage(streamUrl, true, ruffleUrl), true, activeControlScope, record?.system || selectedCore || 'default');
      portable = false;
      msg('Streaming SWF (' + sizeLabel(file.size) + ').');
      showStream(true, html);
      return;
    }
    if (archiveZip && file.size >= effectiveThreshold) {
      if (!canSW()) {
        throw new Error(isIOSWebKit()
          ? 'Large ZIP builds need Service Workers. On iPhone/iPad, open RetroTitles in Safari over HTTPS/localhost.'
          : 'Large ZIP files require HTTPS or localhost streaming.');
      }
      const streamed = await tryStream(file, loadId, entries);
      if (loadId !== loadSequence) return;
      if (!streamed) throw new Error('Could not stream ZIP.');
      msg('Streaming ' + file.name + '.'); showStream(); return;
    }
    const rarThreshold = isIOSWebKit() ? 32 * 1024 * 1024 : 128 * 1024 * 1024;
    if (ext === 'rar' && file.size >= rarThreshold) throw new Error('Large RAR files must be unpacked locally and opened via Folder mode.');
    if (archiveZip && !$('sf').checked) {
      const streamed = await tryStream(file, loadId, entries);
      if (loadId !== loadSequence) return;
      if (streamed) { msg('Streaming ' + file.name + '.'); showStream(); return; }
    }

    if (archiveZip) {
      loadedHtml = await fromZip(await readFileBuffer(file, loadId, 'Reading ZIP archive'), loadId);
      open = !portable;
    } else if (ext === 'rar') {
      const archiveBuffer = await readFileBuffer(file, loadId, 'Reading RAR archive');
      const rawRarEntries = await extractRarEntries(archiveBuffer, loadId);
      if (loadId !== loadSequence) return;
      const expandedRar = (!selectedCore && DR)
        ? await DR.expandDesktopContainers(rawRarEntries, { ensureJSZip, onProgress: t => msg(t, true) })
        : { entries: rawRarEntries };
      if (loadId !== loadSequence) return;
      const rarEntries = expandedRar.entries;
      const rarNames = rarEntries.map(entry => entry.name);
      const rarWebEngine = !selectedCore ? inspectWebEngine(rarNames) : null;
      if (!selectedCore && !rarWebEngine && DR?.hasRenpyDesktopProject(rarNames)) {
        if (!canSW()) throw new Error('Desktop Ren\'Py streaming requires HTTPS or localhost.');
        const renpyPkg = DR.prepareRenpyDesktopEntries(rarEntries, titleName);
        activeEngineSystem = 'renpy';
        const streamed = await streamFrom(renpyPkg.entries, loadId, renpyPkg.index);
        if (!streamed || loadId !== loadSequence) return;
        setLoadedTitle(name, "Ren'Py · " + sizeLabel(file.size));
        msg("Running Ren'Py script from " + file.name + '.');
        showStream();
        return;
      }
      const rarDesktopEngine = !selectedCore && !rarWebEngine ? inspectDesktopEngine(rarNames) : null;
      if (rarDesktopEngine) throw new Error(rarDesktopEngine.message);
      if (isDesktopRpgMaker(rarNames)) throw new Error(desktopRpgMakerMessage);
      if (!rarWebEngine && await openArchiveGame(rarEntries, selectedCore, loadId)) return;
      const rpgProject = inspectRpgMaker(rarNames);
      if (rpgProject?.missing.length) throw new Error((rpgProject.name || 'RPGM') + ' export incomplete. Missing: ' + rpgProject.missing.join(', '));
      if (rpgProject) {
        const missingScripts = await findMissingRpgMakerScripts(rarEntries, rpgProject.index);
        if (loadId !== loadSequence) return;
        if (missingScripts.length) throw new Error(rpgProject.name + ' missing scripts: ' + missingScripts.join(', '));
      }
      const rarEngine = rarWebEngine || engineWebExport(rarEntries);
      const rarIndex = rarEngine?.index || rpgProject?.index || findStreamIndex(rarNames);
      if (!rarIndex) {
        msg('No supported ROM or browser build was found in this RAR.', false, 'warn');
        return;
      }
      const rarModuleBuild = await zipRequiresStreaming(rarEntries, rarIndex);
      if (loadId !== loadSequence) return;
      if (canSW() && (rpgProject || rarEngine || rarModuleBuild || file.size >= 4 * 1024 * 1024 || isIOSWebKit())) {
        if (rarEngine?.system) activeEngineSystem = rarEngine.system;
        else if (rpgProject) activeEngineSystem = 'rpgm';
        const streamed = await streamFrom(rarEntries, loadId, rarIndex);
        if (!streamed || loadId !== loadSequence) return;
        const rarName = rarEngine?.name || (rpgProject ? 'RPGM' : 'RAR build');
        if (rarEngine?.name || rpgProject) setLoadedTitle(name, rarName + ' · ' + sizeLabel(file.size));
        msg('Streaming ' + rarName + ' from ' + file.name + '.');
        showStream();
        return;
      }
      if (rpgProject || rarEngine || rarModuleBuild) {
        throw new Error(isIOSWebKit()
          ? 'This RAR build requires Service Workers. Open RetroTitles in Safari on iPhone/iPad over HTTPS/localhost.'
          : (rarEngine?.name || rpgProject?.name || 'JavaScript module') + ' builds require HTTPS/localhost streaming.');
      }
      const rarFiles = {};
      for (const entry of rarEntries) {
        const blob = await entry.get(), bytes = new Uint8Array(await blob.arrayBuffer());
        rarFiles[entry.name] = { name: entry.name, async: type => type === 'string' ? new TextDecoder().decode(bytes) : type === 'base64' ? b64(bytes) : bytes.slice().buffer };
      }
      loadedHtml = await build({ files: rarFiles }, loadId);
      open = !portable;
    } else if (ext === 'js') {
      loadedHtml = wrapJS(await readFileText(file, loadId, 'Reading JavaScript title'));
    } else if (ext === 'html' || ext === 'htm') {
      const rawHtml = await readFileText(file, loadId, 'Reading HTML title');
      const htmlEngine = detectHtmlEngine(rawHtml);
      if (htmlEngine) {
        activeEngineSystem = htmlEngine.system;
        titleType = htmlEngine.name;
        setLoadedTitle(name, htmlEngine.name + ' · ' + sizeLabel(file.size));
      }
      loadedHtml = await inlineLive2dForStandaloneHtml(rawHtml);
    } else if (ext === 'swf') {
      const ruffleUrl = await resolveRuffleUrl();
      if (file.size >= 4 * 1024 * 1024) {
        loadedHtml = swfPage(createGameObjectURL(file), false, ruffleUrl, true);
        portable = false;
        open = true;
      } else {
        loadedHtml = swfPage(b64(await readFileBuffer(file, loadId, 'Reading SWF title')), false, ruffleUrl);
      }
    } else if (ext === 'py') {
      const pyUrl = await resolvePyodideUrl();
      loadedHtml = pyPage(await readFileText(file, loadId, 'Reading Python title'), pyUrl);
      open = true;
    } else if (['rpgmvp', 'rpgmvo', 'rpgmvm', 'rpgm'].includes(ext)) {
      throw new Error('This is a single RPGM asset. Drop the full exported web folder or ZIP.');
    } else if (selectedCore) {
      loadedHtml = await prepareRom(b64(await readFileBuffer(file, loadId, 'Reading ROM')), selectedCore, titleName, false, loadId);
      open = true;
    } else {
      throw new Error('Unsupported file type: .' + ext);
    }

    if (loadId !== loadSequence) return;
    html = loadedHtml;
    if (ctl) html = addCtl(html, !selectedCore, activeControlScope, record?.system || selectedCore || 'default');
    $('ctl').hidden = !customControlsAvailable;
    msg('Ready: ' + titleType + ' — ' + file.name);
    if (selectedCore) showIsolationWarning(selectedCore);
    show(open);
  } catch (e) {
    if (loadId === loadSequence) msg(e.message, false, 'error');
  } finally {
    if (loadId === loadSequence && $('stage').style.display === 'none') setPlayLoading(false);
  }
}

$('drop').onclick = e => { if (!e.target.closest('button, label, input')) $('f').click(); };
$('drop')?.querySelector('.lp-primary')?.addEventListener('click', () => $('f').click());

async function ingestAndLoad(file, source) {
  try { await load(file, { source }); }
  catch (error) { msg('Could not open ' + file.name + ': ' + error.message, false, 'error'); }
}

$('f').onchange = e => { const file = e.target.files[0]; e.target.value = ''; if (file) ingestAndLoad(file, 'picker'); };
$('fb').onclick = async () => {
  if (!window.showDirectoryPicker) { $('fd').click(); return; }
  try {
    const handle = await window.showDirectoryPicker({ mode: 'read' }), items = await filesFromDirectoryHandle(handle);
    if (!items.length) { msg('The selected folder is empty.'); return; }
    const files = items.map(item => item.file), paths = items.map(item => item.path), loadId = ++loadSequence;
    const saved = await window.__retrotitlesIngestFiles(items, { source: 'file-handle', onProgress: reportIngestProgress });
    const folderName = (paths[0] || handle.name || '').split('/')[0];
    const folderRecord = folderName ? { path: folderName, name: folderName } : null;
    if (folderRecord) window.__retrotitlesMarkPlayed?.(folderRecord);
    if (loadId === loadSequence) await loadFolder(files, paths, loadId, { record: folderRecord || saved?.[0] || null });
  } catch (error) { if (error.name !== 'AbortError') msg('Could not open folder: ' + error.message, false, 'error'); }
};
$('fd').onchange = e => {
  const files = Array.from(e.target.files), paths = files.map(file => file.webkitRelativePath || file.name); e.target.value = '';
  if (!files.length) return;
  if (isIOSWebKit() && files.length > 1 && paths.every(p => !p.includes('/')) && files.some(f => /^index\.html?$/i.test(f.name))) {
    msg('iOS Files flattened subfolder paths. For multi-folder HTML5 or RPGM games on iPhone/iPad, select the .zip archive instead.', false, 'warn');
  }
  const loadId = ++loadSequence;
  window.__retrotitlesIngestFiles(files, { source: 'folder', onProgress: reportIngestProgress })
    .then(() => {
      const folderName = (paths[0] || '').split('/')[0];
      const folderRecord = folderName ? { path: folderName, name: folderName } : null;
      if (folderRecord) window.__retrotitlesMarkPlayed?.(folderRecord);
      if (loadId === loadSequence) loadFolder(files, paths, loadId, { record: folderRecord });
    })
    .catch(error => msg('Could not add folder files: ' + error.message, false, 'error'));
};

$('drop').ondragover = e => { e.preventDefault(); $('drop').classList.add('is-over'); };
$('drop').ondragleave = () => $('drop').classList.remove('is-over');
$('drop').ondrop = async e => {
  e.preventDefault(); $('drop').classList.remove('is-over');
  try {
    msg('Scanning dropped files…', true, 'info', { done: 0, total: 0 }, false);
    const items = await filesFromDrop(e.dataTransfer);
    const files = items.map(item => item.file), paths = items.map(item => item.path);
    if (!files.length) { msg('No files found in drop.'); return; }
    if (files.length > 1) {
      if (paths.some(path => path.includes('/'))) {
        const loadId = ++loadSequence;
        await window.__retrotitlesIngestFiles(items, { source: 'drag-drop', onProgress: reportIngestProgress });
        const folderName = (paths[0] || '').split('/')[0];
        const folderRecord = folderName ? { path: folderName, name: folderName } : null;
        if (folderRecord) window.__retrotitlesMarkPlayed?.(folderRecord);
        if (loadId === loadSequence) await loadFolder(files, paths, loadId, { record: folderRecord });
      } else {
        await window.__retrotitlesIngestFiles(items, { source: 'drag-drop', onProgress: reportIngestProgress });
        const cueFile = files.find(f => /\.cue$/i.test(f.name));
        if (cueFile) await loadFolder(files, files.map(f => f.name));
        else msg('Added ' + files.length + ' files to your Library.');
      }
      return;
    }
    const file = files[0];
    if (paths[0] && paths[0].includes('/')) {
      const loadId = ++loadSequence;
      await window.__retrotitlesIngestFiles(items, { source: 'drag-drop', onProgress: reportIngestProgress });
      const folderName = (paths[0] || '').split('/')[0];
      const folderRecord = folderName ? { path: folderName, name: folderName } : null;
      if (folderRecord) window.__retrotitlesMarkPlayed?.(folderRecord);
      if (loadId === loadSequence) await loadFolder(files, paths, loadId, { record: folderRecord });
    } else {
      await load(file, { source: 'drag-drop' });
    }
  } catch (error) { msg('Could not add dropped files: ' + error.message, false, 'error'); }
};

window.addEventListener('message', event => {
  if (event.source === $('fr').contentWindow && event.data?.type === 'rt-controls-ready') {
    const showControls = shouldShowTouchControls();
    if (customControlsAvailable) {
      setTouchControlsActive(showControls);
      $('fr').contentWindow.postMessage(showControls ? 'gr-show' : 'gr-hide', '*');
    }
    $('fr').contentWindow.postMessage({ type: 'rt-touch-overlay', enabled: showControls }, '*');
    sendSafeAreaToFrame();
    syncGameSettings(); return;
  }
  if (event.source === $('fr').contentWindow && event.data?.type === 'rt-controls-save') {
    const { scope, mapping } = event.data;
    if (!isSafeObjKey(scope) || scope !== activeControlScope || !mapping || typeof mapping !== 'object' || Array.isArray(mapping)) return;
    const safeMapping = {};
    for (const [action] of controlActions) {
      if (!isSafeObjKey(action) || !Object.prototype.hasOwnProperty.call(mapping, action)) continue;
      const val = mapping[action];
      if (typeof val === 'string') safeMapping[action] = val.slice(0, 32);
      else if (val && typeof val === 'object' && !Array.isArray(val)) {
        safeMapping[action] = {
          key: typeof val.key === 'string' ? val.key.slice(0, 32) : '',
          alt: typeof val.alt === 'string' ? val.alt.slice(0, 32) : '',
          pad: typeof val.pad === 'string' ? val.pad.slice(0, 32) : ''
        };
      }
    }
    controlMappings[scope] = safeMapping;
    if (writeStoredValue('retrotitles-control-mappings', JSON.stringify(controlMappings))) {
      if ($('tab-controls').getAttribute('aria-selected') === 'true' && controlScope() === scope) renderKeyboardMappings();
    }
    return;
  }
  if (event.source === $('fr').contentWindow && event.data?.type === 'rt-prefs-save') {
    if (CM && event.data.prefs && typeof event.data.prefs === 'object' && !Array.isArray(event.data.prefs)) {
      inputPrefs = CM.savePrefs(event.data.prefs);
      syncMovementModeUI();
      renderControllerStatus();
    }
    return;
  }
  if (event.source === $('fr').contentWindow && event.data?.type === 'rt-controls-layout-save') {
    const { scope, layout } = event.data;
    if (!isSafeObjKey(scope) || scope !== activeControlScope || !layout || typeof layout !== 'object' || Array.isArray(layout)) return;
    const safeLayout = {};
    for (const key of ['stick', 'pad', 'a', 'b', 'x', 'y', 'l1', 'r1', 'select', 'start']) {
      const position = Object.prototype.hasOwnProperty.call(layout, key) ? layout[key] : null;
      if (!position || !Number.isFinite(Number(position.x)) || !Number.isFinite(Number(position.y))) continue;
      safeLayout[key] = { x: Math.max(4, Math.min(96, Number(position.x))), y: Math.max(6, Math.min(94, Number(position.y))) };
    }
    controlLayouts[scope] = safeLayout;
    writeStoredValue('retrotitles-touch-layouts', JSON.stringify(controlLayouts));
    return;
  }
  if (event.source !== $('fr').contentWindow || event.data?.type !== 'rt-emulator-failed' || !activeRom || event.data.runId !== activeRom.loadId) return;
  const current = activeRom.cores.indexOf(activeRom.coreId), alternate = activeRom.cores[current + 1];
  if (alternate) {
    msg('Retrying with alternate core…', false, 'warn');
    activeRom.coreId = alternate;
    const page = romPage(activeRom.source, activeRom.system, activeRom.title, activeRom.streamed, alternate, activeRom.biosPath, activeRom.runtimeRoot);
    html = activeRom.streamed ? addCtl(page, false) : page;
    if (activeRom.streamed) showStream(false, html); else show(true);
    return;
  }
  const failure = 'Core failed to initialize. Check system choice or BIOS in Setup & Runtimes.';
  window.__retrotitlesLog?.('error', 'All available cores failed for ' + activeRom.system + ': ' + (event.data.reason || 'Unknown error'), 'runtime');
  msg(failure, false, 'error');
});

$('run').onclick = restartCurrentGame;
$('delete-all-data').addEventListener('click', clearAllLocalData);
$('close-game').onclick = () => {
  setTheaterMode(false);
  cleanupGame();
  resetTouchControls();
  $('title-name').textContent = 'Local title';
  $('title-size').textContent = '';
  msg('Session closed.');
};
$('load-cancel').onclick = cancelCurrentLoad;
$('play-loading-cancel')?.addEventListener('click', cancelCurrentLoad);
$('ctl').onclick = () => setTouchControlsPreference(!touchControlsOn);
$('play-touch-toggle').addEventListener('click', () => setTouchControlsPreference(!touchControlsOn));
$('fs').onclick = toggleFullscreen;
$('fs-exit').onclick = exitFullscreen;
