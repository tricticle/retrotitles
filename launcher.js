const $ = id => document.getElementById(id);
let html = '', name = 'Title', portable = true;

const {
  inspectRpgMaker,
  isDesktopRpgMaker,
  inspectGodotWeb,
  findStreamIndex,
  findMissingRpgMakerScripts,
  extract7zEntries,
  filesFromDrop,
  filesFromDirectoryHandle
} = window.__retrotitlesCompatibility;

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
  if (!progress) window.__retrotitlesLog?.(level, text, 'app');
  if (busyWarningTimer) clearTimeout(busyWarningTimer);
  if (busy) {
    busyWarningTimer = setTimeout(() => {
      if (output.getAttribute('aria-busy') !== 'true') return;
      const warning = 'Still processing after 90 seconds. Large files can take time; open Console to inspect details.';
      textOutput.textContent = warning;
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
const HEAD = '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>retrotitles</title>';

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
  cso: 'psp', prx: 'psp', elf: 'psp', conf: 'dos'
};

const AMBIGUOUS_CANDIDATES = {
  bin: ['psx', 'segaMD', 'segaCD', 'segaSaturn', 'atari2600', '3do'],
  cue: ['psx', 'segaCD', 'segaSaturn', 'pce', '3do'],
  iso: ['psp', 'psx', 'segaCD', '3do', 'dos'],
  chd: ['psx', 'segaCD', 'segaSaturn', 'arcade', 'mame'],
  img: ['psx', 'dos', 'segaCD'],
  ccd: ['psx', 'segaCD'],
  tap: ['c64', 'fuse', 'cap32'],
  dsk: ['cap32', 'crocods', 'fuse', 'amiga'],
  exe: ['dos'],
  com: ['dos'],
  bat: ['dos'],
  zip: ['arcade', 'mame', 'dos', 'nes', 'snes', 'gba', 'segaMD']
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
const systemCores = system => SYSTEM_CORES[system] || [system];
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

const wrapJS = js => HEAD + '<style>html,body{margin:0;height:100%;background:#080a0e;overflow:hidden}canvas{display:block;margin:0 auto;max-width:100%}</style></head><body><canvas id="canvas" width="800" height="600"></canvas><script>\n' + esc(js) + '\n<\/script></body></html>';

const swfPage = (source, streamed = false, runtimeUrl = 'runtime/ruffle/ruffle.js') => {
  const failure = 'Could not load Ruffle runtime from ' + runtimeUrl;
  return HEAD + '<style>html,body{margin:0;height:100%;background:#080a0e}#c{width:100%;height:100%}</style><script src="' + runtimeUrl + '" crossorigin="anonymous" onerror=\'document.addEventListener("DOMContentLoaded",()=>{document.body.textContent=' + JSON.stringify(failure) + '})\'><\/script></head><body><div id="c"></div><script>\naddEventListener("load",()=>{const p=RufflePlayer.newest().createPlayer();p.style.cssText="width:100%;height:100%";document.getElementById("c").appendChild(p);p.ruffle().load(' + (streamed ? '{url:' + JSON.stringify(source) + '}' : '{data:Uint8Array.from(atob(' + JSON.stringify(source) + '),c=>c.charCodeAt(0))}') + ')});\n<\/script></body></html>';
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
function readStoredObject(key, fallback) {
  const value = readStoredValue(key, '');
  if (!value) return fallback;
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : fallback;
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
function emulatorOptions(system) {
  const options = {
    shader: shaderForSystem(system),
    vsync: displaySettings.vsync ? 'enabled' : 'disabled',
    fps: displaySettings.performanceOverlay ? 'show' : 'hide'
  };
  if (displaySettings.renderer === 'webgl2') options.webgl2Enabled = 'enabled';
  if (hasTouchInput()) options['virtual-gamepad'] = touchControlsEnabled ? 'enabled' : 'disabled';
  return options;
}

async function checkRuntimeAssets(system, cores) {
  let root = await resolveRuntimeRoot();
  const tryProbeCores = async baseRoot => {
    const corePaths = cores.map(core => baseRoot + 'cores/' + core + (requiresSharedArrayBuffer(system) ? '-thread' : '') + '-wasm.data');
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

  let available = await tryProbeCores(root);
  if (!available.length && root.startsWith('runtime/')) {
    window.__retrotitlesLog?.('warn', 'Local core unavailable for ' + system + '; trying CDN fallback.', 'runtime');
    root = 'https://cdn.emulatorjs.net/stable/data/';
    available = await tryProbeCores(root);
  }
  if (!available.length) throw new Error('Could not load emulator core for ' + system + '. Check Setup & Runtimes.');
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
  const monitorFn = function (runId) {
    const workers = [], originalWorker = window.Worker;
    if (originalWorker) window.Worker = function () { const worker = new originalWorker(...arguments); workers.push(worker); return worker; };
    window.Worker && (window.Worker.prototype = originalWorker.prototype);
    window.__rtCleanup = () => {
      workers.forEach(worker => worker.terminate());
      if (window.EJS_emulator) { window.EJS_emulator.game = null; window.EJS_emulator.config = null; window.EJS_emulator = null; }
    };
    let failed = false, frames = 0;
    const report = reason => { if (failed) return; failed = true; parent.postMessage({ type: 'rt-emulator-failed', reason: String(reason || 'Emulator could not start.'), core: window.EJS_core, runId }, '*'); };
    const frame = () => { frames++; if (frames === 1) parent.postMessage({ type: 'rt-emulator-frame', runId }, '*'); };
    const watch = (prototype, names) => {
      if (!prototype) return;
      names.forEach(name => {
        const original = prototype[name];
        if (typeof original === 'function') prototype[name] = function () { frame(); return original.apply(this, arguments); };
      });
    };
    [window.WebGLRenderingContext?.prototype, window.WebGL2RenderingContext?.prototype].forEach(prototype => watch(prototype, ['drawArrays', 'drawElements']));
    watch(window.CanvasRenderingContext2D?.prototype, ['putImageData', 'drawImage']);
    let currentDisplaySettings = null;
    const observedCanvasParents = new WeakSet();
    let canvasSizeObserver = null;
    const applyDisplaySettingsToCanvases = () => {
      const settings = currentDisplaySettings || {};
      document.querySelectorAll('canvas').forEach(canvas => {
        const parent = canvas.parentElement;
        const bounds = parent?.getBoundingClientRect();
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
        canvas.style.imageRendering = settings.upscaleFilter === 'nearest' ? 'pixelated' : 'auto';
        canvas.style.width = Math.round(width) + 'px';
        canvas.style.height = Math.round(height) + 'px';
        canvas.style.display = 'block';
        canvas.style.margin = 'auto';
        if (parent && canvasSizeObserver && !observedCanvasParents.has(parent)) {
          observedCanvasParents.add(parent);
          canvasSizeObserver.observe(parent);
        }
      });
    };
    if (typeof ResizeObserver === 'function') canvasSizeObserver = new ResizeObserver(applyDisplaySettingsToCanvases);
    const applyDisplaySettings = event => {
      if (event.source !== parent || event.data?.type !== 'rt-display-settings') return;
      currentDisplaySettings = event.data.settings || {};
      applyDisplaySettingsToCanvases();
    };
    window.addEventListener('message', applyDisplaySettings);
    window.addEventListener('resize', applyDisplaySettingsToCanvases);
    new MutationObserver(applyDisplaySettingsToCanvases).observe(document.documentElement, { childList: true, subtree: true });
    window.addEventListener('error', event => report(event.message || 'The emulator reported a loading error.'));
    window.addEventListener('unhandledrejection', event => report(event.reason?.message || event.reason || 'The emulator failed while loading.'));
    const started = Date.now();
    const timer = setInterval(() => {
      const error = document.querySelector('.ejs_error_text');
      if (error) { clearInterval(timer); report(error.textContent || 'The emulator reported a loading error.'); return; }
      if (Date.now() - started > 10000 && frames === 0) { clearInterval(timer); report('No emulator frame was rendered within 10 seconds.'); }
    }, 500);
    addEventListener('pagehide', () => { clearInterval(timer); window.__rtCleanup(); });
  };

  return HEAD + '<style>html,body{margin:0;height:100%;background:transparent}#game{width:100%;height:100%}</style></head><body><div id="game"></div><script>\n(' + bustFn.toString() + ')(' + JSON.stringify(EMULATORJS_VERSION) + ');EJS_player="#game";EJS_core=' + JSON.stringify(coreId) + ';EJS_threads=' + JSON.stringify(shared) + '&&window.crossOriginIsolated;EJS_gameName=' + JSON.stringify(n) + ';EJS_pathtodata=' + JSON.stringify(root) + ';EJS_startOnLoaded=true;EJS_defaultOptions=' + JSON.stringify(emulatorOptions(system)) + ';EJS_gameUrl=' + JSON.stringify(streamed ? source : 'data:application/octet-stream;base64,' + source) + ';EJS_biosUrl=' + JSON.stringify(biosPath ? new URL(biosPath, location.href).href : '') + ';EJS_ready=function(){parent.postMessage({type:"rt-emulator-ready",runId:' + loadSequence + '},"*")};(' + monitorFn.toString() + ')(' + loadSequence + ');\n<\/script><script src="' + runtimeAssetUrl(root + 'loader.js') + '" crossorigin="anonymous" onerror=\'document.getElementById("game").textContent=' + JSON.stringify(failure) + ';parent.postMessage({type:"rt-emulator-failed",reason:' + JSON.stringify(failure) + ',runId:' + loadSequence + '},"*")\'><\/script></body></html>';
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
  const failure = 'Could not load Pyodide runtime from ' + runtimeUrl;
  return HEAD + '<style>html,body{margin:0;background:#0e1015;color:#e8ecf2;font:13px ui-monospace,monospace}canvas{display:block;margin:0 auto;max-width:100%;background:#000}pre{margin:8px;white-space:pre-wrap}</style><script src="' + runtimeUrl + '" crossorigin="anonymous" onerror=\'document.addEventListener("DOMContentLoaded",()=>{document.getElementById("o").textContent=' + JSON.stringify(failure) + '})\'><\/script></head><body><canvas id="cv" width="800" height="600"></canvas><pre id="o">Loading Python…\n</pre><script>\nconst CODE=' + JSON.stringify(code).replace(/</g, '\\u003c') + ';\n(async()=>{const o=document.getElementById("o");const w=t=>o.textContent+=t+"\\n";try{const py=await loadPyodide({stdout:w,stderr:w});py.canvas.setCanvas2D(document.getElementById("cv"));await py.loadPackagesFromImports(CODE);o.textContent="";await py.runPythonAsync(CODE)}catch(e){w(String(e))}})();\n<\/script></body></html>';
};

const norm = p => { const o = []; p.replace(/\\/g, '/').split('/').forEach(s => { if (s === '..') o.pop(); else if (s && s !== '.') o.push(s); }); return o.join('/'); };
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', mp4: 'video/mp4', webm: 'video/webm', wasm: 'application/wasm', m4a: 'audio/mp4', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf', txt: 'text/plain', xml: 'application/xml', mjs: 'text/javascript', js: 'text/javascript', json: 'application/json', css: 'text/css', html: 'text/html', cue: 'text/plain', m3u: 'text/plain', ccd: 'text/plain', pck: 'application/octet-stream' };
const mimeOf = n => MIME[n.split('.').pop().toLowerCase()] || 'application/octet-stream';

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
  const idx = names.filter(n => /(^|\/)index\.html?$/i.test(n)).sort((a, b) => a.split('/').length - b.split('/').length)[0];
  if (!idx) throw new Error('No start page was found in this archive.');
  const base = idx.includes('/') ? idx.slice(0, idx.lastIndexOf('/') + 1) : '';
  const raw = await z.files[idx].async('string');
  if (names.some(n => /\.loader\.js$/i.test(n))) {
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
  const doc = new DOMParser().parseFromString(raw, 'text/html');
  if (doc.querySelector('script[type="module"],link[rel~="modulepreload"]')) throw new Error('This archive uses JS modules and requires local streaming.');
  const resources = [...doc.querySelectorAll('link[rel~=stylesheet],script[src],img[src],audio[src],video[src],source[src]')];
  for (let i = 0; i < resources.length; i++) {
    if (loadId !== loadSequence) throw new DOMException('Load canceled', 'AbortError');
    const element = resources[i], tag = element.tagName.toLowerCase(), attribute = tag === 'link' ? 'href' : 'src', ref = element.getAttribute(attribute), path = zipAssetPath(ref, base), file = find(ref);
    if (path && !file && ['link', 'script'].includes(tag)) throw new Error('Missing ' + (tag === 'link' ? 'stylesheet' : 'script') + ': ' + ref);
    if (file && tag === 'link') { const style = doc.createElement('style'); style.textContent = await file.async('string'); element.replaceWith(style); }
    else if (file && tag === 'script') { const script = doc.createElement('script'); if (element.type) script.type = element.type; script.textContent = esc(await file.async('string')); element.replaceWith(script); }
    else if (file) element.setAttribute(attribute, 'data:' + mimeOf(file.name) + ';base64,' + await file.async('base64'));
    msg('Embedding archive assets — ' + (i + 1) + ' of ' + resources.length, true, 'info', { done: i + 1, total: resources.length });
  }
  return '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
}

/* ==================== MODERN DARK-GRAPHITE TOUCH CONTROLLER ==================== */
const CTRL_FN = function (scope, fallbackScope, configuredMap, configuredLayout) {
  if (window.__grcLoader) return; window.__grcLoader = true;
  function createControls() {
    if (window.__grc) return; window.__grc = true;
    var SP = { ArrowUp: [38, 'ArrowUp', 'ArrowUp'], ArrowDown: [40, 'ArrowDown', 'ArrowDown'], ArrowLeft: [37, 'ArrowLeft', 'ArrowLeft'], ArrowRight: [39, 'ArrowRight', 'ArrowRight'], Space: [32, 'Space', ' '], Enter: [13, 'Enter', 'Enter'], Shift: [16, 'ShiftLeft', 'Shift'], Control: [17, 'ControlLeft', 'Control'], Escape: [27, 'Escape', 'Escape'], Tab: [9, 'Tab', 'Tab'] };
    var NAMES = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'W', 'A', 'S', 'D', 'I', 'J', 'K', 'L', 'U', 'Space', 'Enter', 'Shift', 'Control', 'Escape', 'Tab', 'Z', 'X', 'C', 'V', 'E', 'Q', 'F', 'R', '1', '2', '3', '4'];
    var ACT = [['up', 'Up'], ['down', 'Down'], ['left', 'Left'], ['right', 'Right'], ['a', 'A'], ['b', 'B'], ['x', 'X'], ['y', 'Y'], ['start', 'Start']];
    var DEF = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', a: 'Space', b: 'Z', x: 'X', y: 'C', start: 'Enter' };
    var map = {}, k; for (k in DEF) map[k] = DEF[k];
    var scopeName = scope || 'default', savedMaps = {}, sv = configuredMap || null;
    var layoutKeys = ['pad', 'a', 'b', 'x', 'y', 'start'], controlElements = {}, layout = {}, layoutMode = false, doneButton = null;
    layoutKeys.forEach(function (key) { var saved = configuredLayout && configuredLayout[key]; if (saved && Number.isFinite(Number(saved.x)) && Number.isFinite(Number(saved.y))) layout[key] = { x: Math.max(4, Math.min(96, Number(saved.x))), y: Math.max(6, Math.min(94, Number(saved.y))) }; });
    if (!sv) {
      try { savedMaps = JSON.parse(localStorage.getItem('retrotitles-control-mappings') || '{}') || {}; } catch (e) {}
      sv = savedMaps[scopeName] || savedMaps[fallbackScope || ''] || savedMaps.default || null;
      if (!sv) try { sv = JSON.parse(localStorage.getItem('gr-keys')); } catch (e) {}
    }
    if (sv) for (k in sv) if (map[k] && NAMES.indexOf(sv[k]) > -1) map[k] = sv[k];
    function save() {
      savedMaps[scopeName] = map;
      try {
        if (scopeName === 'default') localStorage.setItem('gr-keys', JSON.stringify(map));
        localStorage.setItem('retrotitles-control-mappings', JSON.stringify(savedMaps));
      } catch (e) { parent.postMessage({ type: 'rt-controls-save', scope: scopeName, mapping: map }, '*'); }
    }
    function spec(n) { if (SP[n]) return { keyCode: SP[n][0], code: SP[n][1], key: SP[n][2] }; if (/^[0-9]$/.test(n)) return { keyCode: n.charCodeAt(0), code: 'Digit' + n, key: n }; return { keyCode: n.charCodeAt(0), code: 'Key' + n, key: n.toLowerCase() }; }
    function target() { var a = document.activeElement; if (a && a !== document.body && a !== document.documentElement) return a; return document.querySelector('canvas,ruffle-player,ruffle-embed') || document; }
    function fire(type, n) { var s = spec(n), e = new KeyboardEvent(type, { key: s.key, code: s.code, bubbles: true, cancelable: true }); ['keyCode', 'which'].forEach(function (p) { try { Object.defineProperty(e, p, { get: function () { return s.keyCode; } }); } catch (x) {} }); target().dispatchEvent(e); }
    var down = {}, actionPresses = {}, keyPresses = {}, pointerActions = new Map();
    function press(a) {
      var key = map[a]; if (!key) return;
      actionPresses[a] = (actionPresses[a] || 0) + 1;
      if (actionPresses[a] > 1) return;
      try { navigator.vibrate && navigator.vibrate(8); } catch (e) {}
      down[a] = key; var count = keyPresses[key] || 0; keyPresses[key] = count + 1; if (!count) fire('keydown', key);
    }
    function release(a) {
      if (!actionPresses[a]) return;
      if (actionPresses[a] > 1) { actionPresses[a]--; return; }
      delete actionPresses[a]; var key = down[a]; delete down[a]; var count = keyPresses[key] || 0;
      if (count <= 1) { delete keyPresses[key]; fire('keyup', key); } else keyPresses[key] = count - 1;
    }
    function setPointerActions(id, actions) {
      var next = new Set(actions), previous = pointerActions.get(id) || new Set();
      previous.forEach(function (action) { if (!next.has(action)) release(action); });
      next.forEach(function (action) { if (!previous.has(action)) press(action); });
      if (next.size) pointerActions.set(id, next); else pointerActions.delete(id);
    }
    function releasePointer(id) { setPointerActions(id, []); }
    function releaseAll() {
      pointerActions.forEach(function (actions, id) { releasePointer(id); });
      Object.keys(actionPresses).forEach(function (action) { actionPresses[action] = 1; release(action); });
    }
    function applyLayout() {
      Object.keys(controlElements).forEach(function (key) {
        var element = controlElements[key], position = layout[key];
        if (!position) { element.style.cssText = element.dataset.homeStyle || ''; return; }
        element.style.left = position.x + '%'; element.style.top = position.y + '%'; element.style.right = 'auto'; element.style.bottom = 'auto'; element.style.transform = 'translate(-50%, -50%)';
      });
    }
    function persistLayout() {
      var safeLayout = {}; layoutKeys.forEach(function (key) { var position = layout[key]; if (position) safeLayout[key] = { x: Math.max(4, Math.min(96, Number(position.x))), y: Math.max(6, Math.min(94, Number(position.y))) }; }); layout = safeLayout;
      try { var stored = JSON.parse(localStorage.getItem('retrotitles-touch-layouts') || '{}'); if (!stored || typeof stored !== 'object' || Array.isArray(stored)) stored = {}; stored[scopeName] = safeLayout; localStorage.setItem('retrotitles-touch-layouts', JSON.stringify(stored)); } catch (error) {}
      parent.postMessage({ type: 'rt-controls-layout-save', scope: scopeName, layout: safeLayout }, '*');
    }
    function beginDrag(element, key, event) {
      event.preventDefault(); var rect = element.getBoundingClientRect(), offsetX = event.clientX - (rect.left + rect.width / 2), offsetY = event.clientY - (rect.top + rect.height / 2), startX = event.clientX, startY = event.clientY, moved = false, pointerId = event.pointerId;
      try { element.setPointerCapture(pointerId); } catch (error) {}
      function move(next) {
        if (next.pointerId !== pointerId) return;
        var width = rect.width, height = rect.height, cx = Math.max(width / 2 + 4, Math.min(window.innerWidth - width / 2 - 4, next.clientX - offsetX)), cy = Math.max(height / 2 + 6, Math.min(window.innerHeight - height / 2 - 6, next.clientY - offsetY));
        layout[key] = { x: cx / window.innerWidth * 100, y: cy / window.innerHeight * 100 }; applyLayout(); if (Math.hypot(next.clientX - startX, next.clientY - startY) > 3) moved = true;
      }
      function finish(next) {
        if (next.pointerId !== pointerId) return; element.removeEventListener('pointermove', move); element.removeEventListener('pointerup', finish); element.removeEventListener('pointercancel', finish); element.removeEventListener('lostpointercapture', finish); if (moved) persistLayout();
      }
      element.addEventListener('pointermove', move); element.addEventListener('pointerup', finish); element.addEventListener('pointercancel', finish); element.addEventListener('lostpointercapture', finish);
    }
    function nudgeControl(key, dx, dy) {
      var position = layout[key], element = controlElements[key]; if (!position) { var rect = element.getBoundingClientRect(); position = { x: (rect.left + rect.width / 2) / window.innerWidth * 100, y: (rect.top + rect.height / 2) / window.innerHeight * 100 }; }
      layout[key] = { x: Math.max(4, Math.min(96, position.x + dx * 2)), y: Math.max(6, Math.min(94, position.y + dy * 2)) }; applyLayout(); persistLayout();
    }
    function setLayoutMode(enabled) {
      layoutMode = Boolean(enabled); root.classList.toggle('is-arranging', layoutMode); if (doneButton) doneButton.style.display = layoutMode ? 'flex' : 'none';
      if (layoutMode) { releaseAll(); pn.style.display = 'none'; doneButton.focus(); }
    }
    function bot(n) { return 'bottom:calc(' + n + 'px + env(safe-area-inset-bottom,0px));'; }
    var st = document.createElement('style');
    st.textContent = '#grc{--grc-size:clamp(50px,15vw,62px);position:fixed;inset:0;z-index:2147483647;pointer-events:none;display:none;font:700 13px system-ui,sans-serif;user-select:none;-webkit-user-select:none}#grc *{box-sizing:border-box;touch-action:none}.grb{position:absolute;display:flex;align-items:center;justify-content:center;pointer-events:auto;border:1px solid rgba(232,236,242,.26);border-radius:50%;background:rgba(19,22,28,.8);color:#e8ecf2;font:inherit;box-shadow:0 6px 20px rgba(0,0,0,.45),inset 0 0 0 1px rgba(255,255,255,.06);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);-webkit-tap-highlight-color:transparent;transition:transform 90ms ease,background-color 90ms ease}.grb.on,.grb:active{background:rgba(240,180,76,.92);color:#13161c;border-color:#ffe3a8;transform:scale(.95)}.grb:focus-visible{outline:2px solid #f0b44c;outline-offset:2px}.grdpad{left:max(14px,env(safe-area-inset-left,0px));' + bot(18) + 'width:clamp(118px,35vw,148px);height:clamp(118px,35vw,148px);border-color:rgba(232,236,242,.22);background:radial-gradient(circle,rgba(240,180,76,.22) 0 14%,rgba(26,30,38,.86) 15% 100%);touch-action:none}.grdpad-knob{position:absolute;left:50%;top:50%;width:38%;height:38%;transform:translate(-50%,-50%);border:1px solid rgba(240,180,76,.65);border-radius:50%;background:linear-gradient(145deg,#333946,#1d222c);box-shadow:0 3px 12px rgba(0,0,0,.5);pointer-events:none}.grbutton{width:var(--grc-size);height:var(--grc-size);font-size:15px}.grbutton[data-action="start"]{left:50%;' + bot(18) + 'width:68px;height:32px;transform:translateX(-50%);border-radius:6px;font-size:10px;letter-spacing:.08em}.grbutton[data-action="a"]{right:max(14px,env(safe-area-inset-right,0px));' + bot(18 + 62) + '}.grbutton[data-action="b"]{right:calc(var(--grc-size) + 24px);' + bot(18) + '}.grbutton[data-action="x"]{right:calc(var(--grc-size) + 24px);bottom:calc(18px + var(--grc-size,62px) + env(safe-area-inset-bottom,0px));}.grbutton[data-action="y"]{right:calc(var(--grc-size) * 2 + 34px);bottom:calc(18px + var(--grc-size,62px) * .52 + env(safe-area-inset-bottom,0px));}#grp{position:absolute;right:12px;top:calc(58px + env(safe-area-inset-top,0px));width:min(320px,calc(100vw - 24px));max-height:min(70vh,520px);overflow:auto;padding:16px;border:1px solid rgba(232,236,242,.16);border-radius:12px;background:#1a1e26;color:#e8ecf2;box-shadow:0 18px 48px rgba(0,0,0,.6);pointer-events:auto;display:none}#grp,#grp *{touch-action:auto}#grp [data-title]{margin:0 0 10px;font-size:14px}#grp label{display:flex;justify-content:space-between;align-items:center;gap:12px;min-height:40px;margin:0;border-top:1px solid rgba(232,236,242,.08);font-size:12px}#grp select,#grp button{min-height:36px;padding:0 10px;border:1px solid rgba(232,236,242,.16);border-radius:6px;background:#0e1015;color:#e8ecf2;font:inherit}#grp .gr-actions{display:flex;gap:8px;margin-top:12px}#grp .gr-actions button{flex:1}';
    document.head.appendChild(st);
    var layoutStyle = document.createElement('style');
    layoutStyle.textContent = '#grc.is-arranging:before{content:"Drag controls to reposition · tap Done when finished";position:fixed;z-index:0;top:calc(64px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);width:max-content;max-width:calc(100vw - 24px);padding:8px 13px;border:1px solid rgba(240,180,76,.45);border-radius:6px;background:rgba(14,16,21,.94);color:#e8ecf2;font:600 11px/1.3 system-ui,sans-serif;text-align:center;pointer-events:none}#grc.is-arranging .grb[data-control-key]{outline:2px dashed #f0b44c;outline-offset:3px;cursor:grab}#grc .gr-edit-done{position:fixed;z-index:2;font-size:12px;background:#f0b44c;color:#13161c;border-color:transparent}#grp .gr-arrange{display:flex;width:100%;min-height:38px;align-items:center;justify-content:center;margin:8px 0 0;padding:0 12px;border:1px solid rgba(240,180,76,.45);border-radius:6px;background:rgba(240,180,76,.14);color:#f0b44c;font:700 12px system-ui,sans-serif}#grp .gr-arrange-hint{margin:6px 0 10px;color:#8a94a6;font:11px/1.5 system-ui,sans-serif}';
    document.head.appendChild(layoutStyle);
    var root = document.createElement('div'); root.id = 'grc'; root.setAttribute('role', 'group'); root.setAttribute('aria-label', 'Touch game controls');
    function box(css, txt, tag) { var d = document.createElement(tag || 'div'); d.className = 'grb'; d.style.cssText = css; if (d.tagName === 'BUTTON') d.type = 'button'; if (txt) d.textContent = txt; root.appendChild(d); return d; }
    var base = box('', '', 'div'); base.className = 'grb grdpad'; base.setAttribute('role', 'group'); base.setAttribute('aria-label', 'Directional pad'); base.tabIndex = 0; base.dataset.controlKey = 'pad'; base.dataset.homeStyle = base.style.cssText; controlElements.pad = base;
    var knob = document.createElement('div'); knob.className = 'grdpad-knob'; knob.setAttribute('aria-hidden', 'true'); base.appendChild(knob);
    function mv(ev) { var rect = base.getBoundingClientRect(), cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2, dx = ev.clientX - cx, dy = ev.clientY - cy, radius = rect.width * .48, distance = Math.hypot(dx, dy); if (distance > radius) { dx *= radius / distance; dy *= radius / distance; } knob.style.left = 'calc(50% + ' + (dx * .44) + 'px)'; knob.style.top = 'calc(50% + ' + (dy * .44) + 'px)'; var threshold = radius * .36, actions = []; if (dx < -threshold) actions.push('left'); if (dx > threshold) actions.push('right'); if (dy < -threshold) actions.push('up'); if (dy > threshold) actions.push('down'); setPointerActions(ev.pointerId, actions); }
    function endPad(ev) { releasePointer(ev.pointerId); knob.style.left = '50%'; knob.style.top = '50%'; }
    base.addEventListener('pointerdown', function (e) { if (layoutMode) { beginDrag(base, 'pad', e); return; } e.preventDefault(); try { base.setPointerCapture(e.pointerId); } catch (error) {} mv(e); });
    base.addEventListener('pointermove', function (e) { if (!layoutMode && base.hasPointerCapture(e.pointerId)) mv(e); });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (type) { base.addEventListener(type, endPad); });
    var keyActions = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
    base.addEventListener('keydown', function (e) { if (layoutMode) { var delta = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key]; if (delta) { e.preventDefault(); nudgeControl('pad', delta[0], delta[1]); } return; } var action = keyActions[e.key]; if (action) { e.preventDefault(); if (!e.repeat) press(action); } });
    base.addEventListener('keyup', function (e) { if (layoutMode) return; var action = keyActions[e.key]; if (action) { e.preventDefault(); release(action); } });
    function btn(action, label, css) {
      var button = box(css, label, 'button'); button.classList.add('grbutton'); button.dataset.action = action; button.dataset.controlKey = action; button.dataset.homeStyle = button.style.cssText; controlElements[action] = button; button.setAttribute('aria-label', label === 'START' ? 'Start' : label + ' button');
      button.addEventListener('pointerdown', function (e) { if (layoutMode) { beginDrag(button, action, e); return; } e.preventDefault(); try { button.setPointerCapture(e.pointerId); } catch (error) {} button.classList.add('on'); setPointerActions(e.pointerId, [action]); });
      var finish = function (e) { button.classList.remove('on'); releasePointer(e.pointerId); };
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (type) { button.addEventListener(type, finish); });
      button.addEventListener('keydown', function (e) { if (layoutMode) { var delta = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key]; if (delta) { e.preventDefault(); nudgeControl(action, delta[0], delta[1]); } return; } if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); press(action); } });
      button.addEventListener('keyup', function (e) { if (layoutMode) return; if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); release(action); } });
      button.addEventListener('blur', function () { release(action); });
    }
    btn('a', 'A', 'right:max(14px,env(safe-area-inset-right,0px));' + bot(80));
    btn('b', 'B', 'right:calc(var(--grc-size) + 24px);' + bot(18));
    btn('x', 'X', 'right:calc(var(--grc-size) + 24px);' + bot(18 + 62));
    btn('y', 'Y', 'right:calc(var(--grc-size) * 2 + 34px);' + bot(18 + 31));
    btn('start', 'START', '');
    var pn = document.createElement('section'); pn.id = 'grp'; pn.setAttribute('role', 'dialog'); pn.setAttribute('aria-labelledby', 'gr-title'); pn.setAttribute('aria-modal', 'false'); root.appendChild(pn);
    function closeSettings() { pn.style.display = 'none'; gear.focus(); }
    function build() {
      pn.replaceChildren(); var heading = document.createElement('h2'); heading.id = 'gr-title'; heading.dataset.title = 'true'; heading.textContent = 'Touch controls'; pn.appendChild(heading);
      var arrange = document.createElement('button'); arrange.type = 'button'; arrange.className = 'gr-arrange'; arrange.dataset.arrange = 'true'; arrange.setAttribute('aria-pressed', String(layoutMode)); arrange.textContent = layoutMode ? 'Done arranging' : 'Arrange controls'; arrange.addEventListener('click', function () { if (layoutMode) { setLayoutMode(false); build(); pn.style.display = 'block'; pn.querySelector('[data-arrange]')?.focus(); } else setLayoutMode(true); }); pn.appendChild(arrange);
      var hint = document.createElement('p'); hint.className = 'gr-arrange-hint'; hint.setAttribute('aria-live', 'polite'); hint.textContent = 'Drag controls into place; layout is saved per game.'; pn.appendChild(hint);
      ACT.forEach(function (pair) { var label = document.createElement('label'), caption = document.createElement('span'), select = document.createElement('select'); caption.textContent = pair[1]; select.setAttribute('aria-label', pair[1] + ' keyboard key'); NAMES.forEach(function (key) { var option = document.createElement('option'); option.value = key; option.textContent = key; if (map[pair[0]] === key) option.selected = true; select.appendChild(option); }); select.addEventListener('change', function () { release(pair[0]); map[pair[0]] = select.value; save(); }); label.append(caption, select); pn.appendChild(label); });
      var actions = document.createElement('div'); actions.className = 'gr-actions'; var reset = document.createElement('button'), resetLayout = document.createElement('button'), close = document.createElement('button'); reset.type = resetLayout.type = close.type = 'button'; reset.textContent = 'Reset keys'; resetLayout.textContent = 'Reset layout'; close.textContent = 'Close'; reset.addEventListener('click', function () { releaseAll(); for (var action in DEF) map[action] = DEF[action]; save(); build(); }); resetLayout.addEventListener('click', function () { layout = {}; applyLayout(); persistLayout(); }); close.addEventListener('click', closeSettings); actions.append(reset, resetLayout, close); pn.appendChild(actions);
    }
    var gear = box('right:12px;top:calc(12px + env(safe-area-inset-top,0px));width:40px;height:40px;opacity:.9', 'Pad', 'button'); gear.classList.add('grbutton'); gear.style.borderRadius = '8px'; gear.style.fontSize = '11px'; gear.setAttribute('aria-label', 'Touch control settings');
    gear.addEventListener('click', function () { build(); pn.style.display = 'block'; pn.querySelector('[data-arrange]')?.focus(); });
    doneButton = box('left:50%;top:calc(12px + env(safe-area-inset-top,0px));width:auto;height:38px;padding:0 16px;display:none;transform:translateX(-50%);border-radius:6px', 'Done arranging', 'button'); doneButton.classList.add('gr-edit-done'); doneButton.setAttribute('aria-label', 'Finish arranging touch controls'); doneButton.addEventListener('click', function () { setLayoutMode(false); gear.focus(); });
    applyLayout(); document.body.appendChild(root);
    function vis(visible) { root.style.display = visible ? 'block' : 'none'; root.setAttribute('aria-hidden', String(!visible)); if (!visible) { releaseAll(); setLayoutMode(false); knob.style.left = '50%'; knob.style.top = '50%'; if (pn) pn.style.display = 'none'; } }
    root.__grToggle = function () { vis(root.style.display === 'none'); }; root.__grShow = function () { vis(true); }; root.__grHide = function () { vis(false); };
    vis(true);
    window.addEventListener('blur', releaseAll); document.addEventListener('visibilitychange', function () { if (document.hidden) releaseAll(); }); window.addEventListener('pagehide', releaseAll);
    root.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }
  addEventListener('message', function (e) {
    if (e.source !== parent) return;
    if (e.data !== 'gr-toggle' && e.data !== 'gr-show' && e.data !== 'gr-hide') return;
    if (!window.__grc) { createControls(); if (e.data === 'gr-hide') document.getElementById('grc')?.__grHide?.(); return; }
    var root = document.getElementById('grc');
    if (root && e.data === 'gr-show' && root.__grShow) root.__grShow();
    else if (root && e.data === 'gr-hide' && root.__grHide) root.__grHide();
    else if (root && root.__grToggle) root.__grToggle();
  });
  parent.postMessage({ type: 'rt-controls-ready' }, '*');
};

