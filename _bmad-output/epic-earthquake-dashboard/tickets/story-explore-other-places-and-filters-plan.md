---
title: 'Explore other places and filters — editable point, radius, time and magnitude'
type: feature
ticket: '2'
created: '2026-12-01'
status: built
baseline_revision: '633895af868420069b562152fee5ecb97752838e'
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
  - '{project-root}/AGENTS.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Story 1's panel shows the filters read-only and a map click does nothing, so the take-home threshold ("working filters for area, time and magnitude") is not met yet.

**Approach:** Turn the panel into live controls per EXPERIENCE.md: map click moves the search point, radius slider, time segmented control with custom dates, magnitude min/max with quick picks. Every valid change searches by itself, only the latest response is shown, backend validation messages appear under their field, and an empty result shows the empty card with one-click widenings. Ticket verify line is the acceptance bar.

## Boundaries & Constraints

**Always:** Browser calls only `/api/*` (C1). Backend messages shown verbatim; the frontend does not invent validation texts. Debounce: slider 300 ms, typed inputs 450 ms, presets and buttons immediate. Custom dates are local days, sent as 00:00 and 23:59:59 local converted to ISO; an end date of today is clamped to now (story 1 note). Pan and zoom never search. Microcopy keys from EXPERIENCE.md verbatim.

**Never:** Cap banner and narrow action, 10 s USGS timeout, USGS-unavailable banner and retry, benchmark and contract scripts (story 3). Drag-to-move the point, right-click, drawing areas, place search. Backend contract changes unless a test proves one is needed.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|---|---|---|---|
| Map click | Result shown, no popup | Point moves, title `title.point`, circle refits, new search, distances from new point | — |
| Click with popup open | Popup open | Popup closes; point does not move | — |
| Click in fallback | World view | Circle mode at the click with the current radius; radius enabled; fallback banner gone | — |
| Rapid changes | Second change while first in flight | Only the latest response is applied; earlier ones aborted or dropped; previous markers dimmed meanwhile | — |
| Custom range | From and To valid | Search 450 ms later with local-day bounds; To = today → end = now | — |
| Invalid filter | From after To, To in the future, Min > Max, Min −2 | 400 from backend → field gets `input-invalid` with the message under it, last valid result stays, status gets `status.not-applied` | Cleared on the next valid search |
| Empty | 0 events | `empty.title`, `empty.body` naming filters (e.g. "M2.5+ within 100 km in the last 7 days"), `empty.widen-radius` to next of 100/300/1,000 (hidden at 1,000 or worldwide), `empty.widen-time` (hidden at 30 days or Custom) | — |
| Quick pick | All / Felt / Strong | Min −1 / 2.5 / 4.5, Max reset to 10, immediate search | — |

</frozen-after-approval>

## Code Map

- `apps/web/src/App.tsx` -- owns view (`locating|circle|world`), fetch state, `requestId` latest-only guard (reuse; add `AbortController` passed to `fetchEarthquakes(req, signal)`), `DEFAULT_FILTERS`, `requestPosition`/`useMyLocation`. Filters become state here.
- `apps/web/src/api.ts` -- `fetchEarthquakes` already takes `signal`; `ApiError.body.field` carries the backend field (`radiusKm`, `start`, `end`, `minMag`, `maxMag`).
- `apps/web/src/components/FilterPanel.tsx` -- read-only values today; becomes the controls. Keep header, status live region, loading bar, collapse.
- `apps/web/src/components/MapView.tsx` -- add map click handler (`useMapEvents`); `FitToArea` already refits on point/radius key; popup `remove` handler clears selection.
- `apps/web/src/copy.ts` -- add `title.point`-driven title use, `status.not-applied`, `empty.*` keys.
- `apps/web/src/App.test.tsx` -- `MapView` is replaced by a stand-in; extend the stand-in to expose an `onMapClick` trigger.
- `packages/shared/src/search.ts` -- contract and messages; read only. Custom `start`/`end` need an ISO date-time with offset (`toISOString()` works).
- Do not touch `apps/server/**` unless a failing test shows the contract cannot serve a case.

## Tasks & Acceptance

