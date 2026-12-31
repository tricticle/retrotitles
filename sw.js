// The game-file endpoint stays client-streamed; app/runtime assets are cached for offline use.
const SHELL_CACHE = 'retrotitles-shell-v28';
const RUNTIME_CACHE = 'retrotitles-runtime-v4.2.3';
const SHELL_FILES = [
  './',
  './index.html',
  './launcher.css',
  './icons.js',
  './worker-engine.js',
  './setup-manager.js',
  './controls-manager.js',
  './backup-manager.js',
  './compatibility.js',
  './save-manager.js',
  './file-manager.js',
  './launcher.js',
  './pwa.js',
  './jszip.min.js',
  './runtime/audio/ogg-vorbis-decoder.min.js',
  './favicon.svg',
  './manifest.webmanifest'
];

let lastActiveStreamId = '';

const streamHeaders = contentType => new Headers({
  'Content-Type': contentType,
  'Accept-Ranges': 'bytes',
  'Cache-Control': 'no-store',
  'Cross-Origin-Embedder-Policy': 'require-corp',
  'Cross-Origin-Resource-Policy': 'same-origin'
});

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    await cache.addAll(SHELL_FILES);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keep = new Set([SHELL_CACHE, RUNTIME_CACHE]);
    const oldCaches = (await caches.keys()).filter(name =>
      (name.startsWith('retrotitles-shell-') || name.startsWith('retrotitles-runtime-')) && !keep.has(name)
    );
    await Promise.all(oldCaches.map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'rt-set-active-stream') {
    lastActiveStreamId = typeof data.streamId === 'string' ? data.streamId : '';
  } else if (data.type === 'rt-clear-active-stream') {
    if (!data.streamId || data.streamId === lastActiveStreamId) lastActiveStreamId = '';
  }
});

async function ask(streamId, path, isNavigate = false) {
  const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const hosts = clients.filter(client => !client.url.includes('/__game/') && !client.url.startsWith('about:'));
  if (!hosts.length) throw new Error('Runner page is closed');
  return new Promise((resolve, reject) => {
    let settled = false;
    const ports = [];
    const timeout = setTimeout(() => finish(reject, new Error('timeout')), 180000);
    function finish(callback, value) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      ports.forEach(port => port.close());
      callback(value);
    }
    let sent = 0;
    for (const host of hosts) {
      const channel = new MessageChannel();
      ports.push(channel.port1);
      channel.port1.onmessage = message => finish(resolve, message.data);
      try {
        host.postMessage({ streamId, path, isNavigate }, [channel.port2]);
        sent++;
      } catch (error) {
        channel.port1.close();
      }
    }
    if (!sent) finish(reject, new Error('Could not reach runner page'));
  });
}

function normalizeFilePayload(file) {
  if (!file) return null;
  if (file.buffer instanceof ArrayBuffer) {
    const view = new Uint8Array(file.buffer);
    return {
      size: view.byteLength,
      body: view,
      slice: (start, end) => view.subarray(start, end)
    };
  }
  if (ArrayBuffer.isView(file.buffer)) {
    const view = new Uint8Array(file.buffer.buffer, file.buffer.byteOffset, file.buffer.byteLength);
    return {
      size: view.byteLength,
      body: view,
      slice: (start, end) => view.subarray(start, end)
    };
  }
  if (file.blob && typeof file.blob.slice === 'function') {
    const blob = file.blob;
    return {
      size: Number(blob.size) || 0,
      body: blob,
      slice: (start, end) => blob.slice(start, end)
    };
  }
  return null;
}

async function handleGameFile(request, streamId, path) {
  try {
    const isNavigate = request.mode === 'navigate' || request.destination === 'document' || request.destination === 'iframe';
    const file = await ask(streamId, path, isNavigate);
    const payload = normalizeFilePayload(file);
    if (!file || !payload) {
      return new Response('Not found: ' + path, { status: 404, headers: streamHeaders('text/plain; charset=utf-8') });
    }
    const headers = streamHeaders(file.type || 'application/octet-stream');
    if (file.encoding) {
      headers.set('Content-Encoding', file.encoding);
      return new Response(payload.body, { status: 200, headers });
    }
    const size = payload.size;
    const range = request.headers.get('range');
    headers.set('Content-Length', String(size));
    if (request.method === 'HEAD') return new Response(null, { status: 200, headers });
    const match = range && /^bytes=(\d*)-(\d*)$/i.exec(range.trim());
    if (match) {
      let start, end;
      if (match[1] === '' && match[2] === '') {
        start = size;
        end = size - 1;
      } else if (match[1] === '' && match[2] !== '') {
        const suffix = Number(match[2]);
        start = Number.isSafeInteger(suffix) && suffix > 0 ? Math.max(0, size - suffix) : size;
        end = size - 1;
      } else {
        start = Number(match[1]);
        end = match[2] === '' ? size - 1 : Number(match[2]);
      }
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= size) {
        headers.set('Content-Range', 'bytes */' + size);
        return new Response(null, { status: 416, headers });
      }
      end = Math.min(end, size - 1);
      headers.set('Content-Range', 'bytes ' + start + '-' + end + '/' + size);
      headers.set('Content-Length', String(end - start + 1));
      return new Response(payload.slice(start, end + 1), { status: 206, headers });
    }
    return new Response(payload.body, { status: 200, headers });
  } catch (error) {
    return new Response(String(error), { status: 500, headers: streamHeaders('text/plain; charset=utf-8') });
  }
}

