import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAllFeeds } from './lib/feeds.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

let lastManualRefreshMs = 0;

function sendJson(res, status, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(reqUrl.pathname);

  if (pathname === '/api/feeds') {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
      });
      res.end();
      return;
    }
    try {
      const requestedForce = reqUrl.searchParams.get('force') === '1';
      // Light rate guard so rapid taps don't hammer publisher RSS endpoints
      const now = Date.now();
      const force = requestedForce && now - lastManualRefreshMs > 12_000;
      if (force) lastManualRefreshMs = now;
      const category = reqUrl.searchParams.get('category') || 'all';
      const data = await getAllFeeds({ force, category });
      sendJson(res, 200, data, {
        'Access-Control-Allow-Origin': '*',
      });
    } catch (err) {
      sendJson(res, 502, { error: 'Feed proxy failed', detail: err.message });
    }
    return;
  }

  if (pathname === '/api/health') {
    try {
      const data = await getAllFeeds({ force: false });
      sendJson(res, 200, {
        status: 'ok',
        updatedAt: data.updatedAt,
        totalItems: data.totalItems,
        sources: data.sources.map((s) => ({
          id: s.id,
          name: s.name,
          category: s.category,
          status: s.status,
          itemCount: s.itemCount,
          usedFallback: Boolean(s.usedFallback),
          latencyMs: s.latencyMs,
        })),
      });
    } catch (err) {
      sendJson(res, 500, { status: 'error', detail: err.message });
    }
    return;
  }

  // Static file serving from public/
  const safePath = pathname === '/' ? '/index.html' : pathname;
  const resolved = path.normalize(path.join(PUBLIC_DIR, safePath));
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  try {
    let target = resolved;
    let stat = await fs.stat(target).catch(() => null);
    if (!stat || stat.isDirectory()) {
      target = path.join(PUBLIC_DIR, 'index.html');
      stat = await fs.stat(target);
    }

    const ext = path.extname(target).toLowerCase();
    const base = path.basename(target);
    const contentType = base === 'manifest.json'
      ? 'application/manifest+json; charset=utf-8'
      : (MIME[ext] || 'application/octet-stream');

    const headers = {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    };

    if (base === 'sw.js') {
      headers['Cache-Control'] = 'no-cache, no-store, must-revalidate';
      headers['Service-Worker-Allowed'] = '/';
    } else if (base === 'index.html' || base === 'manifest.json') {
      headers['Cache-Control'] = 'no-cache';
    } else {
      headers['Cache-Control'] = 'public, max-age=3600';
    }

    const data = await fs.readFile(target);
    res.writeHead(200, headers);
    res.end(data);
  } catch (err) {
    res.writeHead(404);
    res.end('Not Found');
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Varta PWA server listening on http://localhost:${PORT}`);
});
