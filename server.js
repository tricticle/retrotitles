const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const express = require('express');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;

const COMPRESSIBLE_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.webmanifest']);
const compressedCache = new Map();
const MAX_CACHE_ENTRIES = 80;
const MAX_COMPRESS_BYTES = 2 * 1024 * 1024;

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.data': 'application/octet-stream'
};

function cacheControlFor(reqPath) {
  if (reqPath === '/sw.js' || reqPath === '/' || reqPath === '/index.html') return 'no-cache';
  if (reqPath.startsWith('/runtime/') || reqPath.startsWith('/src/assets/')) return 'public, max-age=86400';
  return 'public, max-age=300';
}

function getCompressed(fullPath, stat, encoding) {
  const key = `${encoding}:${fullPath}:${stat.mtimeMs}:${stat.size}`;
  if (compressedCache.has(key)) return Promise.resolve(compressedCache.get(key));
  return new Promise((resolve, reject) => {
    fs.readFile(fullPath, (readErr, raw) => {
      if (readErr) return reject(readErr);
      const done = (compErr, out) => {
        if (compErr) return reject(compErr);
        if (compressedCache.size >= MAX_CACHE_ENTRIES) {
          const firstKey = compressedCache.keys().next().value;
          if (firstKey !== undefined) compressedCache.delete(firstKey);
        }
        compressedCache.set(key, out);
        resolve(out);
      };
      if (encoding === 'br') {
        zlib.brotliCompress(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }, done);
      } else {
        zlib.gzip(raw, { level: 6 }, done);
      }
    });
  });
}

const BLOCKED_PREFIXES = [
  '/node_modules',
  '/.git',
  '/.aistudio',
  '/.github',
  '/.vscode',
  '/claude-bughunter',
  '/scripts'
];
const BLOCKED_EXACT = new Set([
  '/server.js',
  '/package.json',
  '/package-lock.json',
  '/bun.lock',
  '/vercel.json',
  '/readme.md',
  '/.env',
  '/.env.example',
  '/.gitignore',
  '/.ds_store'
]);

app.disable('x-powered-by');

app.use((req, res, next) => {
  let rawPath = req.path || '/';
  try {
    rawPath = decodeURIComponent(rawPath);
  } catch (e) {
    res.status(400).type('text/plain').send('Bad request');
    return;
  }
  const normalized = path.posix.normalize(rawPath.replace(/\\/g, '/'));
  const reqPath = normalized.toLowerCase();
  const hasDotSegment = reqPath.split('/').some(seg => seg.startsWith('.') && seg !== '.well-known');
  if (
    hasDotSegment ||
    BLOCKED_EXACT.has(reqPath) ||
    BLOCKED_PREFIXES.some(prefix => reqPath === prefix || reqPath.startsWith(prefix + '/'))
  ) {
    res.status(404).type('text/plain').send('Not found');
    return;
  }

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Embedder-Policy', 'require-corp');
  if (reqPath.startsWith('/runtime/') || reqPath === '/jszip.min.js') {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Access-Control-Allow-Origin', '*');
  } else {
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  }
  res.setHeader('Cache-Control', cacheControlFor(reqPath));
  next();
});

// Pre-compressed static delivery (Brotli / Gzip) with in-memory cache
app.use((req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return next();
  if (req.headers.range) return next();
  const accept = String(req.headers['accept-encoding'] || '');
  const encoding = /\bbr\b/.test(accept) ? 'br' : (/\bgzip\b/.test(accept) ? 'gzip' : '');
  let relPath;
  try {
    relPath = decodeURIComponent(req.path || '/');
  } catch (e) {
    return next();
  }
  if (relPath === '/') relPath = '/index.html';
  const ext = path.extname(relPath).toLowerCase();
  if (!encoding || !COMPRESSIBLE_EXTS.has(ext)) return next();

  const resolved = path.resolve(ROOT, '.' + path.posix.normalize(relPath));
  if (!resolved.startsWith(ROOT + path.sep) && resolved !== path.join(ROOT, 'index.html')) return next();

  fs.stat(resolved, (statErr, stat) => {
    if (statErr || !stat.isFile() || stat.size < 1024 || stat.size > MAX_COMPRESS_BYTES) return next();
    getCompressed(resolved, stat, encoding).then(buf => {
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Encoding', encoding);
      res.setHeader('Content-Type', MIME_MAP[ext] || 'application/octet-stream');
      res.setHeader('Content-Length', String(buf.length));
      if (req.method === 'HEAD') res.status(200).end();
      else res.status(200).send(buf);
    }).catch(() => next());
  });
});

app.use(express.static(ROOT, {
  index: 'index.html',
  extensions: ['html'],
  setHeaders(res, filePath) {
    const ext = path.extname(filePath).toLowerCase();
    if (MIME_MAP[ext]) {
      res.setHeader('Content-Type', MIME_MAP[ext]);
    }
    if (filePath.endsWith('sw.js')) {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }
}));

app.listen(PORT, '0.0.0.0', () => {
  console.log(`RetroTitles GameHub listening on http://0.0.0.0:${PORT}`);
});
