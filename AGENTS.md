<!-- bmad:context -->
<!-- Verified 2026-11-30 against 6851ca0f72fe877cb225595fc3b7048054e3fd33. Managed by bmad-project-context; edits inside this block are replaced on refresh. Keep anything you want preserved outside the markers. -->

## USGS Earthquake Dashboard (Vigil take-home)

Web map dashboard of USGS earthquakes with area, time and magnitude filters; the browser talks only to our own backend, which calls USGS. Planned stack (TODO: confirm in PRD/decision record): TypeScript monorepo, Fastify + Zod backend, React + Vite + Leaflet frontend, Vitest + MSW tests. Planning lives in `_bmad-output/`. The assessors grade the AI session logs and git history, not the app.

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

- TODO (first scaffold story): run, test, lint and typecheck commands; required Node version from `package.json` `engines`.
- Backend tests mock USGS (MSW); never let unit or API tests hit the live USGS API.

## Conventions that differ from defaults

- Code, comments, commit messages and docs in English; chat with the user in Vietnamese.
- Commit messages follow Conventional Commits (TODO: enforced by commitlint hook once scaffolded).

<!-- /bmad:context -->
