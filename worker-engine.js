/* Dual-mode off-thread engine: runs as a dedicated Web Worker for heavy import
 * tasks (CRC32, SHA-256 hashing, ZIP path sorting, metadata indexing), and
 * exposes main-thread client helpers plus an idle-aware task scheduler. */
(() => {
  const isWorker = typeof importScripts === 'function' && typeof window === 'undefined';

  // Fast CRC32 lookup table
  const CRC_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    CRC_TABLE[i] = c >>> 0;
  }

  function computeCrc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function bytesToHex(buffer) {
    const view = new Uint8Array(buffer);
    let out = '';
    for (let i = 0; i < view.length; i++) out += view[i].toString(16).padStart(2, '0');
    return out;
  }

  async function computeSha256Hex(buffer) {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
      const digest = await crypto.subtle.digest('SHA-256', buffer);
      return bytesToHex(digest);
    }
    // Lightweight fallback fingerprint when SubtleCrypto is unavailable
    const bytes = new Uint8Array(buffer);
    return 'crc32-' + computeCrc32(bytes).toString(16).padStart(8, '0') + '-' + bytes.byteLength.toString(16);
  }

  function sortCandidatePaths(paths) {
    if (!Array.isArray(paths)) return [];
    return paths.slice().sort((a, b) => {
      const aIsMap = /(?:^|\/)map\d+\.json$/i.test(a);
      const bIsMap = /(?:^|\/)map\d+\.json$/i.test(b);
      if (aIsMap !== bIsMap) return aIsMap ? 1 : -1;
      return a.length - b.length;
    });
  }

  function indexMetadata(items) {
    if (!Array.isArray(items)) return [];
    const seen = new Set();
    const out = [];
    for (let i = 0; i < items.length; i++) {
      const raw = items[i] || {};
      const path = String(raw.path || raw.name || '').replace(/\\/g, '/').replace(/^\/+/, '');
      const key = path.toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const slash = path.lastIndexOf('/');
      const name = slash >= 0 ? path.slice(slash + 1) : path;
      const dot = name.lastIndexOf('.');
      const ext = dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
      out.push({
        path,
        normalizedPath: key,
        name,
        ext,
        size: Number(raw.size) || 0,
        lastModified: Number(raw.lastModified) || 0
      });
    }
    return out.sort((a, b) => a.normalizedPath.localeCompare(b.normalizedPath));
  }

  if (isWorker) {
    self.onmessage = async event => {
      const { id, task, payload } = event.data || {};
      try {
        let result = null;
        if (task === 'crc32') {
          const bytes = payload instanceof ArrayBuffer ? new Uint8Array(payload) : new Uint8Array(payload || []);
          result = computeCrc32(bytes);
        } else if (task === 'sha256') {
          const buffer = payload instanceof ArrayBuffer ? payload : new Uint8Array(payload || []).buffer;
          result = await computeSha256Hex(buffer);
        } else if (task === 'sortCandidatePaths') {
          result = sortCandidatePaths(payload);
        } else if (task === 'indexMetadata') {
          result = indexMetadata(payload);
        } else if (task === 'ping') {
          result = { ok: true, threads: true };
        }
        self.postMessage({ id, ok: true, result });
      } catch (err) {
        self.postMessage({ id, ok: false, error: err?.message || String(err) });
      }
    };
    return;
  }

  // Main-thread client with graceful fallback + idle-priority scheduler
  let worker = null;
  let workerFailed = false;
  let seq = 1;
  const pending = new Map();

  function getWorker() {
    if (workerFailed || typeof Worker !== 'function') return null;
    if (worker) return worker;
    try {
      worker = new Worker('./worker-engine.js', { name: 'retrotitles-worker' });
      worker.onmessage = event => {
        const { id, ok, result, error } = event.data || {};
        const entry = pending.get(id);
        if (!entry) return;
        pending.delete(id);
        if (ok) entry.resolve(result);
        else entry.reject(new Error(error || 'Worker task failed'));
      };
      worker.onerror = () => {
        workerFailed = true;
        pending.forEach(entry => entry.reject(new Error('Worker unavailable')));
        pending.clear();
        try { worker?.terminate(); } catch (e) {}
        worker = null;
      };
      return worker;
    } catch (e) {
      workerFailed = true;
      return null;
    }
  }

  function runFallback(task, payload) {
    try {
      if (task === 'crc32') {
        const bytes = payload instanceof ArrayBuffer ? new Uint8Array(payload) : new Uint8Array(payload || []);
        return Promise.resolve(computeCrc32(bytes));
      }
      if (task === 'sha256') {
        const buffer = payload instanceof ArrayBuffer ? payload : new Uint8Array(payload || []).buffer;
        return computeSha256Hex(buffer);
      }
      if (task === 'sortCandidatePaths') {
        return Promise.resolve(sortCandidatePaths(payload));
      }
      if (task === 'indexMetadata') {
        return Promise.resolve(indexMetadata(payload));
      }
      return Promise.resolve(null);
    } catch (err) {
      return Promise.reject(err);
    }
  }

  function runTask(task, payload, transfer = []) {
    const w = getWorker();
    if (!w) return runFallback(task, payload);
    const id = seq++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      try {
        w.postMessage({ id, task, payload }, transfer);
      } catch (err) {
        pending.delete(id);
        runFallback(task, payload).then(resolve, reject);
      }
    });
  }

  // Idle-aware scheduler: keeps background work off active gameplay frames
  const queue = [];
  let scheduled = false;

  function flushNext() {
    scheduled = false;
    if (!queue.length) return;
    const gameActive = document.body?.classList.contains('rt-game-active');
    const item = queue.shift();
    try { item.fn(); } catch (e) {}
    if (queue.length) scheduleFlush(gameActive ? 180 : 16);
  }

  function scheduleFlush(delayMs = 16) {
    if (scheduled) return;
    scheduled = true;
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(flushNext, { timeout: Math.max(250, delayMs * 4) });
    } else {
      setTimeout(flushNext, delayMs);
    }
  }

  const scheduler = {
    schedule(fn, priority = 'low') {
      if (typeof fn !== 'function') return;
      if (priority === 'high') queue.unshift({ fn });
      else queue.push({ fn });
      const gameActive = document.body?.classList.contains('rt-game-active');
      scheduleFlush(gameActive ? 220 : 16);
    },
    yieldToFrame() {
      return new Promise(resolve => {
        if (typeof window.requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
        else setTimeout(resolve, 16);
      });
    },
    clear() { queue.length = 0; }
  };

  window.__retrotitlesWorker = {
    isThreaded: () => Boolean(getWorker()),
    crc32: bytes => {
      if (bytes instanceof Uint8Array) {
        const copy = bytes.slice();
        return runTask('crc32', copy.buffer, [copy.buffer]);
      }
      if (bytes instanceof ArrayBuffer) {
        const copy = bytes.slice(0);
        return runTask('crc32', copy, [copy]);
      }
      return runTask('crc32', new Uint8Array(0).buffer);
    },
    sha256: bytes => {
      if (bytes instanceof ArrayBuffer) {
        const copy = bytes.slice(0);
        return runTask('sha256', copy, [copy]);
      }
      if (ArrayBuffer.isView(bytes)) {
        const copy = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
        return runTask('sha256', copy, [copy]);
      }
      return runTask('sha256', new ArrayBuffer(0));
    },
    sortCandidatePaths: paths => runTask('sortCandidatePaths', Array.isArray(paths) ? paths : []),
    indexMetadata: items => runTask('indexMetadata', Array.isArray(items) ? items : []),
    terminate() {
      if (worker) {
        try { worker.terminate(); } catch (e) {}
        worker = null;
      }
      pending.forEach(entry => entry.reject(new Error('Worker terminated')));
      pending.clear();
    }
  };
  window.__retrotitlesScheduler = scheduler;
})();
