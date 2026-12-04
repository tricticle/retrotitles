const path = require('path');
const express = require('express');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;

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
  next();
});

app.use(express.static(ROOT, {
  index: 'index.html',
  extensions: ['html'],
  setHeaders(res, filePath) {
    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.wasm') {
      res.setHeader('Content-Type', 'application/wasm');
    } else if (ext === '.js' || ext === '.mjs') {
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
    } else if (ext === '.webmanifest') {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
    } else if (ext === '.data') {
      res.setHeader('Content-Type', 'application/octet-stream');
    } else if (ext === '.json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    if (filePath.endsWith('sw.js')) {
      res.setHeader('Cache-Control', 'no-cache');
    }
  }
}));

app.listen(PORT, '0.0.0.0', () => {
  console.log(`RetroTitles GameHub listening on http://0.0.0.0:${PORT}`);
});
