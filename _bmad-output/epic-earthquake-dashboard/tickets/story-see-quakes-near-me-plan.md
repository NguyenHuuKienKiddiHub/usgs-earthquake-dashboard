---
title: 'See quakes near me — scaffold, USGS backend and first map'
type: feature
ticket: '1'
created: '2026-12-01'
status: built
baseline_revision: 'd1be9929da18cbe7372ae922201d2db0248323a2'
route: full
route_source: auto
risk: high
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/epic-earthquake-dashboard/tickets/story-see-quakes-near-me.md'
  - '{project-root}/_bmad-output/epic-earthquake-dashboard/ux-epic-earthquake-dashboard/EXPERIENCE.md'
  - '{project-root}/_bmad-output/epic-earthquake-dashboard/ux-epic-earthquake-dashboard/DESIGN.md'
  - '{project-root}/_bmad-output/epic-earthquake-dashboard/ux-epic-earthquake-dashboard/mockups/key-map.html'
  - '{project-root}/AGENTS.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** The repo holds only planning documents. A resident cannot yet open a map and see USGS quakes near them, and stories 2 and 3 have no scaffold or backend to build on.

**Approach:** Scaffold a pnpm TypeScript monorepo (Fastify + Zod server, React + Vite + react-leaflet web, shared types/schema), build the validated, cached, parallel count+fetch search endpoint with one log line per request, and the single map screen covering story 1's states: asking for location, location allowed, fallback, loading, populated, details open, tiles failed. The ticket's 12 criteria are the acceptance bar.

## Boundaries & Constraints

**Always:** Browser calls only `/api/*` on our backend (C1). Every USGS request carries `minmagnitude` and `maxmagnitude` (C5). Tests mock USGS with MSW, `onUnhandledRequest: 'error'` (C6). OSM tiles with visible attribution, no prefetch (C4). Microcopy keys from EXPERIENCE.md verbatim; tokens from DESIGN.md. System fonts, inline SVG, nothing from a CDN.

**Never:** Map click moving the point, radius/time/magnitude controls that change the search, latest-only, empty card, showing validation messages under fields (story 2). Cap banner, 10 s USGS timeout, USGS-unavailable banner/retry, benchmark and contract scripts (story 3). Pan or zoom starting a search. API keys anywhere. Editing `ai-logs/`. Rewriting git history.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Circle search | `mode=circle&lat&lon&radiusKm=100&period=7d&minMag=2.5&maxMag=10` | 200 `{events, total, fetchedAt, capped}`; `/count` and `/query` started together | — |
| Worldwide search | `mode=world&period=7d&minMag=2.5&maxMag=10` | 200, USGS called without latitude/longitude/maxradiuskm | — |
| Capped | USGS count 20,001 | `capped: true`, events = what `/query` returned | — |
| Bad filter | radius 5 or 1001; mag −1.1/10.1; min>max; start ≥ end; end > now; mode missing/unknown; circle missing lat/lon/radius; world with lat/lon/radius; non-numeric or missing field | 400 `{error, field}`; date texts verbatim from PRD | MSW records zero USGS requests |
| Cache hit | Same filters within 60 s (preset: same rounded minute) | Same `fetchedAt`, no USGS request | Fresh fetch at ≥ T+60 s |
| USGS error | USGS non-2xx | 502 `{error}` (UI handling is story 3) | Log line still written |

</frozen-after-approval>

## Code Map

Greenfield: repo has only `AGENTS.md`, `CLAUDE.md` (`@AGENTS.md`), `.gitignore` (already ignores `node_modules`, `dist`, `coverage`, `.env*`), `_bmad*`, `skills-lock.json`. Node 24.3 and pnpm 9.15 installed. Do not touch `_bmad/`, `_bmad-output/` (except this plan), `.claude/`.

Live USGS facts checked this session (2026-12-01): `/count?format=geojson` → `{"count":N,"maxAllowed":20000}`; `/query?format=geojson&orderby=magnitude&limit=N` → FeatureCollection, feature `id`, `properties.{mag,place,time(ms),url}`, `geometry.coordinates [lon,lat,depthKm]`; circle needs all of `latitude`, `longitude`, `maxradiuskm` (else 400); times without zone are UTC.

## Tasks & Acceptance