async function handleAppAsset(request, cache, cacheFirst = false, existingMatch = null, staleWhileRevalidate = false, event = null) {
  const cached = existingMatch !== null ? existingMatch : await cache.match(request);
  if (cacheFirst && cached) return cached;
  const networkFetch = (async () => {
    try {
      const response = await fetch(request);
      if (response.ok && response.status !== 206 && (response.type === 'basic' || response.type === 'cors')) {
        await cache.put(request, response.clone());
      }
      return response;
    } catch (error) {
      return cached || Response.error();
    }
  })();
  if (staleWhileRevalidate && cached) {
    if (event && typeof event.waitUntil === 'function') event.waitUntil(networkFetch);
    return cached;
  }
  return networkFetch;
}

async function handleNavigation(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const response = await fetch(request);
    if (response.ok && response.type === 'basic') await cache.put(request, response.clone());
    return response;
  } catch (error) {
    return await cache.match(request)
      || await cache.match(new URL('./index.html', self.registration.scope).href)
      || new Response('RetroTitles is offline and its app shell has not been cached yet.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

function extractStreamIdFromUrl(urlStr) {
  if (!urlStr) return '';
  try {
    const parsed = new URL(urlStr, self.location.origin);
    if (parsed.origin !== self.location.origin) return '';
    const idx = parsed.pathname.indexOf('/__game/');
    if (idx < 0) return '';
    const rest = parsed.pathname.slice(idx + 8);
    return rest.split('/')[0] || '';
  } catch (error) {
    return '';
  }
}

const SHELL_PATH_SET = new Set(SHELL_FILES.map(item => item.replace(/^\.\//, '')));

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  const gamePath = url.pathname.indexOf('/__game/');
  if (gamePath >= 0) {
    if (request.method !== 'GET' && request.method !== 'HEAD' && request.method !== 'POST') {
      event.respondWith(new Response('Method not allowed', { status: 405, headers: streamHeaders('text/plain; charset=utf-8') }));
      return;
    }
    const parts = url.pathname.slice(gamePath + 8).split('/');
    const streamId = parts.shift();
    let path;
    try {
      path = decodeURIComponent(parts.join('/'));
    } catch (error) {
      event.respondWith(new Response('Invalid game file path.', { status: 400 }));
      return;
    }
    event.respondWith(handleGameFile(request, streamId, path));
    return;
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') return;
  if (url.origin !== self.location.origin) return;
  if (request.mode !== 'navigate') {
    const refStreamId = extractStreamIdFromUrl(request.referrer);
    event.respondWith((async () => {
      let streamId = refStreamId;
      let clientUrl = '';
      if (!streamId && event.clientId) {
        try {
          const client = await self.clients.get(event.clientId);
          clientUrl = (client && client.url) || '';
          streamId = extractStreamIdFromUrl(clientUrl);
        } catch (error) {}
      }
      let relPath = '';
      try {
        relPath = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
      } catch (error) {
        return new Response('Invalid game file path.', { status: 400 });
      }
      if (!streamId && lastActiveStreamId && relPath && !relPath.startsWith('runtime/') && !relPath.startsWith('src/') && relPath !== 'sw.js' && !SHELL_PATH_SET.has(relPath)) {
        try {
          const winClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
          for (const winClient of winClients) {
            const candidate = extractStreamIdFromUrl(winClient.url);
            if (candidate) { streamId = candidate; break; }
          }
        } catch (error) {}
        if (!streamId && lastActiveStreamId) {
          streamId = lastActiveStreamId;
        }
      }
      if (streamId) {
        if (!relPath) {
          return new Response('Not found: /', { status: 404, headers: streamHeaders('text/plain; charset=utf-8') });
        }
        if (!relPath.startsWith('runtime/') && relPath !== 'sw.js') {
          return handleGameFile(request, streamId, relPath);
        }
      }
      if (request.headers.has('range')) return fetch(request);
      const isHead = request.method === 'HEAD';
      const cacheKey = isHead ? new Request(request.url, { method: 'GET' }) : request;
      const shellCache = await caches.open(SHELL_CACHE);
      const shellMatch = await shellCache.match(cacheKey);
      if (isHead) {
        const match = shellMatch || await (await caches.open(RUNTIME_CACHE)).match(cacheKey);
        if (match) {
          return new Response(null, { status: match.status, statusText: match.statusText, headers: new Headers(match.headers) });
        }
        return fetch(request);
      }
      if (shellMatch) return handleAppAsset(request, shellCache, false, shellMatch, true, event);
      const runtimeCache = await caches.open(RUNTIME_CACHE);
      return handleAppAsset(request, runtimeCache, relPath.startsWith('runtime/'));
    })());
    return;
  }
  if (request.method !== 'GET') return;
  event.respondWith(handleNavigation(request));
});
