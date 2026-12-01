<!-- bmad:context -->
<!-- Verified 2026-11-30 against 6851ca0f72fe877cb225595fc3b7048054e3fd33. Managed by bmad-project-context; edits inside this block are replaced on refresh. Keep anything you want preserved outside the markers. -->

## USGS Earthquake Dashboard (Vigil take-home)

Web map dashboard of USGS earthquakes with area, time and magnitude filters; the browser talks only to our own backend, which calls USGS. Stack: pnpm TypeScript monorepo — `apps/server` (Fastify 5 + Zod 4), `apps/web` (React 19 + Vite 7 + react-leaflet 5 / Leaflet 1.9), `packages/shared` (Zod search contract and result types used by both); Vitest 4 projects + MSW 2 for tests; ESLint 9 + typescript-eslint. Planning lives in `_bmad-output/`. The assessors grade the AI session logs and git history, not the app.

## Policy

- Commit at natural points; never squash, rebase, `commit --amend` or `push --force` existing history — the history is graded evidence.
- Never put API keys or tokens in code, config, history or logs; use a no-key map provider (OpenStreetMap tiles) and, if a key ever becomes necessary, `.env` (gitignored) plus a placeholder in `.env.example`.
- Never edit, trim or summarise anything in `ai-logs/`; it must be submitted unedited.
- When the user reports work done outside the tool (docs read in a browser, manual app testing, hand edits), append it to `NOTES.md` as "checked X, saw Y", dated.
- Never state USGS API behaviour (parameters, limits, response shape) from memory; call the live API or cite the docs in the session first.
- The browser must never call `earthquake.usgs.gov` directly; all USGS traffic goes through the backend.
- Follow the OSM tile usage policy: keep the attribution visible, no bulk or offline tile prefetching.

## Where things are

- USGS query parameters and limits: https://earthquake.usgs.gov/fdsnws/event/1/ (use `/count` before large queries).
- USGS GeoJSON response fields: https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php
- OSM tile policy: https://operations.osmfoundation.org/policies/tiles/

## Running and verifying

- Node `>=22.12` (`package.json` `engines`; `.nvmrc` pins 24) and pnpm 9 (`packageManager`).
- Install: `pnpm install`. Run: `pnpm dev` (server on 127.0.0.1:3001, web on http://localhost:5173 with `/api` proxied to the server).
- Test: `pnpm test` (all Vitest projects; `pnpm exec vitest run --project server|web|shared` for one). Lint: `pnpm lint`. Typecheck: `pnpm typecheck`. Build: `pnpm build`.
- Search endpoint: `GET /api/earthquakes?mode=circle|world&lat&lon&radiusKm&period=24h|7d|30d|custom&start&end&minMag&maxMag`; contract in `packages/shared/src/search.ts`.
- Backend tests mock USGS (MSW); never let unit or API tests hit the live USGS API.
- Hand-run only, against the **live** USGS API (never in `pnpm test` or CI): `pnpm bench` (KR-2 latency p95, cached repeat, capped payload size) and `pnpm contract` (KR-1: backend ids and total vs direct USGS `/query` and `/count`). Each prints Markdown to paste into `NOTES.md` and exits non-zero on a failed request or mismatch. Sources in `apps/server/scripts/`.

## Conventions that differ from defaults

- Code, comments, commit messages and docs in English; chat with the user in Vietnamese.
- Commit messages follow Conventional Commits, enforced by the husky `commit-msg` hook (commitlint, `@commitlint/config-conventional`).

<!-- /bmad:context -->
