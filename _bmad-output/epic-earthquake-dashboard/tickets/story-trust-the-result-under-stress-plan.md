---
title: 'Trust the result under stress — cap banner, USGS outage, benchmark and contract check'
type: feature
ticket: '3'
created: '2026-12-01'
status: built
baseline_revision: '1846e3dcfe8fe4cee7725e14c1aeb71f04513d9f'
route: full
route_source: auto
risk: medium
review: quick
review_source: pinned
lenses_ran: [quick]
review_loop_iteration: 0
context:
  - '{project-root}/_bmad-output/epic-earthquake-dashboard/ux-epic-earthquake-dashboard/EXPERIENCE.md'
  - '{project-root}/_bmad-output/epic-earthquake-dashboard/ux-epic-earthquake-dashboard/DESIGN.md'
  - '{project-root}/_bmad-output/epic-earthquake-dashboard/ux-epic-earthquake-dashboard/mockups/key-map.html'
  - '{project-root}/_bmad-output/epic-earthquake-dashboard/prd-epic-earthquake-dashboard/prd-epic-earthquake-dashboard.md'
  - '{project-root}/AGENTS.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** A query over 20,000 matches shows the strongest 20,000 with no explanation, and a USGS error or hang shows only a status word with no way to retry. KR-1 to KR-3 have no evidence yet.

**Approach:** Backend adds a 10 s USGS timeout and a `completeFromMag` for capped results; the web shows `status.capped`, the cap banner with a one-click narrow, and the error banner with Try again that clears markers. Two hand-run scripts (benchmark, contract check) measure KR-1 to KR-3 against the live API; a person runs them and records results in `NOTES.md`. Ticket verify line is the acceptance bar.

## Boundaries & Constraints

**Always:** Nothing older than the 60 s TTL is ever shown; an error removes all markers (C2). Whenever capped, the status and banner show both exact numbers with separators (C3). Unit/API tests mock USGS (MSW); only the two scripts call the live API and they are never part of `pnpm test` (C6). Microcopy keys verbatim from EXPERIENCE.md. Browser still calls only `/api/*`.

**Never:** README, new filters or area shapes, alerts, export. Running the scripts inside CI or the test suite. Serving cached data on USGS failure.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Capped | USGS count 142,264, 20,000 events, weakest M3.1 | `capped: true`, `completeFromMag: 3.2`; status "20,000 of 142,264 earthquakes · data as of …"; warning banner "Showing the 20,000 strongest of 142,264 — complete from M3.2 up." | — |
| Narrow | Click "Show only M3.2+ (complete)" | Min set to 3.2 (Max unchanged), immediate search; banner gone when no longer capped | — |
| Not capped | total ≤ 20,000 | `completeFromMag: null`, no cap banner | — |
| USGS slow | No USGS answer within 10 s | Backend aborts both requests, answers 504 `{error}`, logs one line, caches nothing | — |
| USGS error / offline | USGS 5xx, network failure, or browser offline | Web: all markers removed, circle stays, `status.error`, error banner (`role="alert"`) with Try again | Try again repeats the same search |
| Benchmark | `pnpm bench` by hand | p95 over 10 uncached runs for the resident query and 30 days worldwide M2.5+, cached-repeat time, capped payload bytes, printed as Markdown | Exits non-zero on any failed request |
| Contract check | `pnpm contract` by hand | For a fixed query set, backend event-id set equals direct USGS `/query` id set and backend total equals `/count`; prints pass/fail per query as Markdown | Exits non-zero on any mismatch |

</frozen-after-approval>

## Code Map

