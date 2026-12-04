// Parsing helpers for the KVV "EFA" (Mentz) JSON API.
// The API is unofficial and loosely typed: most values are strings, and a
// list with a single element is sometimes returned as an object instead of
// an array. Everything here is defensive for that reason.

export const TIME_ZONE = 'Europe/Berlin';

// EFA "motType" codes → product category used by the UI.
const MOT_PRODUCTS = {
  0: 'train', 1: 'sbahn', 2: 'ubahn', 3: 'tram', 4: 'tram',
  5: 'bus', 6: 'bus', 7: 'bus', 8: 'cablecar', 9: 'ferry',
  10: 'ondemand', 11: 'other', 13: 'train', 14: 'train', 15: 'train',
  16: 'train', 17: 'bus', 19: 'bus',
};

export function productFor(motType, line = '') {
  if (/^S\d/i.test(line)) return 'sbahn';
  return MOT_PRODUCTS[Number(motType)] ?? 'other';
}

/** Normalises EFA's "array or single object or wrapper" lists into an array. */
export function asArray(value) {
  if (value == null) return [];
  if (Array.isArray(value)) return value;
  if (typeof value === 'object') {
    if ('point' in value) return asArray(value.point);
    if ('departure' in value) return asArray(value.departure);
  }
  return [value];
}

const berlinFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit',
});

/** Offset of Europe/Berlin from UTC at the given instant, in ms. */
function berlinOffsetMs(epochMs) {
  const p = Object.fromEntries(
    berlinFormatter.formatToParts(new Date(epochMs)).map((x) => [x.type, x.value]),
  );
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(epochMs / 1000) * 1000;
}

/** Converts a Karlsruhe wall-clock time to epoch milliseconds (DST-aware). */
export function berlinLocalToEpoch(year, month, day, hour, minute) {
  const naive = Date.UTC(year, month - 1, day, hour, minute);
  const first = naive - berlinOffsetMs(naive);
  const second = naive - berlinOffsetMs(first);
  return second;
}

/** EFA dateTime object {year, month, day, hour, minute} → epoch ms, or null. */
export function efaDateToEpoch(dt) {
  if (!dt || dt.year == null || dt.hour == null) return null;
  const n = (v) => Number.parseInt(v, 10);
  const parts = [n(dt.year), n(dt.month), n(dt.day), n(dt.hour), n(dt.minute ?? 0)];
  if (parts.some(Number.isNaN)) return null;
  return berlinLocalToEpoch(...parts);
}

function parseCoords(coords) {
  if (typeof coords !== 'string') return null;
  const [lon, lat] = coords.split(',').map(Number);
  return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon } : null;
}

// KVV stop IDs are 7 digits starting with 7 (e.g. 7000090 Hauptbahnhof).
const isKvvStop = (id) => /^7\d{6}$/.test(id);

/** XSLT_STOPFINDER_REQUEST response → list of stops, Karlsruhe area first. */
export function parseStops(json) {
  const seen = new Set();
  const stops = [];
  for (const p of asArray(json?.stopFinder?.points)) {
    if ((p.anyType ?? p.type) !== 'stop') continue;
    const id = String(p.ref?.id ?? p.stateless ?? '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    stops.push({
      id,
      name: p.name ?? '',
      shortName: p.object ?? p.name ?? '',
      place: p.ref?.place ?? p.mainLoc ?? '',
      coords: parseCoords(p.ref?.coords),
      quality: Number(p.quality) || 0,
      best: p.best === '1' || p.best === 1,
    });
  }
  return stops.sort((a, b) =>
    (isKvvStop(b.id) - isKvvStop(a.id)) || (b.best - a.best) || (b.quality - a.quality));
}

const CANCELLED_DELAY = -9999;

/** "Gleis 2(U)" / "Bstg. 3" → "2 (U)" / "3" — the UI adds its own word. */
export function cleanPlatform(raw) {
  const s = String(raw ?? '')
    .replace(/^(Gleis|Gl\.|Bahnsteig|Bstg\.?|Steig|Platform)\s*/i, '')
    .replace(/\s*\(/, ' (')
    .trim();
  return s || null;
}

/** One EFA departureList entry → compact departure object. */
export function normalizeDeparture(d) {
  const sl = d?.servingLine ?? {};
  const planned = efaDateToEpoch(d?.dateTime);
  if (planned == null) return null;
  const real = efaDateToEpoch(d?.realDateTime);
  const delayRaw = sl.delay != null && sl.delay !== '' ? Number(sl.delay) : null;
  const status = `${d?.realtimeTripStatus ?? ''} ${d?.realtimeStatus ?? ''}`;
  const cancelled = delayRaw === CANCELLED_DELAY || /CANCEL/i.test(status);

  let delayMin = null;
  if (real != null) delayMin = Math.round((real - planned) / 60000);
  else if (Number.isFinite(delayRaw) && !cancelled) delayMin = delayRaw;

  const line = String(sl.symbol || sl.number || sl.name || '?').trim();
  return {
    line,
    product: productFor(sl.motType, line),
    direction: (sl.direction ?? '').trim(),
    platform: cleanPlatform(d?.platformName || d?.platform),
    stopId: d?.stopID != null ? String(d.stopID) : null,
    stopName: d?.nameWO || d?.stopName || null,
    plannedTime: planned,
    time: real ?? (delayMin != null ? planned + delayMin * 60000 : planned),
    delayMin,
    realtime: sl.realtime === '1' || real != null,
    cancelled,
    tripId: sl.stateless ?? sl.key ?? null,
  };
}

/** XSLT_DM_REQUEST response → { stop, departures } sorted by actual time. */
export function parseDepartures(json) {
  const point = asArray(json?.dm?.points)[0] ?? null;
  const stop = point
    ? { id: String(point.ref?.id ?? point.stateless ?? ''), name: point.name ?? '' }
    : null;
  const departures = asArray(json?.departureList)
    .map(normalizeDeparture)
    .filter(Boolean)
    .sort((a, b) => a.time - b.time);
  return { stop, departures };
}