**Execution:**
- [x] `apps/web/src/filters.ts` -- pure helpers: `Filters` type and defaults, `toSearchRequest(view, filters, now)` (custom local-day bounds, today-clamp), `describeFilters` for `empty.body`, `nextRadius` (100 → 300 → 1,000) -- testable without React
- [x] `apps/web/src/App.tsx` -- filters state; search on change with debounce per control; abort previous fetch; map click handling (popup-open rule, fallback → circle); invalid state keeps last result and records `{field, message}`; clear on next valid search
- [x] `apps/web/src/components/FilterPanel.tsx`, `src/components/EmptyCard.tsx`, `src/styles.css` -- radius slider (10–1,000, step 10, live label, disabled in world), time segmented control + From/To date inputs, magnitude min/max inputs (−1..10, step 0.1) + quick-pick chips, `point.hint`, field error styling `input-invalid` with message under the field, empty card -- per DESIGN.md and the mockup
- [x] `apps/web/src/components/MapView.tsx` -- `onMapClick(lat, lon)` prop via `useMapEvents`; not fired while a popup is open (close only)
- [x] `apps/web/src/copy.ts` -- `status.not-applied`, `empty.title`, `empty.body`, `empty.widen-radius`, `empty.widen-time`
- [x] `apps/web/src/filters.test.ts`, `apps/web/src/App.test.tsx` -- matrix rows, debounce timings (fake timers), latest-only with a slow first response, dimming with previous markers present (story 1 note), backend 400 shown under the right field, empty card buttons
- [x] `NOTES.md` -- not needed unless a manual check is done (browser check recorded 2026-12-01)

**Acceptance Criteria:**
- Given USGS mocked, when the visitor clicks a new point, moves the radius, picks a preset, enters a custom range and changes the magnitude range, then each refreshes markers, count and distances (ticket verify).
- Given `pnpm test && pnpm lint && pnpm typecheck && pnpm build`, then all pass.

## Implementation Notes

- `api.ts`: `SearchRequest` gained optional `start`/`end`; `searchUrl` skips undefined values. No server or shared change was needed.
- Control ranges (10–1,000 km, −1..10) are local constants in `filters.ts`, asserted equal to the shared contract in `filters.test.ts`. Importing them from `@quake/shared` at runtime pulled zod into the browser bundle (+81 kB raw, +24 kB gzip), so the web app keeps importing types only.
- Popup-open rule: `MapClicks` (exported from `MapView.tsx`) records on Leaflet's `preclick` whether a popup was open and skips that `click`; clicks are wrapped to −180..180 (`worldCopyJump`). Tested in jsdom with a real Leaflet map (`MapView.test.tsx`).
- The radius value label is a `<span>`, not `<output>`: `<output>` is an implicit live region and would also break the "only one status region" checks.
- A 400 keeps the last valid result (`Shown` carries the result with the view and filters it was searched with, so the empty card describes what was actually searched); any other failure clears the field error and shows the story 1 error status.
- App tests use a backend stand-in that validates with the shared `parseSearchQuery`, so 400 messages and fields in the tests are the contract's own.
- Live smoke (2026-12-01, against the already-running local backend): UI-built requests for a custom range ending today (200), From after To (400 `start`), Min > Max (400 `minMag`), Min −2 (400 `minMag`), 300 km / 30 days / M3.5+ (200). Browser manual checks are still for the human.

## Plan Change Log

## Review Triage Log

Pass 1 (lens: quick) — high 0, medium 2, low 3, false 0, maybe-false 0.

| # | Finding | Verdict | Route | Evidence / action |
|---|---|---|---|---|
| 1 | `App.tsx` `runSearch` returns before `cancelInFlight()` when Custom has no dates; old-preset response still applied | medium | patch | Confirmed: early return precedes cancel; cancel and resolve loading when nothing is sent |
| 2 | `FilterPanel.tsx` `TimeField` never pushes partial dates; later changes search an old pair the inputs no longer show | medium | patch | Confirmed: `setDate` cancels instead of propagating; always propagate, `toSearchRequest` already returns null for incomplete days |
| 3 | 400 with no previous result leaves status " · filters not applied" alone | low | patch | Confirmed: `idle` + `invalid` renders only the suffix; drop the leading separator when no result |
| 4 | Only one date input turns red for a date error; EXPERIENCE.md Flow 2 says the date fields | low | patch | Confirmed against `input-invalid` keyed to `field`; mark both dates |
| 5 | Empty card stays after a 400 and its widen buttons resend the invalid filter | low | patch | Confirmed: state restored to `done` with empty result; hide card while `invalid` |

