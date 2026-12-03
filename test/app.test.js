import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { dmResponse, efaTime, stopFinderResponse } from './fixtures.js';

function fakeFetch(handler) {
  const calls = [];
  const fn = async (url) => {
    calls.push(new URL(url));
    const { status = 200, body } = await handler(new URL(url));
    return { ok: status < 400, status, text: async () => JSON.stringify(body) };
  };
  fn.calls = calls;
  return fn;
}

async function withServer(options, run) {
  const server = createApp(options);
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try { await run(base); } finally { server.close(); }
}

const dm = dmResponse({ id: '7000090', name: 'Karlsruhe, Hauptbahnhof' }, [
  { line: 'S1', motType: 1, dir: 'Bad Herrenalb', at: efaTime(2026, 12, 4, 8, 5), delay: 0 },
]);

test('GET /api/departures proxies and normalises the departure monitor', async () => {
  const fetch = fakeFetch(() => ({ body: dm }));
  await withServer({ fetch, dmUrl: 'https://efa.test/dm' }, async (base) => {
    const r = await globalThis.fetch(`${base}/api/departures?stop=7000090&limit=5`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('access-control-allow-origin'), '*');
    const body = await r.json();
    assert.equal(body.stop.name, 'Karlsruhe, Hauptbahnhof');
    assert.equal(body.departures[0].line, 'S1');

    const upstream = fetch.calls[0];
    assert.equal(upstream.searchParams.get('name_dm'), '7000090');
    assert.equal(upstream.searchParams.get('outputFormat'), 'JSON');
    assert.equal(upstream.searchParams.get('limit'), '5');
  });
});

test('departures are cached for a short time', async () => {
  const fetch = fakeFetch(() => ({ body: dm }));
  await withServer({ fetch, dmUrl: 'https://efa.test/dm' }, async (base) => {
    await globalThis.fetch(`${base}/api/departures?stop=7000090`);
    await globalThis.fetch(`${base}/api/departures?stop=7000090`);
    assert.equal(fetch.calls.length, 1);
  });
});

test('GET /api/stops keeps the stop finder action parameter', async () => {
  const fetch = fakeFetch(() => ({ body: stopFinderResponse }));
  await withServer({ fetch, stopFinderUrl: 'https://kvv.test/tunnel.php?action=XSLT_STOPFINDER_REQUEST' }, async (base) => {
    const body = await (await globalThis.fetch(`${base}/api/stops?q=Kronenplatz`)).json();
    assert.equal(body.stops[0].id, '7001002');
    assert.equal(fetch.calls[0].searchParams.get('action'), 'XSLT_STOPFINDER_REQUEST');
    assert.equal(fetch.calls[0].searchParams.get('name_sf'), 'Kronenplatz');
  });
});

test('input validation and upstream errors', async () => {
  const fetch = fakeFetch(() => ({ status: 503, body: {} }));
  await withServer({ fetch }, async (base) => {
    assert.equal((await globalThis.fetch(`${base}/api/stops?q=a`)).status, 400);
    assert.equal((await globalThis.fetch(`${base}/api/departures?stop=abc`)).status, 400);
    const r = await globalThis.fetch(`${base}/api/departures?stop=7000090`);
    assert.equal(r.status, 502);
    assert.deepEqual(await r.json(), { error: 'upstream_unavailable' });
  });
});

test('serves the web app and blocks path traversal', async () => {
  await withServer({ fetch: fakeFetch(() => ({ body: {} })) }, async (base) => {
    const index = await globalThis.fetch(`${base}/`);
    assert.equal(index.status, 200);
    assert.match(index.headers.get('content-type'), /text\/html/);
    assert.match(await index.text(), /Abfahrt/);
    const evil = await globalThis.fetch(`${base}/..%2Fpackage.json`);
    assert.notEqual(evil.status, 200);
  });
});
