# KVV Abfahrt

Live tram, S-Bahn and bus departures for Karlsruhe. Pick a stop, narrow it down to the lines (and direction) you care about, and see a big countdown to the next one — with live delays and cancellations from KVV.

<p align="center"><img src="docs/screenshot.png" alt="Stop view: next S1 to Bad Herrenalb in 4 minutes, followed by a list of upcoming departures" width="320"></p>

## Features

- **Stop search** across the KVV network (Karlsruhe stops are listed first)
- **Line and direction filter** — e.g. only *S1 → Bad Herrenalb* at *Kronenplatz*
- **Next departure countdown**, live delay (`+3`), platform, cancellations, scheduled-only marker (`~`)
- **Saved combinations** (stop + lines + direction) on the home screen with their next departures
- Auto-refresh every 30 s, shareable URLs (`#/stop/7001002?lines=S1&dir=Bad%20Herrenalb`)
- German, English and Turkish UI; light and dark mode; installable as a PWA on your phone
- **Zero runtime dependencies** — Node.js standard library only

## How it works

```
Browser (vanilla JS PWA)  ──►  Node server (/api/*)  ──►  KVV EFA API
                               • normalises EFA JSON       (XSLT_STOPFINDER_REQUEST,
                               • 15 s cache, request        XSLT_DM_REQUEST)
                                 de-duplication
                               • serves the static app
```

KVV's EFA endpoints aren't meant to be called directly from other websites, so the small server acts as a proxy. It also turns EFA's loosely typed responses (strings everywhere, single results returned as objects instead of arrays, Berlin wall-clock times) into a clean format:

```json
{
  "line": "S1", "product": "sbahn", "direction": "Bad Herrenalb", "platform": "3",
  "plannedTime": 1796336400000, "time": 1796336460000, "delayMin": 1,
  "realtime": true, "cancelled": false
}
```

### API

| Endpoint | Description |
| --- | --- |
| `GET /api/stops?q=kronenplatz` | Stop search (max 15 results) |
| `GET /api/departures?stop=7001002&limit=40` | Departures for a stop ID, sorted by actual time |
| `GET /healthz` | Health check |

## Run locally

Requires Node.js 20+.

```bash
git clone https://github.com/Bareace/kvv-abfahrt.git
cd kvv-abfahrt
npm start          # http://localhost:3000
npm test           # unit + integration tests (no network needed)
```

`npm run dev` restarts on file changes. Set `PORT` to change the port; `EFA_DM_URL` and `EFA_STOPFINDER_URL` override the upstream endpoints.

## Deploy

Any Node host works — there is nothing to build.

- **Render:** *New → Blueprint*, select this repo; `render.yaml` configures the rest.
- **Docker:** `docker build -t kvv-abfahrt . && docker run -p 3000:3000 kvv-abfahrt`

Open the deployed URL on your phone and use *Add to Home Screen* to install it.

## Project structure

```
server.js          entry point
src/efa.js         EFA response parsing (stops, departures, time zones)
src/app.js         HTTP server: API routes, cache, static files
public/            the web app (no build step)
test/              node:test suites with EFA-shaped fixtures
```

## Notes

- The KVV EFA API is unofficial and undocumented; it may change without notice. All parsing lives in `src/efa.js` so it is easy to adapt.
- Line colours are approximations of the KVV network map.
- Data © KVV / Karlsruher Verkehrsverbund. This project is not affiliated with KVV.

## License

MIT
