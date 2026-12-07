(() => {
  const norm = path => {
    const parts = [];
    String(path || '').replace(/\\/g, '/').split('/').forEach(part => {
      if (part === '..') parts.pop();
      else if (part && part !== '.') parts.push(part);
    });
    return parts.join('/');
  };

  const RPG_CORE_FILES = ['js/rpg_core.js', 'js/rpg_core.min.js', 'js/rmmz_core.js', 'js/rmmz_core.min.js'];
  const rpgMakerName = core => !core ? 'RPG Maker MV/MZ' : /rmmz/.test(core) ? 'RPG Maker MZ' : 'RPG Maker MV';

  function resolveLive2dRuntimePath(srcOrUrl) {
    const clean = String(srcOrUrl || '').split(/[?#]/)[0].replace(/\\/g, '/').trim();
    if (!clean) return '';
    const lower = clean.toLowerCase();
    const file = lower.slice(lower.lastIndexOf('/') + 1);
    if (/^live2dcubismcore(?:\.min)?\.js$/i.test(file) || /\/cubismcore\/live2dcubismcore(?:\.min)?\.js$/i.test(lower)) {
      return 'runtime/live2d/live2dcubismcore.min.js';
    }
    if (/^live2d(?:\.min)?\.js$/i.test(file)) {
      return 'runtime/live2d/live2d.min.js';
    }
    if (/^pixi-live2d-display(?:\.min)?\.js$/i.test(file) || /pixi-live2d-display(?:@[^/]+)?\/dist\/(?:index|cubism2|cubism4)(?:\.min)?\.js$/i.test(lower)) {
      return 'runtime/live2d/pixi-live2d-display.min.js';
    }
    return '';
  }

  function detectLive2dMarkers(names, extraTexts = []) {
    const result = { needed: false, cubism2: false, cubism4: false, pixiLive2d: false };
    for (const raw of names || []) {
      const lower = String(raw || '').toLowerCase();
      if (/\.(?:moc3|model3\.json|motion3\.json|physics3\.json|cdi3\.json|exp3\.json|pose3\.json|userdata3\.json|cmo3|can3)$/i.test(lower) || /live2dcubismcore|vlive2d|cubism4|cubism5/i.test(lower)) {
        result.needed = true;
        result.cubism4 = true;
      }
      if (/\.(?:moc|mtn|model\.json|physics\.json|pose\.json|exp\.json)$/i.test(lower) || /(?:^|[/_.-])live2d(?:\.min)?\.js$/i.test(lower)) {
        result.needed = true;
        result.cubism2 = true;
      }
      if (/pixi-live2d-display/i.test(lower)) {
        result.needed = true;
        result.pixiLive2d = true;
      }
      if (/live2d|cubism/i.test(lower)) {
        result.needed = true;
      }
    }
    for (const rawText of extraTexts || []) {
      const text = String(rawText || '');
      if (!text) continue;
      if (/live2dcubismcore|cubism4|cubism5|vlive2d|\.moc3|model3\.json/i.test(text)) {
        result.needed = true;
        result.cubism4 = true;
      }
      if (/Live2DModelWebGL|live2d\.min|Live2DMotion|\.moc\b|model\.json/i.test(text)) {
        result.needed = true;
        result.cubism2 = true;
      }
      if (/pixi-live2d|PIXI\.live2d/i.test(text)) {
        result.needed = true;
        result.pixiLive2d = true;
      }
      if (/\blive2d\b/i.test(text)) {
        result.needed = true;
      }
    }
    if (result.needed && !result.cubism2 && !result.cubism4) {
      result.cubism2 = true;
      result.cubism4 = true;
    }
    return result;
  }

  function inspectRpgMaker(names) {
    const clean = names.map(norm).filter(Boolean);
    const indexes = clean.filter(name => /(^|\/)index\.html?$/i.test(name)).sort((a, b) => a.split('/').length - b.split('/').length);
    for (const index of indexes) {
      const slash = index.lastIndexOf('/'), base = slash < 0 ? '' : index.slice(0, slash + 1), baseLower = base.toLowerCase();
      const files = new Set(clean.filter(path => path.toLowerCase().startsWith(baseLower)).map(path => path.slice(base.length).toLowerCase()));
      const hasSystem = files.has('data/system.json'), core = RPG_CORE_FILES.find(path => files.has(path));
      const hasMarker = hasSystem || core || ['js/plugins.js', 'js/rpg_managers.js', 'js/rmmz_managers.js', 'data/actors.json', 'data/mapinfos.json', 'game.rpgproject'].some(path => files.has(path));
      if (!hasMarker) continue;
      const missing = [];
      if (!hasSystem) missing.push('data/System.json');
      if (!core) missing.push('js/rpg_core.js (MV) or js/rmmz_core.js (MZ)');
      return { name: rpgMakerName(core), index, missing };
    }
    const markers = clean.map(path => ({
      path,
      match: path.match(/^(.*?)(?:data\/(?:system|actors|mapinfos)\.json|js\/(?:rpg|rmmz)_(?:core|managers)(?:\.min)?\.js|js\/plugins\.js|game\.rpgproject)$/i)
    })).filter(item => item.match);
    if (!markers.length) return null;
    const root = markers[0].match[1], rootLower = root.toLowerCase();
    const files = new Set(clean.filter(path => path.toLowerCase().startsWith(rootLower)).map(path => path.slice(root.length).toLowerCase()));
    const core = RPG_CORE_FILES.find(path => files.has(path));
    const missing = [];
    if (!files.has('index.html')) missing.push('index.html');
    if (!files.has('data/system.json')) missing.push('data/System.json');
    if (!core) missing.push('js/rpg_core.js (MV) or js/rmmz_core.js (MZ)');
    return { name: rpgMakerName(core), index: root + 'index.html', missing };
  }

  function findRpgMakerIndex(names) {
    const project = inspectRpgMaker(names);
    return project && !project.missing.length ? project.index : '';
  }

  function isDesktopRpgMaker(names) {
    const clean = names.map(norm).filter(Boolean);
    const hasDesktopRuntime = clean.some(path =>
      /(^|\/)(game\.ini|game\.rgssad|game\.rgss2a|game\.rgss3a|rpg_rt\.exe|rpg_rt\.ldb|rpg_rt\.lmt)$/i.test(path)
      || /\.(rgssad|rgss2a|rgss3a|rxdata|rvdata|rvdata2|lmu)$/i.test(path)
      || /(^|\/)rgss\d+\.dll$/i.test(path)
    );
    return hasDesktopRuntime && !findRpgMakerIndex(clean);
  }

  function inspectGodotWeb(names) {
    const clean = names.map(norm).filter(Boolean);
    const indexes = clean.filter(name => /(^|\/)index\.html?$/i.test(name)).sort((a, b) => a.split('/').length - b.split('/').length);
    const pck = clean.find(name => /\.pck$/i.test(name));
    if (!pck || !indexes.length) return null;
    const dir = pck.includes('/') ? pck.slice(0, pck.lastIndexOf('/') + 1) : '';
    const matchIndex = indexes.find(idx => idx.startsWith(dir)) || indexes[0];
    const hasWasm = clean.some(name => /\.wasm$/i.test(name));
    if (!hasWasm) return null;
    return { system: 'godot', name: 'Godot Web', index: matchIndex };
  }

  function pickHtmlForAsset(clean, assetPath = '', preferredNames = []) {
    const htmls = clean.filter(name => /\.html?$/i.test(name) && !/(?:^|\/)(?:404|readme|license|changelog)\.html?$/i.test(name));
    if (!htmls.length) return '';
    const dir = assetPath && assetPath.includes('/') ? assetPath.slice(0, assetPath.lastIndexOf('/') + 1).toLowerCase() : '';
    const parentDir = dir && dir.slice(0, -1).includes('/') ? dir.slice(0, dir.slice(0, -1).lastIndexOf('/') + 1) : '';
    const score = file => {
      const lower = file.toLowerCase();
      const base = lower.slice(lower.lastIndexOf('/') + 1);
      const depth = file.split('/').length;
      let s = depth * 10;
      if (dir && lower.startsWith(dir)) s -= 40;
      else if (parentDir && lower.startsWith(parentDir)) s -= 25;
      if (preferredNames.some(rx => rx.test(base))) s -= 15;
      if (/^index\.html?$/.test(base)) s -= 12;
      return s;
    };
    return htmls.slice().sort((a, b) => score(a) - score(b) || a.length - b.length)[0] || '';
  }

  function inspectWebEngine(names, extraTexts = []) {
    const clean = names.map(norm).filter(Boolean);
    const rpg = inspectRpgMaker(clean);
    if (rpg && !rpg.missing.length) {
      return { system: 'rpgm', name: 'RPGM', fullName: rpg.name, index: rpg.index };
    }

    const renpyAsset = clean.find(name => /(?:^|\/)(?:renpy\.wasm|renpy\.js|renpy-pre\.js|renpy\.data)$/i.test(name))
      || (clean.some(name => /(?:^|\/)game\.zip$/i.test(name)) && clean.some(name => /renpy/i.test(name)));
    if (renpyAsset) {
      const index = pickHtmlForAsset(clean, typeof renpyAsset === 'string' ? renpyAsset : '', [/^index\.html?$/i, /^renpy\.html?$/i]);
      if (index) return { system: 'renpy', name: "Ren'Py", index };
    }

    const unityLoader = clean.find(name => /(?:^|\/)(?:[^/]+\.loader\.js|unityloader\.js|unityconfig\.js)$/i.test(name))
      || (clean.some(name => /(?:^|\/)build\/.+\.framework\.js(?:\.(?:br|gz))?$/i.test(name)) && clean.some(name => /\.wasm(?:\.(?:br|gz))?$/i.test(name)));
    if (unityLoader) {
      const index = pickHtmlForAsset(clean, typeof unityLoader === 'string' ? unityLoader : '', [/^index\.html?$/i]);
      if (index) return { system: 'unity', name: 'Unity', index };
    }

    const unrealAsset = clean.find(name => /(?:^|\/)(?:ue4game[^/]*\.(?:js|wasm)|unreal[^/]*\.(?:js|wasm)|[^/]+-html5-shipping\.(?:html?|js|wasm)|[^/]+\.ue4\.js)$/i.test(name));
    if (unrealAsset) {
      const index = pickHtmlForAsset(clean, typeof unrealAsset === 'string' ? unrealAsset : '', [/-html5-shipping\.html?$/i, /^index\.html?$/i]);
      if (index) return { system: 'unreal', name: 'Unreal Engine', index };
    }

    const godot = inspectGodotWeb(clean);
    if (godot) return godot;

    const wasm = clean.find(name => /\.wasm(?:\.(?:br|gz))?$/i.test(name));
    const hasPakOrData = clean.some(name => /\.(?:pak|data)(?:\.(?:br|gz))?$/i.test(name));
    if (wasm && hasPakOrData) {
      const index = pickHtmlForAsset(clean, wasm, [/^index\.html?$/i]);
      if (index) return { system: 'unreal', name: 'Unreal Engine', index };
    }

    const vnAsset = clean.find(name =>
      /(?:^|\/)(?:tyrano\/|data\/scenario\/|game\/scene\/|engine\/core\/monogatari|monogatari\.js|tyrano\.js|vn\.js)/i.test(name)
    );
    const live2d = detectLive2dMarkers(clean, extraTexts);
    if (vnAsset || live2d.needed) {
      const index = pickHtmlForAsset(clean, typeof vnAsset === 'string' ? vnAsset : '', [/^index\.html?$/i]);
      if (index) return { system: 'vn', name: 'VN', index };
    }

    if (rpg && rpg.index && clean.some(name => norm(name).toLowerCase() === rpg.index.toLowerCase())) {
      return { system: 'rpgm', name: 'RPGM', fullName: rpg.name, index: rpg.index, missing: rpg.missing };
    }
    return null;
  }

  function inspectDesktopEngine(names) {
    const clean = names.map(norm).filter(Boolean);
    if (inspectWebEngine(clean)) return null;
    const hasHtmlIndex = Boolean(findStreamIndex(clean));

    if (isDesktopRpgMaker(clean) || (!hasHtmlIndex && clean.some(path => /(^|\/)nw(?:_elf)?\.dll$/i.test(path)) && clean.some(path => /(^|\/)(game\.exe|package\.json)$/i.test(path)))) {
      return {
        system: 'rpgm',
        name: 'RPGM',
        message: 'Detected a desktop RPGM build (not DOS). Use an RPG Maker MV/MZ browser/Web export (with index.html, data/System.json, and js/rpg_core.js or js/rmmz_core.js) to play in this browser.'
      };
    }

    const isRenpy = !hasHtmlIndex && clean.some(path =>
      /(^|\/)renpy\//i.test(path) || /(^|\/)lib\/py(?:thon)?[\d.]*\//i.test(path) || /\.(?:rpa|rpyc)$/i.test(path) || /(?:^|\/)game\/[^/]+\.rpy$/i.test(path)
    );
    if (isRenpy) {
      return {
        system: 'renpy',
        name: "Ren'Py",
        message: "Detected a desktop Ren'Py build (not DOS). Export the game as Ren'Py Web (HTML5) or include its game/*.rpy / .rpyc / .rpa files to run it in this browser."
      };
    }

    const isUnity = clean.some(path =>
      /(^|\/)unityplayer\.dll$/i.test(path)
      || /(^|\/)unitycrashhandler(?:32|64)?\.exe$/i.test(path)
      || /_data\/(?:managed\/assembly-csharp\.dll|globalgamemanagers|level\d+|sharedassets\d+\.assets|data\.unity3d)/i.test(path)
      || /(^|\/)(?:gameassembly\.dll|monobleedingedge\/)/i.test(path)
    );
    if (isUnity) {
      return {
        system: 'unity',
        name: 'Unity',
        message: 'Detected a desktop Unity build (not DOS). Choose a Unity WebGL export (folder or ZIP with index.html and .loader.js) to run it in this browser.'
      };
    }

    const isUnreal = clean.some(path =>
      /(^|\/)engine\/binaries\//i.test(path)
      || /(^|\/)content\/paks\/[^/]+\.pak$/i.test(path)
      || /-(?:win64|win32)-shipping\.exe$/i.test(path)
      || /(^|\/)ue[45]game[^/]*\.exe$/i.test(path)
    );
    if (isUnreal) {
      return {
        system: 'unreal',
        name: 'Unreal Engine',
        message: 'Detected a desktop Unreal Engine build (not DOS). Choose an Unreal HTML5/Web export to run it in this browser.'
      };
    }

    const isVn = !hasHtmlIndex && clean.some(path =>
      /\.(?:xp3|pfs|ypf|nsa|sar|asar)$/i.test(path)
      || /(^|\/)(?:nscript\.dat|arc\.nsa|bgi\.gdb|krkr[^/]*\.exe|resources\/app\.asar|package\.nw)$/i.test(path)
    );
    if (isVn) {
      return {
        system: 'vn',
        name: 'VN',
        message: 'Detected a desktop Visual Novel (VN) build (not DOS). Choose a Web/HTML5 VN export to run it in this browser.'
      };
    }
    return null;
  }

  function detectHtmlEngine(rawHtml = '') {
    const text = String(rawHtml || '').slice(0, 64000);
    if (!text) return null;
    if (/createUnityInstance|UnityLoader|unity-canvas|UnityProgress/i.test(text)) return { system: 'unity', name: 'Unity' };
    if (/renpy-pre|renpy\.wasm|id=["']presplash|RenPy/i.test(text)) return { system: 'renpy', name: "Ren'Py" };
    if (/rpg_core|rmmz_core|RPG\s*Maker/i.test(text)) return { system: 'rpgm', name: 'RPGM' };
    if (/UE4Game|Unreal\s*Engine|HTML5-Shipping|\.UE4\.js/i.test(text)) return { system: 'unreal', name: 'Unreal Engine' };
    if (/<tw-storydata|SugarCube|Harlowe|tyrano|monogatari|WebGAL|Live2D/i.test(text)) return { system: 'vn', name: 'VN' };
    return null;
  }

  function inspectExeBuffer(buffer) {
    if (!buffer || buffer.byteLength < 64) return { isWindowsPE: false, engineName: '' };
    const view = new Uint8Array(buffer);
    if (view[0] !== 0x4D || view[1] !== 0x5A) return { isWindowsPE: false, engineName: '' };
    const dv = new DataView(view.buffer, view.byteOffset, view.byteLength);
    const lfanew = dv.getUint32(0x3C, true);
    const isWindowsPE = lfanew >= 64 && lfanew + 4 <= view.byteLength
      && view[lfanew] === 0x50 && view[lfanew + 1] === 0x45 && view[lfanew + 2] === 0x00 && view[lfanew + 3] === 0x00;
    if (!isWindowsPE) return { isWindowsPE: false, engineName: '' };
    let ascii = '';
    const scanLen = Math.min(view.byteLength, 262144);
    for (let i = 0; i < scanLen; i++) {
      const c = view[i];
      ascii += (c >= 32 && c < 127) ? String.fromCharCode(c) : ' ';
    }
    let engineName = '';
    if (/UnityPlayer|UnityEngine|il2cpp/i.test(ascii)) engineName = 'Unity';
    else if (/UnrealEngine|UE4Game|UE5Game/i.test(ascii)) engineName = 'Unreal Engine';
    else if (/Ren'?Py|_renpy/i.test(ascii)) engineName = "Ren'Py";
    else if (/RGSS\d|RPG_RT|RPG\s*Maker|nw_elf|nw\.dll/i.test(ascii)) engineName = 'RPGM';
    else if (/Tyrano|WebGAL|KiriKiri|KRKR|Artemis|NScripter|Electron|Visual\s*Novel/i.test(ascii)) engineName = 'VN';
    return { isWindowsPE: true, engineName };
  }

  function findStreamIndex(names) {
    const normalized = names.map(norm);
    const webEngine = inspectWebEngine(normalized);
    if (webEngine && !webEngine.missing?.length && webEngine.index) return webEngine.index;
    const indexHtml = normalized.filter(name => /(^|\/)index\.html?$/i.test(name)).sort((a, b) => a.split('/').length - b.split('/').length)[0];
    if (indexHtml) return indexHtml;
    const shallowHtml = normalized.filter(name => /\.html?$/i.test(name) && !/(?:^|\/)(?:404|readme|license|changelog)\.html?$/i.test(name))
      .sort((a, b) => a.split('/').length - b.split('/').length || a.length - b.length)[0];
    return shallowHtml || '';
  }

  async function findMissingRpgMakerScripts(entries, index) {
    const pageEntry = entries.find(entry => norm(entry.name).toLowerCase() === norm(index).toLowerCase());
    if (!pageEntry) return ['index.html'];
    const page = await pageEntry.get(), documentText = typeof page === 'string' ? page : await page.text();
    const documentPage = new DOMParser().parseFromString(documentText, 'text/html');
    const available = new Set(entries.map(entry => norm(entry.name).toLowerCase()));
    const base = index.includes('/') ? index.slice(0, index.lastIndexOf('/') + 1) : '';
    const missing = new Set();
    for (const script of documentPage.querySelectorAll('script[src]')) {
      const source = script.getAttribute('src') || '';
      if (!source || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#|blob:|data:)/i.test(source)) continue;
      const clean = source.split(/[?#]/)[0].replace(/\\/g, '/');
      let decoded = clean;
      try { decoded = decodeURIComponent(clean); } catch (error) {}
      const path = norm(decoded.startsWith('/') ? decoded.slice(1) : base + decoded);
      if (path && !available.has(path.toLowerCase())) {
        if (resolveLive2dRuntimePath(source)) continue;
        missing.add(source);
      }
    }
    return [...missing];
  }

  async function extract7zEntries(buffer, onProgress = () => {}, abortCheck = () => false) {
    const scriptUrl = new URL('runtime/emulatorjs/data/compression/extract7z.js', location.href).href;
    const response = await fetch(scriptUrl);
    if (!response.ok) {
      throw new Error('7z extractor script not available at runtime/emulatorjs/data/compression/extract7z.js');
    }
    const code = await response.text();
    const workerSource = code + '\nonmessage = function(e) {\n  if (typeof Module !== "undefined" && Module.extract7z) { Module.extract7z(e.data); }\n};\n';
    const blobUrl = URL.createObjectURL(new Blob([workerSource], { type: 'application/javascript' }));

    return new Promise((resolve, reject) => {
      const worker = new Worker(blobUrl);
      const entries = [];
      let settled = false;

      const finish = (fn, arg) => {
        if (settled) return;
        settled = true;
        worker.terminate();
        URL.revokeObjectURL(blobUrl);
        fn(arg);
      };

      const timeout = setTimeout(() => {
        finish(reject, new Error('7z extraction timed out. Try extracting this archive locally and dropping the folder.'));
      }, 120000);

      worker.onmessage = e => {
        if (abortCheck()) {
          clearTimeout(timeout);
          finish(reject, new DOMException('Load canceled', 'AbortError'));
          return;
        }
        const data = e.data;
        if (!data) return;
        if (data.t === 4 && data.total) {
          onProgress(Math.min(100, Math.round((data.current / data.total) * 100)));
        } else if (data.t === 2 && data.file && data.data) {
          const bytes = data.data instanceof Uint8Array ? data.data : new Uint8Array(data.data);
          entries.push({
            name: String(data.file).replace(/\\/g, '/'),
            get: async () => new Blob([bytes])
          });
        } else if (data.t === 1) {
          clearTimeout(timeout);
          finish(resolve, entries);
        }
      };

      worker.onerror = err => {
        clearTimeout(timeout);
        finish(reject, new Error('Could not unpack 7z archive: ' + (err.message || 'worker error')));
      };

      try {
        worker.postMessage(new Uint8Array(buffer));
      } catch (err) {
        clearTimeout(timeout);
        finish(reject, err);
      }
    });
  }

  async function filesFromDirectoryHandle(handle, onProgress = () => {}) {
    const files = [];
    const collectHandle = async (current, prefix = '') => {
      if (current.kind === 'file') {
        const file = await current.getFile();
        files.push({ file, path: prefix + file.name, handleRef: current });
        onProgress(files.length);
        return;
      }
      for await (const [, child] of current.entries()) {
        await collectHandle(child, prefix + current.name + '/');
      }
    };
    await collectHandle(handle);
    return files;
  }

  async function filesFromDrop(dataTransfer, onProgress = () => {}) {
    const files = [];
    for (const item of Array.from(dataTransfer.items || [])) {
      if (typeof item.getAsFileSystemHandle === 'function') {
        const handle = await item.getAsFileSystemHandle();
        if (handle) files.push(...await filesFromDirectoryHandle(handle, count => onProgress(files.length + count)));
        continue;
      }
      const entry = item.webkitGetAsEntry?.();
      if (entry) {
        const walk = async (current, prefix = '') => {
          if (current.isFile) {
            const file = await new Promise((resolve, reject) => current.file(resolve, reject));
            files.push({ file, path: prefix + file.name });
            onProgress(files.length);
            return;
          }
          if (current.isDirectory) {
            const reader = current.createReader();
            while (true) {
              const children = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
              if (!children.length) break;
              for (const child of children) await walk(child, prefix + current.name + '/');
            }
          }
        };
        await walk(entry);
        continue;
      }
      const file = item.getAsFile?.();
      if (file) {
        files.push({ file, path: file.name });
        onProgress(files.length);
      }
    }
    if (files.length) return files;
    return Array.from(dataTransfer.files || []).map((file, index) => {
      onProgress(index + 1);
      return { file, path: file.webkitRelativePath || file.name };
    });
  }

  window.__retrotitlesCompatibility = {
    inspectRpgMaker,
    findRpgMakerIndex,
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
  };
})();
