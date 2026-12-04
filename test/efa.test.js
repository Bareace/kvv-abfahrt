import test from 'node:test';
import assert from 'node:assert/strict';
import {
  asArray, berlinLocalToEpoch, cleanPlatform, efaDateToEpoch, normalizeDeparture, parseDepartures, parseStops, productFor,
} from '../src/efa.js';
import { dmResponse, efaTime, stopFinderResponse } from './fixtures.js';

test('Berlin wall-clock time converts correctly in winter and summer', () => {
  assert.equal(new Date(berlinLocalToEpoch(2026, 12, 3, 23, 10)).toISOString(), '2026-12-03T22:10:00.000Z');
  assert.equal(new Date(berlinLocalToEpoch(2026, 7, 1, 12, 0)).toISOString(), '2026-07-01T10:00:00.000Z');
  // Just after the spring-forward switch (02:00 → 03:00 on 29 March 2026).
  assert.equal(new Date(berlinLocalToEpoch(2026, 3, 29, 3, 30)).toISOString(), '2026-03-29T01:30:00.000Z');
});

test('efaDateToEpoch handles missing and malformed input', () => {
  assert.equal(efaDateToEpoch(undefined), null);
  assert.equal(efaDateToEpoch({ year: 'x', month: '1', day: '1', hour: '1', minute: '1' }), null);
  assert.equal(efaDateToEpoch(efaTime(2026, 12, 4, 8, 5)), Date.parse('2026-12-04T07:05:00Z'));
});

test('asArray unwraps EFA single-object lists', () => {
  assert.deepEqual(asArray(null), []);
  assert.deepEqual(asArray([1, 2]), [1, 2]);
  assert.deepEqual(asArray({ point: { a: 1 } }), [{ a: 1 }]);
  assert.deepEqual(asArray({ departure: [{ a: 1 }] }), [{ a: 1 }]);
});

test('productFor maps motType and S-lines', () => {
  assert.equal(productFor('4', '2'), 'tram');
  assert.equal(productFor('0', 'S1'), 'sbahn');
  assert.equal(productFor('5', '62'), 'bus');
  assert.equal(productFor('99', 'X'), 'other');
});

test('parseStops keeps only stops and puts Karlsruhe first', () => {
  const stops = parseStops(stopFinderResponse);
  assert.deepEqual(stops.map((s) => s.id), ['7001002', '7000080', '5003637']);
  assert.equal(stops[0].shortName, 'Kronenplatz (U)');
  assert.deepEqual(stops[0].coords, { lat: 49.009309, lon: 8.410306 });
});

test('parseStops accepts a single point wrapped in an object', () => {
  const stops = parseStops({ stopFinder: { points: { point: stopFinderResponse.stopFinder.points[3] } } });
  assert.equal(stops.length, 1);
  assert.equal(stops[0].id, '7001002');
});

test('parseDepartures normalises delay, cancellation and sorting', () => {
  const stop = { id: '7001002', name: 'Karlsruhe, Kronenplatz (U)' };
  const json = dmResponse(stop, [
    { line: '2', dir: 'Wolfartsweier', at: efaTime(2026, 12, 4, 8, 10), real: efaTime(2026, 12, 4, 8, 13), delay: 3 },
    { line: 'S1', motType: 1, dir: 'Hochstetten', at: efaTime(2026, 12, 4, 8, 5), real: efaTime(2026, 12, 4, 8, 5), delay: 0, plat: '2' },
    { line: 'S11', motType: 1, dir: 'Ittersbach', at: efaTime(2026, 12, 4, 8, 7), delay: -9999 },
    { line: '62', motType: 5, dir: 'Entenfang', at: efaTime(2026, 12, 4, 8, 20), rt: false },
  ]);
  const { stop: parsedStop, departures } = parseDepartures(json);

  assert.deepEqual(parsedStop, { id: '7001002', name: 'Karlsruhe, Kronenplatz (U)' });
  assert.deepEqual(departures.map((d) => d.line), ['S1', 'S11', '2', '62']);

  const [s1, s11, tram2, bus] = departures;
  assert.equal(s1.product, 'sbahn');
  assert.equal(s1.delayMin, 0);
  assert.equal(s1.platform, '2');
  assert.equal(s11.cancelled, true);
  assert.equal(s11.delayMin, null);
  assert.equal(tram2.delayMin, 3);
  assert.equal(tram2.time - tram2.plannedTime, 3 * 60000);
  assert.equal(bus.realtime, false);
  assert.equal(bus.product, 'bus');
  assert.equal(bus.delayMin, null);
});

test('delay without realDateTime still shifts the expected time', () => {
  const d = normalizeDeparture({
    dateTime: efaTime(2026, 12, 4, 9, 0),
    servingLine: { symbol: '5', motType: '4', realtime: '1', delay: '4', direction: 'Rheinhafen' },
  });
  assert.equal(d.delayMin, 4);
  assert.equal(d.time - d.plannedTime, 4 * 60000);
});

test('platform names lose their "Gleis" prefix', () => {
  assert.equal(cleanPlatform('Gleis 3'), '3');
  assert.equal(cleanPlatform('Gleis 2(U)'), '2 (U)');
  assert.equal(cleanPlatform('Bstg. 1'), '1');
  assert.equal(cleanPlatform(''), null);
});

test('entries without a time are dropped', () => {
  assert.equal(normalizeDeparture({ servingLine: { symbol: '1' } }), null);
  assert.deepEqual(parseDepartures({ departureList: null }).departures, []);
});
