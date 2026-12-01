# USGS Earthquake Dashboard

A web map of USGS earthquakes around a point you choose, filtered by radius, time and magnitude. The browser talks only to our own backend, which calls the [USGS FDSN Event API](https://earthquake.usgs.gov/fdsnws/event/1/); the map uses OpenStreetMap tiles, so no API key is needed anywhere.

## Requirements

- Node `>=22.12` (`.nvmrc` pins 24)
- pnpm 9 (`corepack enable` gives you the version pinned in `package.json`)
- Internet access to `earthquake.usgs.gov` (backend) and `tile.openstreetmap.org` (browser)

## Run the app

```bash
pnpm install
pnpm dev
```

Open http://localhost:5173. `pnpm dev` starts both parts:

- the backend (Fastify) on `127.0.0.1:3001` — `GET /api/earthquakes`
- the web app (Vite + React + Leaflet) on port 5173, which forwards `/api` to the backend

The app asks for your location. Allow it to search 100 km around you; block it to see worldwide results and click the map to pick a point. Then change the radius, time (24 h / 7 days / 30 days / custom dates) and magnitude range; every change searches by itself.

Production build:

```bash
pnpm build
pnpm --filter @quake/server start      # backend from apps/server/dist
pnpm --filter @quake/web preview       # serves apps/web/dist on :4173, /api forwarded to :3001
```

Environment (all optional): `PORT` and `HOST` for the backend (default `3001`, `127.0.0.1`); `API_TARGET` for the web dev/preview proxy (default `http://127.0.0.1:3001`).

If the map shows only the note "Map background couldn't load", your DNS or network is blocking `tile.openstreetmap.org`; results still work (see `NOTES.md`).

## Run the tests and checks

```bash
pnpm test        # all Vitest projects (shared, server, web); USGS is mocked with MSW
pnpm lint
pnpm typecheck
pnpm build
```

One project only: `pnpm exec vitest run --project server` (or `web`, `shared`).

The automated tests never call the live USGS API. Two hand-run scripts do, and print Markdown tables:

```bash
pnpm bench       # KR-2 latency p95 (10 uncached runs), cached repeat, capped payload size
pnpm contract    # KR-1: backend results vs direct USGS calls for a fixed query set
```

Their latest results are recorded in `NOTES.md`.

## How it works

```
browser ──/api/earthquakes──▶ backend (Fastify + Zod) ──/count + /query in parallel──▶ USGS
   ▲                              │  validate filters (400 with field + message)
   └──── slim events, total, ─────┘  60 s cache keyed by the resolved USGS query
         fetchedAt, capped,          10 s USGS timeout (504), one log line per request
         completeFromMag
```

- `packages/shared` — the search contract (Zod schema, messages, result types) used by both sides.
- `apps/server` — `GET /api/earthquakes?mode=circle|world&lat&lon&radiusKm&period=24h|7d|30d|custom&start&end&minMag&maxMag`.
- `apps/web` — one screen: full-bleed map, floating filter panel, banners (location fallback, capped result, USGS unavailable), event popup.

Key behaviour: results are never older than 60 s and always show the USGS fetched-at time; when more than 20,000 events match, the 20,000 strongest are shown with a banner giving both counts and the magnitude from which the result is complete; when USGS fails, nothing stale is shown and you can retry.

## Where the decisions are

- `_bmad-output/epic-earthquake-dashboard/` — PRD, epic, UX (`EXPERIENCE.md`, `DESIGN.md`, mockup), the three stories and their implementation plans with review logs.
- `NOTES.md` — checks done by hand or outside the AI tool, live measurements.
- `AGENTS.md` / `CLAUDE.md` — the agent instructions used throughout.
- `ai-logs/` — the AI session logs, unedited.
