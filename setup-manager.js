(() => {
  const BIOS_DB = 'retrotitles-bios-vault';
  const BIOS_STORE = 'bios';
  const RUNTIME_CACHE = 'retrotitles-runtime-v4.2.3';

  const CORE_ASSETS = [
    'jszip.min.js',
    'runtime/ruffle/ruffle.js',
    'runtime/ruffle/core.ruffle.16d61072ac7fdc4d5013.js',
    'runtime/ruffle/core.ruffle.994eeef0a471a88cd0e3.js',
    'runtime/pyodide/pyodide.js',
    'runtime/pyodide/pyodide.asm.js',
    'runtime/pyodide/pyodide.asm.wasm',
    'runtime/pyodide/python_stdlib.zip',
    'runtime/pyodide/pyodide-lock.json',
    'runtime/live2d/live2dcubismcore.min.js',
    'runtime/live2d/live2d.min.js',
    'runtime/live2d/pixi-live2d-display.min.js',
    'runtime/audio/ogg-vorbis-decoder.min.js',
    'runtime/emulatorjs/data/loader.js',
    'runtime/emulatorjs/data/emulator.min.js',
    'runtime/emulatorjs/data/emulator.min.css',
    'runtime/emulatorjs/data/src/shaders.js',
    'runtime/emulatorjs/data/cores/cores.json'
  ];

  const PACKS = {
    essentials: {
      label: 'Essential Shell & Web Runtimes (Ruffle, Pyodide, Live2D, EmulatorJS Base)',
      files: CORE_ASSETS
    },
    classics: {
      label: '8/16-bit Consoles & Handhelds (NES, SNES, GB/GBC, GBA, Genesis, Master System)',
      files: [
        'runtime/emulatorjs/data/cores/fceumm-wasm.data',
        'runtime/emulatorjs/data/cores/snes9x-wasm.data',
        'runtime/emulatorjs/data/cores/gambatte-wasm.data',
        'runtime/emulatorjs/data/cores/mgba-wasm.data',
        'runtime/emulatorjs/data/cores/genesis_plus_gx-wasm.data',
        'runtime/emulatorjs/data/cores/smsplus-wasm.data'
      ]
    },
    retro3d: {
      label: '32/64-bit & Handheld Dual-Screen (PSX, N64, DS, Saturn, 3DO, Arcade)',
      files: [
        'runtime/emulatorjs/data/cores/pcsx_rearmed-wasm.data',
        'runtime/emulatorjs/data/cores/mupen64plus_next-wasm.data',
        'runtime/emulatorjs/data/cores/melonds-wasm.data',
        'runtime/emulatorjs/data/cores/yabause-wasm.data',
        'runtime/emulatorjs/data/cores/opera-wasm.data',
        'runtime/emulatorjs/data/cores/fbneo-wasm.data'
      ]
    },
    threaded: {
      label: 'Threaded High-Performance Cores (PSP, DOSBox Pure, Amiga, C64)',
      files: [
        'runtime/emulatorjs/data/cores/ppsspp-thread-wasm.data',
        'runtime/emulatorjs/data/cores/dosbox_pure-thread-wasm.data',
        'runtime/emulatorjs/data/cores/puae-wasm.data',
        'runtime/emulatorjs/data/cores/vice_x64sc-wasm.data'
      ]
    },
    pcx86: {
      label: 'x86 PC Boot Runtime (v86 · DOS / Windows 9x / Linux ISOs)',
      files: [
        'runtime/v86/libv86.js',
        'runtime/v86/v86.wasm',
        'runtime/v86/v86-fallback.wasm',
        'runtime/v86/seabios.bin',
        'runtime/v86/vgabios.bin'
      ]
    }
  };

  function openBiosDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(BIOS_DB, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(BIOS_STORE)) {
          req.result.createObjectStore(BIOS_STORE, { keyPath: 'system' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Could not open BIOS vault'));
    });
  }

  async function saveBios(system, file) {
    const db = await openBiosDb();
    const record = {
      system,
      name: file.name,
      size: file.size,
      blob: file instanceof Blob ? file : new Blob([file]),
      savedAt: Date.now()
    };
    await new Promise((resolve, reject) => {
      const tx = db.transaction(BIOS_STORE, 'readwrite');
      tx.objectStore(BIOS_STORE).put(record);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    return record;
  }

  async function getBios(system) {
    if (!window.indexedDB) return null;
    try {
      const db = await openBiosDb();
      return await new Promise((resolve, reject) => {
        const req = db.transaction(BIOS_STORE, 'readonly').objectStore(BIOS_STORE).get(system);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      return null;
    }
  }

  async function listBios() {
    if (!window.indexedDB) return [];
    try {
      const db = await openBiosDb();
      return await new Promise((resolve, reject) => {
        const req = db.transaction(BIOS_STORE, 'readonly').objectStore(BIOS_STORE).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => reject(req.error);
      });
    } catch (e) {
      return [];
    }
  }

  async function removeBios(system) {
    if (!window.indexedDB) return;
    const db = await openBiosDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(BIOS_STORE, 'readwrite');
      tx.objectStore(BIOS_STORE).delete(system);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }

  async function clearBiosVault() {
    if (!window.indexedDB) return;
    const db = await openBiosDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(BIOS_STORE, 'readwrite');
      tx.objectStore(BIOS_STORE).clear();
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }

  async function inspectEnvironment() {
    const glCanvas = document.createElement('canvas');
    const gl2 = glCanvas.getContext('webgl2');
    let p3Supported = false;
    if (gl2 && 'drawingBufferColorSpace' in gl2) {
      try {
        gl2.drawingBufferColorSpace = 'display-p3';
        p3Supported = gl2.drawingBufferColorSpace === 'display-p3';
      } catch (e) {}
    }

    const probes = await Promise.all([
      fetch('runtime/emulatorjs/data/loader.js', { method: 'HEAD', cache: 'no-store' }).then(r => r.ok).catch(() => false),
      fetch('runtime/ruffle/ruffle.js', { method: 'HEAD', cache: 'no-store' }).then(r => r.ok).catch(() => false),
      fetch('runtime/pyodide/pyodide.js', { method: 'HEAD', cache: 'no-store' }).then(r => r.ok).catch(() => false),
      fetch('jszip.min.js', { method: 'HEAD', cache: 'no-store' }).then(r => r.ok).catch(() => false),
      fetch('runtime/live2d/live2dcubismcore.min.js', { method: 'HEAD', cache: 'no-store' }).then(r => r.ok).catch(() => false),
      fetch('runtime/live2d/live2d.min.js', { method: 'HEAD', cache: 'no-store' }).then(r => r.ok).catch(() => false),
      fetch('runtime/v86/libv86.js', { method: 'HEAD', cache: 'no-store' }).then(r => r.ok).catch(() => false)
    ]);

    let cachedCount = 0;
    if ('caches' in window) {
      try {
        const cache = await caches.open(RUNTIME_CACHE);
        const keys = await cache.keys();
        cachedCount = keys.length;
      } catch (e) {}
    }

    const biosList = await listBios();

    return {
      secureContext: Boolean(window.isSecureContext),
      serviceWorker: 'serviceWorker' in navigator && Boolean(navigator.serviceWorker.controller),
      crossOriginIsolated: Boolean(window.crossOriginIsolated),
      sharedArrayBuffer: typeof SharedArrayBuffer === 'function',
      webgl2: Boolean(gl2),
      displayP3: p3Supported,
      localEmulatorJS: probes[0],
      localRuffle: probes[1],
      localPyodide: probes[2],
      localJSZip: probes[3],
      localLive2D: Boolean(probes[4] && probes[5]),
      localV86: Boolean(probes[6]),
      cachedRuntimeCount: cachedCount,
      biosCount: biosList.length,
      biosList
    };
  }

  async function cachePack(packKey, onProgress = () => {}) {
    const pack = PACKS[packKey];
    if (!pack) throw new Error('Unknown runtime pack: ' + packKey);
    if (!('caches' in window)) throw new Error('CacheStorage is unavailable in this browser.');
    const cache = await caches.open(RUNTIME_CACHE);
    const total = pack.files.length;
    let done = 0, cached = 0, failed = [];

    for (const file of pack.files) {
      onProgress({ done, total, current: file, cached, failed });
      try {
        const url = new URL(file, location.href).href;
        const res = await fetch(url, { cache: 'reload' });
        if (res.ok) {
          await cache.put(url, res.clone());
          cached++;
        } else {
          failed.push(file);
        }
      } catch (err) {
        failed.push(file);
      }
      done++;
      onProgress({ done, total, current: file, cached, failed });
    }
    return { total, cached, failed };
  }

  function promptSystemChoice({ filename, ext, candidates = [], defaultSystem = '' }) {
    const dialog = document.getElementById('setup-picker-dialog');
    const titleEl = document.getElementById('setup-picker-title');
    const descEl = document.getElementById('setup-picker-desc');
    const selectEl = document.getElementById('setup-picker-select');
    const confirmBtn = document.getElementById('setup-picker-confirm');
    const cancelBtn = document.getElementById('setup-picker-cancel');
    const closeBtn = document.getElementById('setup-picker-close');
    if (!dialog || !selectEl) return Promise.resolve('');

    const coreSelect = document.getElementById('core-select');
    const allOptions = Array.from(coreSelect?.options || []).filter(o => o.value);
    const ordered = [];
    const seen = new Set();

    candidates.forEach(sys => {
      const opt = allOptions.find(o => o.value === sys);
      if (opt && !seen.has(sys)) {
        seen.add(sys);
        ordered.push({ value: opt.value, text: opt.textContent + ' (Recommended)' });
      }
    });
    allOptions.forEach(opt => {
      if (!seen.has(opt.value)) {
        seen.add(opt.value);
        ordered.push({ value: opt.value, text: opt.textContent });
      }
    });

    selectEl.replaceChildren(...ordered.map(item => new Option(item.text, item.value)));
    if (defaultSystem && seen.has(defaultSystem)) selectEl.value = defaultSystem;
    else if (ordered.length) selectEl.value = ordered[0].value;

    titleEl.textContent = 'Select System for ' + filename;
    descEl.textContent = 'Files with .' + (ext || 'rom') + ' can belong to multiple platforms. Pick the matching system to launch immediately.';

    return new Promise(resolve => {
      let resolved = false;
      const finish = value => {
        if (resolved) return;
        resolved = true;
        confirmBtn.removeEventListener('click', onConfirm);
        cancelBtn.removeEventListener('click', onCancel);
        closeBtn?.removeEventListener('click', onCancel);
        dialog.removeEventListener('close', onDialogClose);
        if (dialog.open) dialog.close();
        resolve(value);
      };
      const onConfirm = () => finish(selectEl.value);
      const onCancel = () => finish('');
      const onDialogClose = () => finish('');
      confirmBtn.addEventListener('click', onConfirm);
      cancelBtn.addEventListener('click', onCancel);
      closeBtn?.addEventListener('click', onCancel);
      dialog.addEventListener('close', onDialogClose);
      dialog.showModal();
    });
  }

  function promptBiosFile({ system, systemName, expectedFilename }) {
    const dialog = document.getElementById('bios-prompt-dialog');
    const titleEl = document.getElementById('bios-prompt-title');
    const descEl = document.getElementById('bios-prompt-desc');
    const inputEl = document.getElementById('bios-prompt-input');
    const cancelBtn = document.getElementById('bios-prompt-cancel');
    const closeBtn = document.getElementById('bios-prompt-close');
    if (!dialog || !inputEl) return Promise.resolve(null);

    titleEl.textContent = (systemName || system) + ' BIOS Required';
    descEl.textContent = 'Select ' + expectedFilename + ' from your device. It will be stored securely in this browser for future launches and never uploaded.';
    inputEl.value = '';

    return new Promise(resolve => {
      let resolved = false;
      const finish = value => {
        if (resolved) return;
        resolved = true;
        inputEl.removeEventListener('change', onChange);
        cancelBtn.removeEventListener('click', onCancel);
        closeBtn?.removeEventListener('click', onCancel);
        dialog.removeEventListener('close', onDialogClose);
        if (dialog.open) dialog.close();
        resolve(value);
      };
      const onChange = async () => {
        const file = inputEl.files?.[0];
        if (!file || !file.size) return;
        await saveBios(system, file);
        finish(file);
      };
      const onCancel = () => finish(null);
      const onDialogClose = () => finish(null);
      inputEl.addEventListener('change', onChange);
      cancelBtn.addEventListener('click', onCancel);
      closeBtn?.addEventListener('click', onCancel);
      dialog.addEventListener('close', onDialogClose);
      dialog.showModal();
    });
  }

  window.__retrotitlesSetup = {
    PACKS,
    CORE_ASSETS,
    saveBios,
    getBios,
    listBios,
    removeBios,
    clearBiosVault,
    inspectEnvironment,
    cachePack,
    promptSystemChoice,
    promptBiosFile
  };
})();