## Design Notes

- Single source of filter truth in `App`; the panel is controlled. Debounce lives in the panel controls (local input state), which call `onChange` with the settled value, so `App` searches once per settled change.
- Invalid magnitude typing (empty or non-number) is not sent; the field just waits. Only well-formed values reach the backend, whose message decides validity.
- Title: `title.near-me` while the point is the visitor's position, `title.point` after a map click, `title.world` in fallback. Popup distance text follows the same rule.

## Verification

**Commands:**
- `pnpm test` -- expected: all pass, no unhandled request
- `pnpm lint && pnpm typecheck && pnpm build` -- expected: no errors

**Manual checks:**
- `pnpm dev`: click another town, drag radius to 300 km, pick 30 days, type Min 3.5, set From after To, find an empty area — each behaves per the matrix.

## Code Review

### 2026-12-01

**Code review complete.** 1 `decision-needed` (resolved → patch), 10 `patch`, 0 `defer`, 10 rejected. Lenses: blind-hunter, edge-case-hunter, verification-gap, intent-alignment.

- [x] [Review][Patch] Double-click zoom moves the search point and searches — decided 2026-12-01: option (b), delay a single click ~250 ms and cancel it on dblclick [apps/web/src/components/MapView.tsx:MapClicks]
- [x] [Review][Patch] Empty card mixes searched and live filters; widen does nothing while a custom range is incomplete [apps/web/src/App.tsx:EmptyCard]
- [x] [Review][Patch] Preset click drops a pending date edit, so re-picking Custom searches dates the inputs don't show [apps/web/src/components/FilterPanel.tsx:266]
- [x] [Review][Patch] Stale field error survives "Use my location" and the no-request path [apps/web/src/App.tsx:useMyLocation]
- [x] [Review][Patch] A half-typed year (e.g. 0202) is sent as a centuries-long range [apps/web/src/filters.ts:parseDay]
- [x] [Review][Patch] Test: "Use my location" keeps current filters and restores the near-you title after a map click [apps/web/src/App.test.tsx]
- [x] [Review][Patch] Test: non-400 failure shows status.error and clears a field error [apps/web/src/App.test.tsx]
- [x] [Review][Patch] Test: MapView wires popupOpen so a popup-closing click does not move the point [apps/web/src/components/MapView.test.tsx]
- [x] [Review][Patch] Test: quick pick cancels a pending typed magnitude [apps/web/src/App.test.tsx]
- [x] [Review][Patch] Field messages are not announced to screen readers (add role="alert") [apps/web/src/components/FilterPanel.tsx:FieldMessage]
- [x] [Review][Patch] Today-clamped custom end sent to the millisecond defeats the 60 s cache (floor to the minute) [apps/web/src/filters.ts:customBounds]

**Rejected**
- Focus lost when the empty card remounts after a widen click — low: keyboard-only and transient; fix changes when the card shows during loading.
- Pending slider/typing debounce overriding a newer immediate change (two findings) — low: needs sub-second sequences; fix needs cross-control cancellation.
- Min > Max marks only Min — low: cosmetic; both magnitude errors share field `minMag`.
- Other untested paths (Max rejected, slider disabled in world, debounce race) — low: test-only gaps outside the matrix.
- Quick-pick active state, CSS redundancy, copy separator regex — low: cosmetic/dev-only.
- Plan vs NOTES wording on who ran the browser check; skipped manual checks — low: docs only; NOTES states who ran it; skipped paths are covered by automated tests.
- Plan "built" without recorded results / loop counter / empty Change Log — false: counter and Change Log only change on loopbacks; results are in the session log.
- 400 JSON body without `error` — false: non-JSON bodies parse to null and take the error branch; our 400s always carry `error`.
- Validation tested against a fake backend, distances/visuals not asserted in App tests — low: server tests cover the real route with USGS mocked; EventPopup tests assert distance text.
