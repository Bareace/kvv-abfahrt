// Hand-written samples shaped like real KVV EFA responses (values are
// strings, single results may come back as objects instead of arrays).

export function efaTime(year, month, day, hour, minute) {
  return {
    year: String(year), month: String(month), day: String(day),
    weekday: '5', hour: String(hour), minute: String(minute).padStart(2, '0'),
  };
}

/** Builds an EFA DM response. `deps` items: { line, motType, dir, plat, at, real, delay, rt } */
export function dmResponse(stop, deps) {
  return {
    parameters: [],
    dm: {
      input: { input: stop.id },
      points: {
        point: {
          usage: 'dm', type: 'any', name: stop.name, stateless: stop.id,
          ref: { id: stop.id, place: 'Karlsruhe', coords: '8.410306,49.009309' },
        },
      },
    },
    departureList: deps.map((d, i) => ({
      stopID: stop.id,
      platform: d.plat ?? '1',
      platformName: d.plat ?? '1',
      stopName: stop.name,
      nameWO: stop.name.replace(/^Karlsruhe,\s*/, ''),
      countdown: '0',
      dateTime: d.at,
      ...(d.real && { realDateTime: d.real }),
      servingLine: {
        key: String(1000 + i),
        code: '4',
        number: d.line,
        symbol: d.line,
        motType: String(d.motType ?? 4),
        realtime: d.rt === false ? '0' : '1',
        direction: d.dir,
        directionFrom: stop.name,
        name: 'Straßenbahn',
        ...(d.delay != null && { delay: String(d.delay) }),
        stateless: `kvv:2100${i}:E:H:j26:${i}`,
      },
      operator: { code: '02', name: 'VBK' },
    })),
  };
}

export const stopFinderResponse = {
  stopFinder: {
    message: [],
    input: { input: 'Kronenplatz' },
    points: [
      {
        usage: 'sf', type: 'any', name: 'Bietigheim-Bissingen, Kronenplatz',
        stateless: 'streetID:1500000242', anyType: 'street', quality: '1000', best: '0',
        object: 'Kronenplatz', ref: { id: '1500000242', place: 'Bietigheim-Bissingen', coords: '9.129623,48.960142' },
      },
      {
        usage: 'sf', type: 'any', name: 'Winnenden, Kronenplatz', stateless: '5003637', anyType: 'stop',
        quality: '1000', best: '0', object: 'Kronenplatz', ref: { id: '5003637', place: 'Winnenden', coords: '9.396037,48.877097' },
      },
      {
        usage: 'sf', type: 'any', name: 'Karlsruhe, Kronenplatz', stateless: '7000080', anyType: 'stop',
        quality: '1000', best: '0', object: 'Kronenplatz', ref: { id: '7000080', place: 'Karlsruhe', coords: '8.410073,49.008855' },
      },
      {
        usage: 'sf', type: 'any', name: 'Karlsruhe, Kronenplatz (U)', stateless: '7001002', anyType: 'stop',
        quality: '1000', best: '1', object: 'Kronenplatz (U)', ref: { id: '7001002', place: 'Karlsruhe', coords: '8.410306,49.009309' },
      },
    ],
  },
};
