---
id: 1
type: story
title: "See quakes near me"
parent: epic-earthquake-dashboard
covers: [R1, R4, R5, R9, R10, R11]
after: []
refined: true
hitl: true
risk: high
---

# See quakes near me

## Description

A visitor opens the app, shares their location (or falls back to the world view), and sees the matching quakes with the default filters, a loading state and each quake's details. It also brings up the project scaffold and the backend in front of USGS (validation, parallel count and fetch, 60 s cache, slim results, per-request log line) that stories 2 and 3 build on. Story 2 makes the filters and the map click change the search; story 3 adds the cap banner, the USGS-unavailable state and the hand-run scripts. A person does one step: before review they run the app against the live USGS API in a real browser, allow and then block location, and record what they saw in `NOTES.md` (see Notes).

## Requirements

1. **Scaffold is runnable and documented** (C6, AGENTS.md)
   **Given** a fresh clone with the Node version from `package.json` `engines`
   **When** the developer runs the install, run, test, lint and typecheck commands listed in AGENTS.md
   **Then** each succeeds, the app opens in the browser with its backend, and the test suite passes with USGS mocked and no network call to `earthquake.usgs.gov`
   **And** AGENTS.md states the confirmed stack, those commands and the Node version, with the "Planned stack", "first scaffold story" and commitlint TODOs removed
   **And** a commit whose message is not Conventional Commits is rejected by the commitlint hook

2. **Location asked on open** (R1 / FR-1)
   **Given** a visitor opens the app
   **When** the page loads
   **Then** the browser location prompt appears before any search, beside the location card with `locate.title` and `locate.reason`
   **And** the map shows the world view with no markers and no circle, and the status reads `status.locating`

3. **Location allowed** (R1, R4 / FR-2, FR-8)
   **Given** the visitor allows location and a position arrives within 5 s
   **When** the search runs
   **Then** the search point sits on the position with a 100 km circle, the title reads `title.near-me`, and the filters shown are 100 km, last 7 days, M2.5–10
   **And** the loading bar and `status.loading` show from the first moment of the request
   **And** the result shows one marker per event, coloured and sized by magnitude per DESIGN.md (larger on top), with `status.result` giving the count and the USGS fetched-at time in local time

4. **Location fallback** (R1 / FR-3)
   **Given** the visitor blocks location, the browser reports it unavailable, or no position arrives within 5 s after allowing (time on the prompt does not count)
   **When** the app gives up on location
   **Then** it shows worldwide results for the last 7 days, M2.5+, with no circle, the info banner `banner.fallback`, the search point `point.world`, the title `title.world`, and the radius disabled with `radius.world-hint`
   **And** the search is sent in worldwide mode with no point or radius, and the backend accepts it
   **And** "Use my location" asks again and, on success, continues as in criterion 3

5. **Event details** (R5 / FR-9)
   **Given** a populated result
   **When** the visitor clicks a marker
   **Then** a popup shows the magnitude with one decimal, place, time in the visitor's time zone with its GMT offset (`popup.time`), depth in km, distance from the search point in km (`popup.distance`), and `popup.link` opening the USGS event page in a new tab
   **And** in the worldwide fallback the distance row is hidden
   **And** the popup closes on ×, Esc or a new search, and the marker shows the selected stroke while it is open

6. **Backend rejects bad filters without calling USGS** (R9 / FR-13; C5)
   **Given** the backend's search endpoint
   **When** it receives a radius outside 10–1,000 km, a magnitude outside −1..10 or min above max, a start not before the end, an end in the future, a missing or unknown search mode, around-a-point mode without both a point and a radius, worldwide mode with a point or a radius, or a missing or malformed time or magnitude field
   **Then** it answers with a client-error status and a message the UI can show, using the PRD Rules texts verbatim ("Start date must be before end date", "End date cannot be in the future")
   **And** the mocked USGS receives no request

7. **Count and strongest 20,000 fetched in parallel, slimmed** (R10 / FR-15, FR-16)
   **Given** valid filters and a mocked USGS
   **When** the backend handles the search
   **Then** it sends the `/count` and the `/query` (strongest first, at most 20,000) requests to USGS at the same time, not one after the other
   **And** the response carries the events, the USGS total, the fetched-at time and a capped flag that is true exactly when the total exceeds 20,000
   **And** every USGS request carries the magnitude range, so events with no magnitude never appear (C5)
   **And** each event carries only what the map and popup need (id, magnitude, time, depth, place, coordinates, USGS page URL)

8. **Short cache with original fetched-at** (R10 / FR-14; C2, C5)
   **Given** a search was answered from USGS at time T
   **When** the same filters are searched again before T + 60 s (for a relative preset, while "now" rounded to the minute stays the same)
   **Then** the answer comes from the cache with fetched-at T and no new USGS request
   **And** the same search at or after T + 60 s goes to USGS again with a new fetched-at