- `packages/shared/src/search.ts` -- `SearchResult`: add `completeFromMag: number | null`; `MAX_EVENTS` is the cap.
- `apps/server/src/usgs.ts` -- `getJson` uses `fetch`; add a 10 s abort (`AbortSignal.timeout`) per request, mapped to a `UsgsError` flagged as timeout. `query()` already returns events strongest first.
- `apps/server/src/search-route.ts` -- `Promise.all([count, query])`, `capped = total > MAX_EVENTS`, catch maps `UsgsError` → 502. Add 504 for timeout; compute `completeFromMag` from the last (weakest) event when capped; nothing cached on failure (already).
- `apps/server/src/index.ts` -- reads `PORT`/`HOST`; the scripts build their own app via `buildApp({ cacheTtlMs })` instead.
- `apps/web/src/App.tsx` -- `FetchState` has `error`; status renders `status.error`; markers already empty on error. Add capped status, cap banner and error banner in the `.overlays` area; Try again reruns the last request (keep it in a ref). `changeFilters({ minMag })` is the narrow action.
- `apps/web/src/components/Banner.tsx` -- tones `info|warn|error` with roles already; add an optional action button.
- `apps/web/src/copy.ts` -- add `status.capped`, `banner.cap`, `banner.cap.action`, `banner.error`, `banner.error.action`.
- `apps/server/package.json`, root `package.json` -- `tsx` is already a server devDependency; add `bench` and `contract` scripts.

## Tasks & Acceptance

**Execution:**
- [x] `packages/shared/src/search.ts` -- add `completeFromMag` to `SearchResult`
- [x] `apps/server/src/usgs.ts`, `src/search-route.ts`, `src/app.ts` -- 10 s timeout (injectable for tests), 504 on timeout, `completeFromMag` per Design Notes
- [x] `apps/server/test/search-route.test.ts` -- capped with `completeFromMag`, boundary 20,000/20,001, timeout → 504 with one log line and no cache entry (fake or short timeout), 5xx → 502
- [x] `apps/web/src/App.tsx`, `src/components/Banner.tsx`, `src/copy.ts`, `src/styles.css` -- capped status, cap banner + narrow, error banner + Try again; banners stay clear of the panel and the attribution
- [x] `apps/web/src/App.test.tsx` -- capped status and banner text with separators, narrow sets Min and searches, banner disappears when uncapped, error clears markers and shows the banner, Try again repeats the identical request, offline (fetch rejects) behaves the same
- [x] `apps/server/scripts/benchmark.ts`, `apps/server/scripts/contract-check.ts`, `apps/server/scripts/lib.ts`, `apps/server/test/scripts-lib.test.ts` -- in-process `buildApp` on a random port (benchmark with `cacheTtlMs: 0` for uncached runs plus one cached repeat); pure helpers (p95, id-set diff, Markdown table) unit-tested without network
- [x] `apps/server/package.json`, `package.json` -- `bench` and `contract` scripts (`tsx`); excluded from `pnpm test`
- [x] `AGENTS.md` -- add the two commands under "Running and verifying", marked hand-run, live API
- [x] `NOTES.md` -- leave a "Pending (person)" line: run `pnpm bench` and `pnpm contract`, paste results; plus OQ-1 payload size from the benchmark

**Acceptance Criteria:**
- Given USGS mocked, when a search is capped, times out or errors, then the matrix rows hold in tests.
- Given `pnpm test && pnpm lint && pnpm typecheck && pnpm build`, then all pass and no test calls `earthquake.usgs.gov`.
- Given a person runs `pnpm bench` and `pnpm contract` against the live API, then each prints a Markdown result to paste into `NOTES.md` (KR-1 to KR-3, OQ-1).

## Implementation Notes