**Execution:**
- [x] `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, `eslint.config.js`, `vitest.config.ts`, `commitlint.config.js`, `.husky/commit-msg`, `.nvmrc` -- root scripts `dev`, `test`, `lint`, `typecheck`, `build`; `engines.node >=22.12`; Vitest `test.projects` for server and web; husky + `@commitlint/config-conventional` -- C6, criterion 1
- [x] `packages/shared/src/search.ts` -- Zod `searchQuerySchema` (discriminated on `mode`, period `24h|7d|30d|custom` with `start`/`end` ISO for custom, refinements with PRD messages, each error tagged with its `field`), `SlimEvent`, `SearchResult` types -- one contract for server now and web validation in story 2
- [x] `apps/server/src/{app.ts,index.ts,usgs.ts,cache.ts,search-route.ts}` -- `buildApp({clock, usgsBaseUrl, logger})` for tests; route `GET /api/earthquakes`; `resolveTimes` rounds now to the minute; USGS params built once and used as cache key; `Promise.all([count, query])`; slim mapping; TTL 60 s cache; `disableRequestLogging: true` plus one `log.info` per request with all R11 fields (null where not applicable) -- criteria 6–9
- [x] `apps/server/test/*.test.ts` -- MSW: matrix rows, parallelism (both handlers entered before either resolves), every USGS URL has both magnitude params, slim field set, cache hit / expiry via injected clock, exactly one log line per request with nulls, rejected requests reach no handler
- [x] `apps/web/{index.html,vite.config.ts,src/main.tsx,src/App.tsx}` -- Vite proxy `/api` → server; app state: `locating` → `circle` | `world`; geolocation `getCurrentPosition({timeout: 5000})` (spec excludes permission time); "Use my location" retries -- criteria 2–4
- [x] `apps/web/src/{api.ts,format.ts,magnitude.ts,geo.ts,copy.ts}` -- fetch `/api/earthquakes`; time/offset/count formatters; mag colour/radius per DESIGN.md; haversine km; microcopy table as constants
- [x] `apps/web/src/components/{MapView,QuakeLayer,EventPopup,FilterPanel,LocationCard,Banner,Legend}.tsx`, `src/styles.css` -- OSM `TileLayer` with `tileerror` → `tiles.failed` note; dashed circle + point; canvas-rendered `CircleMarker`s sorted ascending by mag, 35 % opacity while loading, selected stroke; popup per criterion 5 with Esc handled at document level; panel (read-only filter values, status live region, loading bar, collapse, starts collapsed < 1024 px); fit circle with left padding for the panel; attribution never covered -- criteria 2–5, 10–12
- [x] `apps/web/src/**/*.test.ts(x)` -- Vitest + Testing Library + MSW for `/api`: formatters, mag scale, haversine, popup rows (distance hidden in world), status text, geolocation fallback paths (deny, unavailable, timeout) with a stubbed `navigator.geolocation`, request sent in world mode
- [x] `AGENTS.md` -- confirmed stack, Node version, install/dev/test/lint/typecheck commands; remove the three TODOs -- criterion 1
- [x] `NOTES.md` -- create; record UX-OQ-1 answer (do Leaflet circle markers take keyboard focus?) as "checked X, saw Y"

**Acceptance Criteria:**
- Given a fresh clone, when running `pnpm install && pnpm test && pnpm lint && pnpm typecheck`, then all pass with no request to `earthquake.usgs.gov`, and `pnpm dev` serves the app with its backend.
- Given a commit message `bad message`, when committing, then the commit-msg hook rejects it.
- Given the ticket's criteria 2–5 and 10–12, when the app runs in a browser, then each holds (the person checks the live run and writes NOTES.md, ticket Notes).

## Review Triage Log

Pass 1 (lens: quick) — high 0, medium 2, low 3, false 2, maybe-false 0.

| # | Finding | Verdict | Route | Evidence / action |
|---|---|---|---|---|
| 1 | Live browser check (ticket Notes, HITL) not done before review | false | rejected | Names no code defect; it is the person's step, raised again at presentation |
| 2 | `App.tsx` `runSearch`: stale world response overwrites circle result after "Use my location" | medium | patch | Confirmed: no request id, button enabled while loading; add request counter, drop stale responses |
| 3 | `MapView.tsx` popup opens under panel/banners (panel z-index above map, no autoPan padding) | medium | patch | Confirmed in `styles.css` (`.map` z 0, `.panel`/`.overlays` above); add `autoPanPadding*` |
| 4 | `styles.css` `.legend` overlaps attribution below ~520 px | low | patch | Confirmed fixed bottom-left at z 1000 with no narrow rule; direct CSS fix |
| 5 | `App.test.tsx` dimming test never starts a second search | low | patch | Confirmed; test corrected |
| 6 | "New search closes popup" test passes via `useMyLocation` clearing selection | false | rejected | In story 1 every new search after a result goes through `useMyLocation`, so the asserted behaviour is the real one; story 2 adds its own triggers and tests |
| 7 | `usgsTime` drops milliseconds after ms-precision validation | low | rejected | Real only for direct API callers sending sub-second times; UI sends whole seconds; fix adds new rules |

## Design Notes

- Request contract (shared): `mode=circle|world`, `lat`, `lon`, `radiusKm` (10–1000), `period`, `start`, `end`, `minMag`, `maxMag` (−1..10). Error body `{error: string, field: string}` so story 2 can place messages under fields. "End in the future" = `end > now`; story 2's custom picker must clamp a today end date to now.
- Cache key = sorted USGS param string after resolving the period, so presets within one rounded minute share an entry. Evict expired entries on write; no size tuning.
- `fetchedAt` = ISO time when both USGS answers arrived; served unchanged from cache.
- Larger on top: add markers in ascending magnitude to one canvas renderer (canvas draws in add order) — scales to the 20,000 of story 3.

## Verification

**Commands:**
- `pnpm install --frozen-lockfile` -- expected: succeeds
- `pnpm test` -- expected: all pass, MSW reports no unhandled request
- `pnpm lint && pnpm typecheck` -- expected: no errors
- `echo "bad message" | pnpm exec commitlint` -- expected: non-zero exit
- `pnpm build` -- expected: web and server build

**Manual checks:**
- `pnpm dev`, open in Chrome: allow location → circle + markers + status; block → fallback banner and worldwide markers; click marker → popup; network panel shows no `earthquake.usgs.gov` request; block `tile.openstreetmap.org` → `tiles.failed` note with markers drawn.
