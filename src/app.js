import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDepartures, parseStops } from './efa.js';

const PUBLIC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public');

export const DEFAULTS = {
  // Departure monitor (verified working with JSON output).
  dmUrl: 'https://projekte.kvv-efa.de/sl3-alone/XSLT_DM_REQUEST',
  // Stop finder, via the tunnel KVV's own website uses.
  stopFinderUrl: 'https://www.kvv.de/tunnelEfaDirect.php?action=XSLT_STOPFINDER_REQUEST',
  departuresTtlMs: 15_000,
  stopsTtlMs: 6 * 60 * 60 * 1000,
  upstreamTimeoutMs: 8_000,
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

class TtlCache {
  constructor(maxEntries = 500) { this.map = new Map(); this.max = maxEntries; }
  get(key) {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (hit.expires < Date.now()) { this.map.delete(key); return undefined; }
    return hit.value;
  }
  set(key, value, ttlMs) {
    if (this.map.size >= this.max) this.map.delete(this.map.keys().next().value);
    this.map.set(key, { value, expires: Date.now() + ttlMs });
  }
}

function sendJson(res, status, body, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(body));
}

export function createApp(options = {}) {
  const cfg = { ...DEFAULTS, ...options };
  const fetchImpl = cfg.fetch ?? globalThis.fetch;
  const cache = new TtlCache();
  const inflight = new Map();

  async function efa(baseUrl, params, ttlMs) {
    const url = new URL(baseUrl);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    const key = url.toString();
    const cached = cache.get(key);
    if (cached) return cached;
    // Collapse concurrent identical requests into one upstream call.
    if (inflight.has(key)) return inflight.get(key);
    const p = (async () => {
      const r = await fetchImpl(key, {
        headers: { Accept: 'application/json', 'User-Agent': 'kvv-abfahrt (github)' },
        signal: AbortSignal.timeout(cfg.upstreamTimeoutMs),
      });
      if (!r.ok) throw new Error(`upstream ${r.status}`);
      const json = JSON.parse(await r.text());
      cache.set(key, json, ttlMs);
      return json;
    })().finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  }

  async function handleStops(query, res) {
    const q = (query.get('q') ?? '').trim();
    if (q.length < 2) return sendJson(res, 400, { error: 'query_too_short' });
    const json = await efa(cfg.stopFinderUrl, {
      outputFormat: 'JSON',
      coordOutputFormat: 'WGS84[dd.ddddd]',
      type_sf: 'any',
      anyObjFilter_sf: '2', // stops only
      name_sf: q,
    }, cfg.stopsTtlMs);
    sendJson(res, 200, { stops: parseStops(json).slice(0, 15) });
  }

  async function handleDepartures(query, res) {
    const stop = query.get('stop') ?? '';
    if (!/^\d{5,9}$/.test(stop)) return sendJson(res, 400, { error: 'invalid_stop_id' });
    const limit = Math.min(Math.max(Number(query.get('limit')) || 40, 1), 100);
    const json = await efa(cfg.dmUrl, {
      outputFormat: 'JSON',
      coordOutputFormat: 'WGS84[dd.ddddd]',
      depType: 'stopEvents',
      locationServerActive: '1',
      mode: 'direct',
      name_dm: stop,
      type_dm: 'stop',
      useOnlyStops: '1',
      useRealtime: '1',
      limit: String(limit),
    }, cfg.departuresTtlMs);
    const parsed = parseDepartures(json);
    sendJson(res, 200, { ...parsed, fetchedAt: Date.now() });
  }

  async function serveStatic(pathname, res) {
    const rel = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
    const file = path.resolve(PUBLIC_DIR, `.${rel}`);
    if (!file.startsWith(PUBLIC_DIR + path.sep)) {
      res.writeHead(403).end();
      return;
    }
    try {
      if (!(await stat(file)).isFile()) throw new Error('not a file');
      const body = await readFile(file);
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file)] ?? 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      res.end(body);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain' }).end('Not found');
    }
  }

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (req.method === 'OPTIONS') {
        res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET' });
        return res.end();
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'method_not_allowed' });
      switch (url.pathname) {
        case '/healthz': return sendJson(res, 200, { ok: true });
        case '/api/stops': return await handleStops(url.searchParams, res);
        case '/api/departures': return await handleDepartures(url.searchParams, res);
        default: return await serveStatic(url.pathname, res);
      }
    } catch (err) {
      console.error(`[${req.method} ${url.pathname}]`, err.message);
      if (!res.headersSent) sendJson(res, 502, { error: 'upstream_unavailable' });
    }
  });
}