9. **Per-request log line** (R11)
   **Given** any request to the backend's search endpoint, including rejected and cached ones
   **When** it completes
   **Then** exactly one structured log line is written with the filters, USGS total, events returned, capped flag, cache hit, USGS latency and total latency
   **And** fields that do not apply (USGS total and USGS latency on a rejected request, USGS latency on a cache hit) are logged as null

10. **Browser only talks to our backend; map follows OSM policy** (C1, C4)
    **Given** the app running in a browser
    **When** the visitor goes through criteria 2–5
    **Then** no browser request goes to `earthquake.usgs.gov`, and none carries an API key
    **And** OpenStreetMap tiles load only for the visible map, with `attribution` visible and uncovered in every state

11. **Map tiles fail** (C5 / PRD Rules)
    **Given** OSM tiles cannot load
    **When** a result arrives
    **Then** the circle and markers still draw on a blank background and the `tiles.failed` note shows above the attribution

12. **Panel, keyboard and screen reader floor** (EXPERIENCE.md Accessibility Floor, Responsive)
    **Given** the app at 1280×720 or wider
    **When** the visitor uses Tab, Enter, Space and Esc
    **Then** every panel control, banner button and popup control is reachable in visual order with a visible focus ring, the collapse button toggles the panel, and Esc closes the popup
    **And** the status line is a polite live region and the fallback banner uses `role="status"`
    **And** below 1024 px wide the panel starts collapsed to its header

## Boundaries

- Story 2 owns: moving the point by map click (the fallback prompt is shown here but clicking does nothing yet), changing radius, time and magnitude, latest-only on rapid changes, the empty card and showing validation messages under fields.
- Story 3 owns: the cap banner and narrow action, the 10 s USGS timeout and the USGS-unavailable or offline state with retry, the benchmark and contract-check scripts.
- Must not change: map pan and zoom never start a search; only the search point starts one here.

## References

- parent — _bmad-output/epic-earthquake-dashboard/epic-earthquake-dashboard.md, sections Requirements (R1, R4, R5, R9, R10, R11), Constraints (C1, C2, C4, C5, C6), Notes
- prd — _bmad-output/epic-earthquake-dashboard/prd-epic-earthquake-dashboard/prd-epic-earthquake-dashboard.md, sections UJ-1, Alternate flows, Rules edge cases and failure modes, Instrumentation, Context (live API measurements)
- design — _bmad-output/epic-earthquake-dashboard/ux-epic-earthquake-dashboard/ux-epic-earthquake-dashboard.md, run summary and UX-OQ-1
- design — _bmad-output/epic-earthquake-dashboard/ux-epic-earthquake-dashboard/EXPERIENCE.md, sections Microcopy table, Component Patterns, State Patterns (S1 rows), Interaction Primitives, Accessibility Floor, Responsive & Platform, Key Flows (Flow 1)
- design — _bmad-output/epic-earthquake-dashboard/ux-epic-earthquake-dashboard/DESIGN.md, tokens, Components, Layout & Spacing
- design — _bmad-output/epic-earthquake-dashboard/ux-epic-earthquake-dashboard/mockups/key-map.html, states asking for location, results, details open, loading, worldwide fallback, tiles failed
- parent — AGENTS.md, sections Policy, Running and verifying, Conventions that differ from defaults
- docs — https://earthquake.usgs.gov/fdsnws/event/1/, `/query` and `/count` parameters (read live before relying on them, per AGENTS.md)
- docs — https://operations.osmfoundation.org/policies/tiles/

## Notes

- Decision: 2026-12-01 — the fallback shows the click-a-point prompt; the click itself works from story 2 (epic Notes).
- Decision: 2026-12-01 — the search request names its mode explicitly, worldwide or around a point; around a point requires both point and radius, worldwide forbids them. Chosen over "no point and no radius means worldwide" so intent is explicit and later area shapes (rectangle, polygon) can add a mode.
- Decision: 2026-12-01 — `hitl: true`: the live-API browser check below is part of this story's work, done by a person.
- Decision: 2026-12-01 — the scaffold adds the commitlint hook for Conventional Commits and closes the AGENTS.md TODOs.
- Open question: UX-OQ-1 — can map markers take keyboard focus in the chosen map library? Owner: developer, answered during this story; if not, record it in `NOTES.md` and a keyboard-reachable quake list goes to a later epic. Non-blocking.
- High-risk check beyond the criteria: before review, run the app once against the live USGS API, open it with location allowed and blocked, and append "checked X, saw Y" to `NOTES.md` with the count, the fetched-at time and the browser network panel showing no `earthquake.usgs.gov` request.