const PLAYER_LOG_FN = function () {
  const format = value => {
    if (value instanceof Error) return value.stack || value.message || String(value);
    if (typeof value === 'string') return value;
    try { const text = JSON.stringify(value); return text === undefined ? String(value) : text; } catch (e) { return String(value); }
  };
  const report = (level, message) => {
    try { window.parent.postMessage({ type: 'rt-console', level, message: String(message || '').slice(0, 2000) }, '*'); } catch (e) {}
  };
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

const addCtl = (h, includeControls = true, controlScope = 'default', fallbackScope = 'default') => {
  const diagnostics = '<script>(' + PLAYER_LOG_FN.toString() + ')()</script>';
  const configuredMap = { ...(controlMappings.default || {}), ...(controlMappings[fallbackScope] || {}), ...(controlMappings[controlScope] || {}) };
  const configuredLayout = Object.prototype.hasOwnProperty.call(controlLayouts, controlScope) ? { ...(controlLayouts[controlScope] || {}) } : { ...(controlLayouts.default || {}), ...(controlLayouts[fallbackScope] || {}) };
  const controls = includeControls ? '<script>(' + CTRL_FN.toString() + ')(' + JSON.stringify(controlScope) + ',' + JSON.stringify(fallbackScope) + ',' + JSON.stringify(configuredMap) + ',' + JSON.stringify(configuredLayout) + ')</script>' : '';
  let page = h, head = /<head[^>]*>/i.exec(page);
  if (head) page = page.slice(0, head.index + head[0].length) + diagnostics + page.slice(head.index + head[0].length);
  else page = diagnostics + page;
  let i = -1, m; const re = /<\/body>/gi; while ((m = re.exec(page))) i = m.index;
  return i < 0 ? page + controls : page.slice(0, i) + controls + page.slice(i);
};

let streamUrl = null, provider = null, providerId = null, loadSequence = 0, activeReader = null, customControlsAvailable = true, activeRom = null, activeGameRecord = null, activeControlScope = 'default';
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
  window.__retrotitlesUpscaler?.detach?.();
  if (activeRom) {
    try { $('fr').contentWindow?.__rtCleanup?.(); } catch (error) {}
  }
  clearTitleCanvasObservers();
  gameObjectUrls.forEach(url => URL.revokeObjectURL(url));
  gameObjectUrls.clear();
  activeRom = null; activeGameRecord = null; streamUrl = null; provider = null; providerId = null;
  $('fr').removeAttribute('srcdoc');
  $('fr').src = 'about:blank';
  $('stage').style.display = 'none';
  $('save-manager').hidden = true;
  $('ctl').hidden = true;
  syncPlayEmpty();
}