- Timeout: `getJson` combines `AbortSignal.timeout(timeoutMs)` with a per-search signal; the route aborts that signal when either request fails, so a failed or timed-out search never leaves the sibling USGS request running. `UsgsError.timeout` → 504 `{ error: 'Live data from USGS did not answer in time' }`; other `UsgsError` → 502 as before. The timeout is injectable via `buildApp({ usgsTimeoutMs })` (tests use 200 ms). A non-2xx body is cancelled without awaiting (awaiting `body.cancel()` hung under MSW).
- `completeFromMag` (exported from `search-route.ts`) uses the minimum magnitude over the returned events rather than trusting the last one's position, clamped to `MAG_MAX`; null when not capped or no events.
- Status and banner show `events.length` as the shown count (20,000 for a real capped result), so the numbers stay truthful even if USGS ever returned fewer; the cap banner's action is hidden when `completeFromMag` > the searched Max (Min above Max is never a valid search). Banner copy lives in `copy.ts` as bold/plain segments.
- Narrow uses `changeFilters({ minMag })` (immediate, Max unchanged). `MagnitudeField` now cancels a pending typed value whenever Min/Max change from outside, so a typed Max still in its 450 ms debounce cannot overwrite the narrow search.
- Try again keeps the last sent `{ req, view, filters }` in a ref (`send()` split out of `runSearch`) and resends `req` unchanged. Two story 2 tests that asserted "no `role=alert`" after a 502 now assert the only alert is the error banner.
- Scripts: `apps/server/scripts/{lib,benchmark,contract-check}.ts` start the real app in-process on a random port (`logger: false`). The contract check freezes the backend clock and builds the direct USGS params with the same `buildUsgsParams`, so both sides send identical time bounds; a capped result counts as a failure (id sets not comparable). `scripts` added to the server `tsconfig` include; no `*.test.ts` name, so Vitest never runs them.

## Plan Change Log

## Review Triage Log

Pass 1 (lens: quick) — high 0, medium 4, low 1, false 1, maybe-false 0.

| # | Finding | Verdict | Route | Evidence / action |
|---|---|---|---|---|
| 1 | `FilterPanel.tsx` MagnitudeField: narrow during a pending typed Max leaves Max showing an unsearched value | medium | patch | Confirmed: effect cancels the typed call, Max `useLocal` never resyncs because `props.maxMag` did not change; reset local inputs on cancel |
| 2 | `benchmark.ts` capped row not checked to be capped | medium | patch | Confirmed: prints `capped ? yes : no`, no exit code; OQ-1 evidence could be wrong |
| 3 | `benchmark.ts` cached repeat can straddle a minute and miss, exit 0 | medium | patch | Confirmed: default clock, key rounded to the minute, `sameFetch` only printed |
| 4 | `benchmark.ts` buffers all output, loses KR-2 tables on a later failure | medium | patch | Confirmed: `lines` written only at the end; capped query is the likeliest 504 |
| 5 | Cap status/banner use `events.length` instead of literal "20,000"; extra variant when `completeFromMag` is null | false | rejected | When capped, the magnitude-filtered `/query` with `limit=20000` returns exactly 20,000, so the text is identical to EXPERIENCE.md in every reachable state; the null variant needs a capped result with no events, which cannot happen |
| 6 | Try again after switching to an incomplete Custom range brings back a result for filters the panel no longer shows | low | rejected | Real but needs error state + Custom without dates + Try again; fixing it means new state rules for the no-request path |

## Design Notes

- `completeFromMag`: USGS returns the strongest 20,000 by magnitude, so every event stronger than the weakest returned one (`m_last`) is present, but events tied at `m_last` may be cut. Use the next 0.1 step above it: `floor(m_last × 10 + 1e-9) / 10 + 0.1`, rounded to one decimal (M3.1 → 3.2, M3.14 → 3.2). This guarantees the narrowed search has ≤ 20,000 matches, so the banner goes away (EXPERIENCE.md Flow 3), at the cost of differing from the PRD's illustrative "M3.1".
- Benchmark queries: resident = 100 km around Tokyo (35.68, 139.69), last 7 days, M2.5–10; worldwide = 30 days, M2.5–10; capped payload = worldwide, last 365 days via custom range, M−1–10. Contract set: the resident query, Los Angeles 100 km 30 days M2.5+, worldwide 24 h M4.5+, and a 180° meridian query (−18, 179.9) 500 km 30 days M2.5+ — all expected under the cap, compared with `orderby=time` direct USGS calls.
- Try again stores the last sent `SearchRequest`, not the filters, so it repeats exactly what failed.

## Verification

**Commands:**
- `pnpm test` -- expected: all pass, no unhandled request
- `pnpm lint && pnpm typecheck && pnpm build` -- expected: no errors

**Manual checks:**
- Person runs `pnpm bench` and `pnpm contract` (live API) and records the printed tables in `NOTES.md`.