function syncPlayEmpty() {
  $('play-empty').hidden = $('stage').style.display !== 'none';
}

function cancelCurrentLoad() {
  if ($('load-cancel').hidden) return;
  loadSequence++;
  const reader = activeReader; activeReader = null;
  if (reader) reader.cancel().catch(() => {});
  msg('Load canceled.');
}

function setLoadedTitle(title, size = '') {
  $('title-name').textContent = title || 'Local title';
  $('title-size').textContent = size;
}

/* ==================== HERO SPOTLIGHT & QUICK SEARCH ==================== */
let spotlightCoverBlobUrl = null;
window.__retrotitlesOnLibraryData = ({ titles, state, displayName, systemLabel, fallbackCoverFor, openRecord, openFolderRecord }) => {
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
  const sysText = top.isLibraryFolder ? 'Multi-file Web Build' : (systemLabel(top.system || '') || top.name.split('.').pop().toUpperCase());
  metaEl.textContent = [sysText, sizeLabel(top.size), 'WebGL2 Upscaler & Auto-HDR Ready'].filter(Boolean).join(' · ');
  btnLabel.textContent = state?.recent?.[key] ? 'Resume Session' : 'Launch Title';

  if (details.coverBlob instanceof Blob && details.coverBlob.type.startsWith('image/')) {
    spotlightCoverBlobUrl = URL.createObjectURL(details.coverBlob);
    bg.src = spotlightCoverBlobUrl;
  } else {
    bg.src = fallbackCoverFor(top);
  }
  btn.onclick = () => {
    const run = top.isLibraryFolder ? openFolderRecord(top.path) : openRecord(top);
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

/* ==================== CONTROLS & LIVE SVG GAMEPAD VISUALIZER ==================== */
const controlActions = [['up', 'Up'], ['down', 'Down'], ['left', 'Left'], ['right', 'Right'], ['a', 'A'], ['b', 'B'], ['x', 'X'], ['y', 'Y'], ['start', 'Start']];
const controlKeyNames = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'W', 'A', 'S', 'D', 'I', 'J', 'K', 'L', 'U', 'Space', 'Enter', 'Shift', 'Control', 'Escape', 'Tab', 'Z', 'X', 'C', 'V', 'E', 'Q', 'F', 'R', '1', '2', '3', '4'];
const defaultControlMapping = { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', a: 'Space', b: 'Z', x: 'X', y: 'C', start: 'Enter' };
const keyboardProfiles = {
  arrows: { ...defaultControlMapping },
  wasd: { up: 'W', down: 'S', left: 'A', right: 'D', a: 'K', b: 'J', x: 'U', y: 'I', start: 'Enter' },
  ijkl: { up: 'I', down: 'K', left: 'J', right: 'L', a: 'Z', b: 'X', x: 'A', y: 'S', start: 'Enter' }
};

let controlMappings = readStoredObject('retrotitles-control-mappings', {});
let controlLayouts = readStoredObject('retrotitles-touch-layouts', {});
if (!controlMappings.default) {
  const legacyMapping = readStoredObject('gr-keys', null);
  if (legacyMapping) { controlMappings.default = legacyMapping; writeStoredValue('retrotitles-control-mappings', JSON.stringify(controlMappings)); }
}
let controlsSystem = 'default', controlsRecord = null;
let touchControlsEnabled = readStoredValue('retrotitles-touch-controls', 'true') !== 'false';

function normalizeCapturedKey(event) {
  if (event.key === ' ') return 'Space';
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Shift', 'Control', 'Escape', 'Tab'].includes(event.key)) return event.key;
  const upper = String(event.key || '').toUpperCase();
  return controlKeyNames.includes(upper) ? upper : '';
}

function highlightSvgAction(action, active) {
  document.querySelectorAll('#hub-gamepad-svg [data-pad-action="' + action + '"]').forEach(el => {
    el.classList.toggle('is-active', active);
  });
}

function startGamepadVisualizer() {
  if (gamepadLoopId) return;
  const loop = () => {
    const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
    const pill = $('gamepad-live-pill');
    const pad = pads[0];
    if (pill) pill.textContent = pad ? (pad.id.slice(0, 26) + (pad.buttons.some(b => b.pressed) ? ' · INPUT' : ' · READY')) : 'Waiting for input';

    document.querySelectorAll('#hub-gamepad-svg [data-pad-btn]').forEach(el => {
      const idx = el.dataset.padBtn;
      if (pad && /^\d+$/.test(idx)) {
        const pressed = Boolean(pad.buttons[Number(idx)]?.pressed);
        el.classList.toggle('is-active', pressed);
      } else if (pad && (idx === 'l1' || idx === 'r1')) {
        const btnIndex = idx === 'l1' ? 4 : 5;
        el.classList.toggle('is-active', Boolean(pad.buttons[btnIndex]?.pressed));
      } else {
        el.classList.remove('is-active');
      }
    });

    const leftStick = $('pad-stick-left');
    const rightStick = $('pad-stick-right');
    if (leftStick) {
      const ax0 = pad ? (Math.abs(pad.axes[0] || 0) > 0.08 ? pad.axes[0] : 0) : 0;
      const ax1 = pad ? (Math.abs(pad.axes[1] || 0) > 0.08 ? pad.axes[1] : 0) : 0;
      leftStick.setAttribute('cx', String(158 + ax0 * 10));
      leftStick.setAttribute('cy', String(144 + ax1 * 10));
    }
    if (rightStick) {
      const ax2 = pad ? (Math.abs(pad.axes[2] || 0) > 0.08 ? pad.axes[2] : 0) : 0;
      const ax3 = pad ? (Math.abs(pad.axes[3] || 0) > 0.08 ? pad.axes[3] : 0) : 0;
      rightStick.setAttribute('cx', String(262 + ax2 * 10));
      rightStick.setAttribute('cy', String(144 + ax3 * 10));
    }

    gamepadLoopId = requestAnimationFrame(loop);
  };
  gamepadLoopId = requestAnimationFrame(loop);
}

function stopGamepadVisualizer() {
  if (gamepadLoopId) cancelAnimationFrame(gamepadLoopId);
  gamepadLoopId = 0;
}

function setTouchControlsPreference(enabled, applyToCurrent = true) {
  touchControlsEnabled = Boolean(enabled);
  $('touch-controls-toggle').checked = touchControlsEnabled;
  $('game-touch-controls').checked = touchControlsEnabled;
  writeStoredValue('retrotitles-touch-controls', String(touchControlsEnabled));
  if (!applyToCurrent || $('stage').style.display === 'none') { syncPlayTouchButton(touchControlsEnabled); return; }
  const emulator = activeEmulatorInstance();
  if (emulator) {
    try {
      emulator.changeSettingOption('virtual-gamepad', touchControlsEnabled ? 'enabled' : 'disabled');
      emulator.saveSettings?.();
    } catch (error) { msg('Could not update touch controls: ' + error.message, false, 'error'); }
    syncGameSettings(); return;
  }
  if (customControlsAvailable) {
    setTouchControlsActive(touchControlsEnabled);
    $('fr').contentWindow?.postMessage(touchControlsEnabled ? 'gr-show' : 'gr-hide', '*');
  } else syncGameSettings();
}

function controlScope() { return controlsRecord ? 'game:' + controlsRecord.id : controlsSystem; }

function renderControllerStatus() {
  const status = $('controller-status'), gamepads = $('gamepad-mapping-list');
  try {
    const connected = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
    status.textContent = connected.length
      ? connected.map(g => g.id || 'Connected controller').join(', ') + ' active'
      : 'Connect a USB or Bluetooth controller and press any button to inspect live inputs.';
    gamepads.textContent = controlsSystem === 'default'
      ? 'Browser titles use your controller natively or via mapped keys.'
      : 'For ' + $('controls-system').selectedOptions[0].textContent + ', EmulatorJS applies its native gamepad config.';
  } catch (error) {
    status.textContent = 'Controller status unavailable: ' + error.message;
  }
}

function renderKeyboardMappings() {
  const systemSelect = $('controls-system'), profileSelect = $('controls-profile'), scope = controlScope(), systemMap = controlMappings[controlsSystem] || {}, gameMap = controlsRecord ? controlMappings[scope] || {} : {}, mappings = { ...(controlMappings.default || {}), ...systemMap, ...gameMap }, container = $('keyboard-mapping-list');
  systemSelect.value = controlsSystem; systemSelect.disabled = Boolean(controlsRecord);
  $('controls-scope-note').textContent = controlsRecord
    ? 'Per-game overrides for ' + (controlsRecord.name || controlsRecord.path) + '.'
    : 'Click a key badge to press any key, or pick from the dropdown.';
  const matchingProfile = Object.entries(keyboardProfiles).find(([, profile]) => controlActions.every(([action]) => (mappings[action] || defaultControlMapping[action]) === profile[action]));
  profileSelect.value = matchingProfile?.[0] || 'custom';
  profileSelect.disabled = Boolean(controlsRecord?.system);
  $('controls-reset').disabled = Boolean(controlsRecord?.system);

  container.replaceChildren(...controlActions.map(([action, label]) => {
    const row = document.createElement('div'); row.className = 'lp-mapping-row';
    row.addEventListener('mouseenter', () => highlightSvgAction(action, true));
    row.addEventListener('mouseleave', () => highlightSvgAction(action, false));

    const title = document.createElement('span'); title.textContent = label;
    const controlsWrap = document.createElement('div'); controlsWrap.className = 'hub-mapping-inputs';

    const currentKey = mappings[action] || defaultControlMapping[action];
    const captureBtn = document.createElement('button');
    captureBtn.type = 'button';
    captureBtn.className = 'hub-key-capture';
    captureBtn.textContent = currentKey;
    captureBtn.disabled = Boolean(controlsRecord?.system);
    captureBtn.setAttribute('aria-label', 'Capture key for ' + label);

    const select = document.createElement('select');
    select.setAttribute('aria-label', label + ' keyboard key');
    controlKeyNames.forEach(key => select.add(new Option(key, key)));
    select.value = currentKey;
    select.disabled = Boolean(controlsRecord?.system);

    const saveKey = val => {
      const current = controlMappings[scope] || {};
      controlMappings[scope] = { ...current, [action]: val };
      profileSelect.value = 'custom';
      select.value = val;
      captureBtn.textContent = val;
      if (writeStoredValue('retrotitles-control-mappings', JSON.stringify(controlMappings))) {
        msg('Saved ' + label + ' → ' + val + '.');
      }
    };

    captureBtn.addEventListener('click', () => {
      if (captureBtn.classList.contains('is-listening')) return;
      captureBtn.classList.add('is-listening');
      captureBtn.textContent = 'Press key…';
      highlightSvgAction(action, true);
      const cleanup = () => {
        captureBtn.classList.remove('is-listening');
        highlightSvgAction(action, false);
        window.removeEventListener('keydown', onKey, true);
        window.removeEventListener('blur', onBlur);
      };
      const onBlur = () => { captureBtn.textContent = select.value; cleanup(); };
      const onKey = ev => {
        ev.preventDefault(); ev.stopPropagation();
        if (ev.key === 'Escape') { captureBtn.textContent = select.value; cleanup(); return; }
        const mapped = normalizeCapturedKey(ev);
        cleanup();
        if (mapped) saveKey(mapped);
        else {
          captureBtn.textContent = select.value;
          msg('Unsupported key. Pick from the dropdown list.', false, 'warn');
        }
      };
      window.addEventListener('keydown', onKey, true);
      window.addEventListener('blur', onBlur);
    });

    select.addEventListener('change', () => saveKey(select.value));
    controlsWrap.append(captureBtn, select);
    row.append(title, controlsWrap);
    return row;
  }));
  renderControllerStatus();
}

$('controls-system').add(new Option('Browser titles (default)', 'default'));
Array.from($('core-select').options).filter(option => option.value).forEach(option => $('controls-system').add(new Option(option.textContent, option.value)));
$('controls-system').addEventListener('change', () => { controlsSystem = $('controls-system').value || 'default'; controlsRecord = null; renderKeyboardMappings(); });
$('controls-profile').addEventListener('change', () => {
  const preset = keyboardProfiles[$('controls-profile').value]; if (!preset) return;
  const scope = controlScope(); controlMappings[scope] = { ...preset };
  if (writeStoredValue('retrotitles-control-mappings', JSON.stringify(controlMappings))) { renderKeyboardMappings(); msg('Applied ' + $('controls-profile').selectedOptions[0].textContent + ' preset.'); }
});
$('controls-reset').addEventListener('click', () => {
  const scope = controlScope(); controlMappings[scope] = { ...defaultControlMapping };
  if (writeStoredValue('retrotitles-control-mappings', JSON.stringify(controlMappings))) { renderKeyboardMappings(); msg('Reset keyboard mappings.'); }
});
$('touch-controls-toggle').checked = touchControlsEnabled;
$('touch-controls-toggle').addEventListener('change', () => setTouchControlsPreference($('touch-controls-toggle').checked));
window.addEventListener('gamepadconnected', renderControllerStatus);
window.addEventListener('gamepaddisconnected', renderControllerStatus);
window.__retrotitlesOpenControls = record => { controlsRecord = record; controlsSystem = record.system || 'default'; renderKeyboardMappings(); activateTab('controls'); };
renderKeyboardMappings();

/* ==================== UPSCALER & AUTO-HDR DRAWER WIRING ==================== */
function syncUpscalerUI() {
  const up = window.__retrotitlesUpscaler;
  if (!up) return;
  const cfg = up.getConfig();
  if ($('up-pipeline')) $('up-pipeline').value = cfg.pipeline;
  if ($('up-shader')) $('up-shader').value = cfg.shader;
  if ($('up-hdr-mode')) $('up-hdr-mode').value = cfg.hdrMode;
  if ($('up-hdr-peak')) { $('up-hdr-peak').value = String(cfg.hdrPeak); $('up-hdr-peak-val').textContent = cfg.hdrPeak + '%'; }
  if ($('up-sharpness')) { $('up-sharpness').value = String(cfg.sharpness); $('up-sharpness-val').textContent = cfg.sharpness + '%'; }
  if ($('up-vibrance')) { $('up-vibrance').value = String(cfg.vibrance); $('up-vibrance-val').textContent = cfg.vibrance + '%'; }
  if ($('up-scanlines')) { $('up-scanlines').value = String(cfg.scanlines); $('up-scanlines-val').textContent = cfg.scanlines + '%'; }
  if ($('up-contrast')) { $('up-contrast').value = String(cfg.contrast); $('up-contrast-val').textContent = cfg.contrast + '%'; }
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

[
  ['up-pipeline', 'pipeline', 'value'],
  ['up-shader', 'shader', 'value'],
  ['up-hdr-mode', 'hdrMode', 'value'],
  ['up-hdr-peak', 'hdrPeak', 'number'],
  ['up-sharpness', 'sharpness', 'number'],
  ['up-vibrance', 'vibrance', 'number'],
  ['up-scanlines', 'scanlines', 'number'],
  ['up-contrast', 'contrast', 'number']
].forEach(([id, key, type]) => {
  $(id)?.addEventListener('input', event => {
    const val = type === 'number' ? Number(event.target.value) : event.target.value;
    window.__retrotitlesUpscaler?.updateConfig({ [key]: val });
    syncUpscalerUI();
  });
});

syncUpscalerUI();
window.__retrotitlesUpscaler?.onTelemetry(t => {
  const badge = $('stage-telemetry-badge');
  if (!badge) return;
  if ($('stage').style.display === 'none') {
    badge.textContent = 'Standby';
    return;
  }
  const dims = t.sourceWidth && t.outputWidth ? `${t.sourceWidth}×${t.sourceHeight} → ${t.outputWidth}×${t.outputHeight} (${t.scale})` : '';
  const cs = t.colorSpace === 'display-p3' ? ' · P3' : '';
  const fps = t.fps ? `${t.fps} FPS` : '';
  badge.textContent = [t.status, fps, dims].filter(Boolean).join(' · ') + cs;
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
      { label: 'LOCAL CORES ON DISK', title: env.localEmulatorJS ? 'Local Runtimes Verified' : 'CDN Automatic Mode', detail: `EJS: ${env.localEmulatorJS ? 'OK' : 'CDN'} · Ruffle: ${env.localRuffle ? 'OK' : 'CDN'} · Py: ${env.localPyodide ? 'OK' : 'CDN'}`, ok: env.localEmulatorJS },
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
  openFolder: (files, paths) => loadFolder(files, paths),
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

async function streamLocalFile(file, loadId = loadSequence) {
  if (!canSW()) throw new Error('Streaming large local files needs HTTPS or localhost.');
  msg('Starting local streaming service…', true);
  try {
    await navigator.serviceWorker.register('sw.js');
    await withTimeout(navigator.serviceWorker.ready, 20000, 'Local streaming service timed out.');
  } catch (e) { throw new Error('Could not start local streaming service: ' + (e.message || '')); }
  if (loadId !== loadSequence) return false;
  providerId = newProviderId();
  provider = async path => path === file.name ? { blob: file, type: file.type || mimeOf(file.name) } : {};
  streamUrl = new URL('__game/' + providerId + '/' + encodeURIComponent(file.name), location.href).href;
  return true;
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.onmessage = async e => {
    if (!e.data || typeof e.data.path !== 'string' || !e.ports[0]) return;
    if (e.data.streamId !== providerId) { e.ports[0].close(); return; }
    let r = {}; try { r = (provider && await provider(e.data.path)) || {}; } catch (x) {}
    e.ports[0].postMessage(r); e.ports[0].close();
  };
}

async function zipEntries(file) {
  msg('Inspecting ZIP directory…', true);
  const zr = new window.__zip.ZipReader(new window.__zip.BlobReader(file));
  return (await zr.getEntries()).filter(e => !e.directory).map(e => ({ name: e.filename, get: () => e.getData(new window.__zip.BlobWriter()) }));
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
  try {
    await navigator.serviceWorker.register('sw.js');
    await withTimeout(navigator.serviceWorker.ready, 20000, 'Streaming service timed out.');
  } catch (e) { throw Object.assign(new Error('Service worker unavailable'), { noSW: true }); }
  if (loadId !== loadSequence) return false;
  providerId = newProviderId();
  provider = async path => {
    path = norm(path) || indexRel;
    const e = map.get(path) || low.get(path.toLowerCase()); if (!e) return {};
    let blob = cache.get(e);
    if (!blob) { blob = await e.get(); cache.set(e, blob); if (cache.size > 2) cache.delete(cache.keys().next().value); }
    const enc = /\.br$/i.test(e.name) ? 'br' : /\.gz$/i.test(e.name) ? 'gzip' : '';
    let type = mimeOf(e.name.replace(/\.(br|gz)$/i, ''));
    if (path === indexRel) { blob = new Blob([addCtl(await blob.text(), true, activeControlScope, activeControlScope)], { type: 'text/html' }); type = 'text/html'; }
    return { blob, type, encoding: enc };
  };
  streamUrl = new URL('__game/' + providerId + '/' + indexRel.split('/').map(encodeURIComponent).join('/'), location.href).href;
  return true;
}

function engineWebExport(entries) {
  const names = entries.map(entry => norm(entry.name));
  const indexes = names.filter(path => /(^|\/)index\.html?$/i.test(path));
  if (!indexes.length) return null;
  const indexFor = asset => indexes.filter(index => {
    const dir = index.includes('/') ? index.slice(0, index.lastIndexOf('/') + 1) : '';
    return asset.startsWith(dir);
  }).sort((a, b) => b.lastIndexOf('/') - a.lastIndexOf('/'))[0] || findStreamIndex(names);
  const unityLoader = names.find(path => /\.loader\.js$/i.test(path));
  if (unityLoader) return { name: 'Unity', index: indexFor(unityLoader) };
  const godot = inspectGodotWeb(names);
  if (godot) return godot;
  const wasm = names.find(path => /\.wasm(?:\.(?:br|gz))?$/i.test(path));
  const hasPayload = names.some(path => /\.(?:pak|data|pck)(?:\.(?:br|gz))?$/i.test(path));
  return wasm && hasPayload ? { name: 'Unreal / WASM Engine', index: indexFor(wasm) } : null;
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
    await navigator.serviceWorker.register('sw.js');
    await withTimeout(navigator.serviceWorker.ready, 20000, 'Archive streaming timed out.');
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
  $('code').value = '/* Streaming mode active. Keep this page open while playing. */';
  customControlsAvailable = controls;
  $('dl').disabled = $('cp').disabled = true; $('ctl').hidden = !controls;
  $('fr').setAttribute('sandbox', 'allow-scripts allow-same-origin allow-pointer-lock allow-forms allow-modals');
  $('stage').style.display = 'block'; syncPlayEmpty(); activateTab('play'); play();
}

async function loadFolder(files, paths = [], requestedLoadId = 0) {
  if (!files.length) return;
  if (activeReader) activeReader.cancel().catch(() => {});
  const loadId = requestedLoadId || ++loadSequence;
  if (loadId !== loadSequence) return;
  const folderName = (paths[0] || files[0].webkitRelativePath || files[0].name).split('/')[0] || 'Local folder';
  cleanupGame(); activeGameRecord = null; activeControlScope = 'default'; customControlsAvailable = true; name = folderName; resetTouchControls(); setLoadedTitle(name, files.length + ' files');
  msg('Checking ' + files.length + ' folder files…', true);
  try {
    const entries = files.map((f, index) => ({ name: paths[index] || f.webkitRelativePath || f.name, get: async () => f }));
    const names = entries.map(entry => entry.name);
    if (isDesktopRpgMaker(names)) throw new Error(desktopRpgMakerMessage);
    const rpgProject = inspectRpgMaker(names);
    if (rpgProject?.missing.length) throw new Error(rpgProject.name + ' export is incomplete. Missing: ' + rpgProject.missing.join(', '));
    if (rpgProject) {
      msg('Checking ' + rpgProject.name + ' scripts…', true);
      const missingScripts = await findMissingRpgMakerScripts(entries, rpgProject.index);
      if (loadId !== loadSequence) return;
      if (missingScripts.length) throw new Error(rpgProject.name + ' missing scripts: ' + missingScripts.join(', '));
    }
    const streamIndex = rpgProject?.index || findStreamIndex(names);
    if (!streamIndex) {
      // Check if folder contains ROM or DOS program
      const dosExec = entries.find(e => /\.(exe|com|bat|conf)$/i.test(e.name));
      const cueEntry = entries.find(e => /\.cue$/i.test(e.name));
      const romEntry = cueEntry || entries.find(e => CORES[e.name.split('.').pop().toLowerCase()]);
      if (romEntry || dosExec) {
        const target = romEntry || dosExec;
        const ext = target.name.split('.').pop().toLowerCase();
        const sys = dosExec ? 'dos' : (CORES[ext] || await window.__retrotitlesSetup?.promptSystemChoice?.({ filename: folderName, ext, candidates: AMBIGUOUS_CANDIDATES[ext] || ['psx', 'dos'] }));
        if (sys && await streamRomArchive(entries, target, loadId)) {
          html = addCtl(await prepareRom(streamUrl, sys, folderName, true, loadId), false);
          if (loadId !== loadSequence) return;
          showIsolationWarning(sys);
          msg('Streaming ' + target.name + ' as ' + sys + '.');
          showStream(false, html);
          return;
        }
      }
      throw new Error('No start page (index.html) or recognized ROM was found in this folder.');
    }
    if (!canSW()) throw new Error('Folder mode needs HTTPS or localhost.');
    const streamed = await streamFrom(entries, loadId, streamIndex);
    if (!streamed || loadId !== loadSequence) return;
    msg('Streaming folder (' + files.length + ' files).');
    showStream();
  } catch (e) { if (loadId === loadSequence) msg(e.message, false, 'error'); }
}

function show(open) {
  $('code').value = html.length > 1.5e6 ? '/* Code is large (' + Math.round(html.length / 1e6) + ' MB). Use Download or Copy. */' : html;
  $('dl').disabled = $('cp').disabled = !portable;
  $('ctl').hidden = !customControlsAvailable;
  $('fr').setAttribute('sandbox', 'allow-scripts allow-pointer-lock allow-forms allow-modals' + (open ? ' allow-same-origin' : ''));
  $('stage').style.display = 'block'; syncPlayEmpty(); activateTab('play'); play();
}

let touchControlsOn = false;
function syncPlayTouchButton(active) {
  const button = $('play-touch-toggle'); button.hidden = $('stage').style.display === 'none';
  button.setAttribute('aria-pressed', String(Boolean(active)));
  button.textContent = active ? 'Hide touch controls' : 'Show touch controls';
}
function setTouchControlsActive(active) {
  touchControlsOn = Boolean(active);
  $('ctl').setAttribute('aria-pressed', String(touchControlsOn));
  $('ctl').classList.toggle('lp-touch-active', touchControlsOn);
  $('ctl-label').textContent = touchControlsOn ? 'Hide screen controls' : 'Show screen controls';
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
  doc.querySelectorAll('canvas').forEach(canvas => {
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
    canvas.style.imageRendering = displaySettings.upscaleFilter === 'nearest' ? 'pixelated' : 'auto';
    canvas.style.width = Math.round(width) + 'px';
    canvas.style.height = Math.round(height) + 'px';
    canvas.style.display = 'block';
    canvas.style.margin = 'auto';
  });
}

window.addEventListener('resize', scheduleTitleCanvasSettings);
document.addEventListener('visibilitychange', () => {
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
  $('game-touch-controls').disabled = !active || (!ready && !customControlsAvailable);
  const virtualGamepad = ready ? emulator.getSettingValue?.('virtual-gamepad') : null;
  $('game-touch-controls').checked = ready ? (virtualGamepad === null ? touchControlsEnabled : virtualGamepad !== 'disabled') : touchControlsOn;
  $('play-touch-toggle').hidden = !active;
  syncPlayTouchButton($('game-touch-controls').checked);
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

function restartCurrentGame() {
  if (!activeRom) { play(); return; }
  const game = activeRom, loadId = ++loadSequence; game.loadId = loadId;
  const page = romPage(game.source, game.system, game.title, game.streamed, game.coreId, game.biosPath, game.runtimeRoot);
  html = game.streamed ? addCtl(page, false) : page;
  play();
}

function play() {
  resetTouchControls();
  const f = $('fr');
  f.onload = () => {
    if (customControlsAvailable) {
      const showControls = touchControlsEnabled && hasTouchInput();
      setTouchControlsActive(showControls);
      f.contentWindow?.postMessage(showControls ? 'gr-show' : 'gr-hide', '*');
    }
    syncEmulatorDisplaySettings();
    syncGameSettings();
  };
  if (streamUrl && !html) { f.removeAttribute('srcdoc'); f.src = 'about:blank'; setTimeout(() => f.src = streamUrl, 60); }
  else { f.removeAttribute('src'); f.srcdoc = html; }
  window.__retrotitlesUpscaler?.attach($('player'), $('fr'), $('upscaler-canvas'));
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
$('game-controls-link').addEventListener('click', () => {
  $('game-settings-dialog').close();
  if (activeGameRecord) window.__retrotitlesOpenControls(activeGameRecord);
  else { controlsRecord = null; controlsSystem = activeRom?.system || 'default'; renderKeyboardMappings(); activateTab('controls'); }
});
$('game-save-now').addEventListener('click', () => $('save-now').click());
$('game-open-saves').addEventListener('click', () => { $('game-settings-dialog').close(); $('save-manager').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
window.addEventListener('message', event => { if (event.source === $('fr').contentWindow && event.data?.type === 'rt-emulator-ready') syncGameSettings(); });
$('fr').addEventListener('load', syncGameSettings);

/* ==================== THEATER MODE & FULLSCREEN ==================== */
let softFullscreen = false, fullscreenScrollY = 0;
const hasNativeFullscreen = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);
function syncFullscreenControls() {
  const active = softFullscreen || hasNativeFullscreen();
  $('fs').setAttribute('aria-pressed', String(active));
  $('fs-label').textContent = active ? 'Exit fullscreen' : 'Fullscreen';
}
function setSoftFullscreen(active) {
  softFullscreen = active;
  $('stage').classList.toggle('lp-fullscreen-active', active);
  $('player').classList.toggle('lp-soft-fullscreen', active);
  document.documentElement.classList.toggle('lp-fullscreen-lock', active);
  document.body.classList.toggle('lp-fullscreen-lock', active);
  if (!active) window.scrollTo(0, fullscreenScrollY);
  syncFullscreenControls();
}
async function exitFullscreen() {
  if (softFullscreen) setSoftFullscreen(false);
  try {
    if (document.fullscreenElement && document.exitFullscreen) await document.exitFullscreen();
    else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
  } catch (e) {}
  syncFullscreenControls();
  $('fs').focus();
}
async function enterFullscreen() {
  const player = $('player'), request = player.requestFullscreen || player.webkitRequestFullscreen;
  if (request) {
    try { await request.call(player); if (hasNativeFullscreen()) { syncFullscreenControls(); return; } } catch (e) {}
  }
  fullscreenScrollY = window.scrollY || window.pageYOffset || 0;
  setSoftFullscreen(true);
  $('fs-exit').focus();
}
async function toggleFullscreen() { if (softFullscreen || hasNativeFullscreen()) await exitFullscreen(); else await enterFullscreen(); }
document.addEventListener('fullscreenchange', syncFullscreenControls);
document.addEventListener('webkitfullscreenchange', syncFullscreenControls);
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
      ? CORES[extension] === selectedCore || (selectedCore === 'dos' && ['exe', 'com', 'bat'].includes(extension)) || ['bin', 'cue', 'chd', 'iso'].includes(extension)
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
  await load(gameFile, { ingested: true, systemOverride: sys });
  return true;
}

/* ==================== MAIN TITLE LOADER ==================== */
async function load(file, { ingested = false, source = 'picker', record = null, systemOverride = '' } = {}) {
  if (!file) return;
  const ext = file.name.split('.').pop().toLowerCase();
  let selectedCore = systemOverride || $('core-select').value || CORES[ext] || '';

  if (!selectedCore && ['rgssad', 'rgss3a'].includes(ext)) {
    throw new Error(desktopRpgMakerMessage);
  }

  // Interactive prompt for ambiguous ROM / executable formats instead of dead-end errors
  if (!selectedCore && ['bin', 'cue', 'chd', 'iso', 'img', 'ccd', 'tap', 'dsk', 'exe', 'com', 'bat'].includes(ext)) {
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
  if (!ingested) await window.__retrotitlesIngestFiles([file], { source, onProgress: reportIngestProgress });
  if (loadId !== loadSequence) return;

  customControlsAvailable = !selectedCore;
  const titleType = selectedCore ? 'EmulatorJS (' + selectedCore + ')' : ({ zip: 'ZIP archive', rar: 'RAR archive', '7z': '7z archive', html: 'HTML5', htm: 'HTML5', js: 'JavaScript', py: 'Python', swf: 'Flash' })[ext] || 'Local file';

  cleanupGame();
  activeGameRecord = record;
  $('copy-diagnostic').hidden = true;
  $('runtime-help').hidden = !Boolean(selectedCore);
  $('save-manager').hidden = !Boolean(selectedCore && window.indexedDB);
  $('stage').style.display = 'none';
  resetTouchControls();
  name = titleName;
  setLoadedTitle(name, sizeLabel(file.size));
  portable = true;
  streamUrl = null;
  msg('Preparing ' + titleType + ' — ' + file.name, true);

  try {
    let open = false, ctl = true, entries = null, loadedHtml = '';

    if (ext === '7z') {
      const buf = await readFileBuffer(file, loadId, 'Reading 7z archive');
      const arcEntries = await extract7zEntries(buf, pct => msg('Unpacking 7z archive — ' + pct + '%', true, 'info', { done: pct, total: 100 }), () => loadId !== loadSequence);
      if (loadId !== loadSequence) return;
      if (await openArchiveGame(arcEntries, selectedCore, loadId)) return;
      const engine = engineWebExport(arcEntries);
      const streamIndex = engine?.index || findStreamIndex(arcEntries.map(e => e.name));
      if (streamIndex && canSW()) {
        if (await streamFrom(arcEntries, loadId, streamIndex)) { showStream(); return; }
      }
      if (!selectedCore) {
        const chosen = await window.__retrotitlesSetup?.promptSystemChoice?.({ filename: file.name, ext: '7z', candidates: AMBIGUOUS_CANDIDATES.zip });
        if (chosen && await openArchiveGame(arcEntries, chosen, loadId)) return;
      }
      throw new Error('No playable ROM or web build was found inside this 7z archive.');
    }

    if (ext === 'zip' && !arcadeRomZip) {
      msg('Inspecting ZIP contents…', true);
      entries = await zipEntries(file);
      if (loadId !== loadSequence) return;
      if (selectedCore) {
        if (await openArchiveGame(entries, selectedCore, loadId)) return;
        msg('No supported ' + selectedCore + ' ROM found in this ZIP.', false, 'warn');
        return;
      }
      const names = entries.map(entry => entry.name);
      const rpgProject = inspectRpgMaker(names);
      if (isDesktopRpgMaker(names)) throw new Error(desktopRpgMakerMessage);
      if (rpgProject?.missing.length) throw new Error(rpgProject.name + ' export incomplete. Missing: ' + rpgProject.missing.join(', '));
      if (rpgProject) {
        const missingScripts = await findMissingRpgMakerScripts(entries, rpgProject.index);
        if (loadId !== loadSequence) return;
        if (missingScripts.length) throw new Error(rpgProject.name + ' missing scripts: ' + missingScripts.join(', '));
        if (!canSW()) throw new Error('RPG Maker MV/MZ projects require HTTPS or localhost streaming.');
        const streamed = await streamFrom(entries, loadId, rpgProject.index);
        if (!streamed || loadId !== loadSequence) return;
        msg('Streaming ' + rpgProject.name + ' project.');
        showStream(); return;
      }
      if (!findStreamIndex(names) && await openArchiveGame(entries, selectedCore, loadId)) return;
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
        const streamed = await streamFrom(entries, loadId, streamIndex);
        if (!streamed || loadId !== loadSequence) return;
        msg('Streaming ' + buildName + ' build from ' + file.name + '.');
        showStream(); return;
      }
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
    if (selectedCore && file.size >= STREAM_THRESHOLD) {
      throw new Error('Streaming large ROM files needs HTTPS or localhost.');
    }
    if (ext === 'swf' && file.size >= STREAM_THRESHOLD) {
      if (!await streamLocalFile(file, loadId) || loadId !== loadSequence) return;
      const ruffleUrl = await resolveRuffleUrl();
      html = addCtl(swfPage(streamUrl, true, ruffleUrl), true, activeControlScope, record?.system || selectedCore || 'default');
      portable = false;
      msg('Streaming SWF (' + sizeLabel(file.size) + ').');
      showStream(true, html);
      return;
    }
    if (archiveZip && file.size >= STREAM_THRESHOLD) {
      if (!canSW()) throw new Error('Large ZIP files require streaming.');
      const streamed = await tryStream(file, loadId, entries);
      if (loadId !== loadSequence) return;
      if (!streamed) throw new Error('Could not stream ZIP.');
      msg('Streaming ' + file.name + '.'); showStream(); return;
    }
    if (ext === 'rar' && file.size >= STREAM_THRESHOLD) throw new Error('Large RAR files must be unpacked locally and opened via Folder mode.');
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
      const rarEntries = await extractRarEntries(archiveBuffer, loadId);
      if (await openArchiveGame(rarEntries, selectedCore, loadId)) return;
      if (!findStreamIndex(rarEntries.map(entry => entry.name))) {
        msg('No supported ROM or browser build was found in this RAR.', false, 'warn');
        return;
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
      loadedHtml = await readFileText(file, loadId, 'Reading HTML title');
    } else if (ext === 'swf') {
      const ruffleUrl = await resolveRuffleUrl();
      loadedHtml = swfPage(b64(await readFileBuffer(file, loadId, 'Reading SWF title')), false, ruffleUrl);
    } else if (ext === 'py') {
      const pyUrl = await resolvePyodideUrl();
      loadedHtml = pyPage(await readFileText(file, loadId, 'Reading Python title'), pyUrl);
      open = true;
    } else if (['rpgmvp', 'rpgmvo', 'rpgmvm', 'rpgm'].includes(ext)) {
      throw new Error('This is a single RPG Maker asset. Drop the full exported web folder or ZIP.');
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
    await window.__retrotitlesIngestFiles(items, { source: 'file-handle', onProgress: reportIngestProgress });
    if (loadId === loadSequence) await loadFolder(files, paths, loadId);
  } catch (error) { if (error.name !== 'AbortError') msg('Could not open folder: ' + error.message, false, 'error'); }
};
$('fd').onchange = e => {
  const files = Array.from(e.target.files), paths = files.map(file => file.webkitRelativePath || file.name); e.target.value = '';
  if (!files.length) return;
  const loadId = ++loadSequence;
  window.__retrotitlesIngestFiles(files, { source: 'folder', onProgress: reportIngestProgress })
    .then(() => { if (loadId === loadSequence) loadFolder(files, paths, loadId); })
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
        if (loadId === loadSequence) await loadFolder(files, paths, loadId);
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
      if (loadId === loadSequence) await loadFolder(files, paths, loadId);
    } else {
      await load(file, { source: 'drag-drop' });
    }
  } catch (error) { msg('Could not add dropped files: ' + error.message, false, 'error'); }
};

window.addEventListener('message', event => {
  if (event.source === $('fr').contentWindow && event.data?.type === 'rt-controls-ready') {
    if (customControlsAvailable) {
      const showControls = touchControlsEnabled && hasTouchInput();
      setTouchControlsActive(showControls);
      $('fr').contentWindow.postMessage(showControls ? 'gr-show' : 'gr-hide', '*');
    }
    syncGameSettings(); return;
  }
  if (event.source === $('fr').contentWindow && event.data?.type === 'rt-controls-save') {
    const { scope, mapping } = event.data;
    if (scope !== activeControlScope || !mapping || typeof mapping !== 'object' || Array.isArray(mapping)) return;
    const safeMapping = {};
    for (const [action] of controlActions) {
      if (typeof mapping[action] === 'string' && controlKeyNames.includes(mapping[action])) safeMapping[action] = mapping[action];
    }
    controlMappings[scope] = safeMapping;
    if (writeStoredValue('retrotitles-control-mappings', JSON.stringify(controlMappings))) {
      if ($('tab-controls').getAttribute('aria-selected') === 'true' && controlScope() === scope) renderKeyboardMappings();
    }
    return;
  }
  if (event.source === $('fr').contentWindow && event.data?.type === 'rt-controls-layout-save') {
    const { scope, layout } = event.data;
    if (scope !== activeControlScope || !layout || typeof layout !== 'object' || Array.isArray(layout)) return;
    const safeLayout = {};
    for (const key of ['pad', 'a', 'b', 'x', 'y', 'start']) {
      const position = layout[key]; if (!position || !Number.isFinite(Number(position.x)) || !Number.isFinite(Number(position.y))) continue;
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
$('ctl').onclick = () => setTouchControlsPreference(!touchControlsOn);
$('play-touch-toggle').addEventListener('click', () => setTouchControlsPreference(!$('game-touch-controls').checked));
$('fs').onclick = toggleFullscreen;
$('fs-exit').onclick = exitFullscreen;
$('dl').onclick = () => {
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name + '-runnable.html';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
$('cp').onclick = async () => {
  try { await navigator.clipboard.writeText(html); msg('Copied standalone HTML to clipboard.'); }
  catch (e) { msg('Copy blocked. Use .html download instead.', false, 'warn'); }
};
