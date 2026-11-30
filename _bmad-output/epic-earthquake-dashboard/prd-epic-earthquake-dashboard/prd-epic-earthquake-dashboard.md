---
title: "USGS Earthquake Map Dashboard — Epic PRD"
template: prd-epic
label: "Epic PRD"
version: 1.1.0
status: final
created: "2026-11-30"
updated: "2026-11-30"
sources:
  - /home/kiddihub/Downloads/Vigil_fullstack_take_home_assignment_v1.md
  - AGENTS.md
---

# USGS Earthquake Map Dashboard — Epic PRD

## Table of Contents

- [Context](#context)
- [Journeys and flows](#journeys-and-flows)
- [Requirements](#requirements)
- [Rules, edge cases and failure modes](#rules-edge-cases-and-failure-modes)
- [Instrumentation](#instrumentation)
- [Seams](#seams)
- [Chunky story slice map](#chunky-story-slice-map)
- [Open questions](#open-questions)

## Context

**Primary user (decided):** a resident checking for earthquakes around where they live — a radius around a point, recent days, quakes people can feel (M2.5+). **Later users (design must not block them):** journalists looking up a recent quake (last 24h–7d, M4.5+) and researchers exploring large areas over multi-year windows at all magnitudes, who regularly hit the USGS 20,000-event cap.

**Problem:** people who live in earthquake-prone areas want to know, quickly and from a trustworthy source, whether there have been quakes near them and how strong they were. USGS has the data, but its own tools are built for specialists. This dashboard puts USGS data behind our own backend and gives a resident a map of the quakes around a point they choose.

**Out of scope, possible later extensions:** drawing a rectangle as the area (researchers); drawing a polygon (researchers; USGS has no polygon filter, so the backend would fetch a bounding box and filter); typing a place name (residents; needs an outside geocoding service such as Nominatim). Also out: accounts, saved searches, alerts or notifications, data export, depth filter, mobile app.

**Key results** (bands proposed by John; the user kept them unchanged):

| KR | What is proven | Passable | Good | Excellent | How it is measured |
|---|---|---|---|---|---|
| **KR-1 — Matches USGS** | For the same filters, the app shows the same events as USGS | 3 hand-picked queries give identical event-id sets | Automated check over a fixed set of queries passes | Good, plus every result shows the USGS total from `/count` and it matches what is shown (or the cap banner explains the gap) | Contract-check script against the live API, run by hand (never in the unit suite) |
| **KR-2 — Fast** | First, uncached responses arrive quickly enough for the primary user and acceptably for large queries | Default resident query: p95 < 3 s | Resident query p95 < 2 s, and 30 days worldwide M2.5+ p95 < 4 s | Good, plus a repeated query served from cache in < 300 ms | Benchmark script, 10 runs per query, timed at the browser-facing endpoint |
| **KR-3 — Handles the 20,000 cap** | A query matching more than 20,000 events never errors | Cap banner with shown/total counts | Count and strongest-20,000 fetched in parallel, so an over-cap query never waits for a USGS rejection and then a retry; banner names the magnitude above which the result is complete | Good, plus the 20,000-event payload is slimmed to ≤ 3 MB (target to confirm by measurement, OQ-1) | Automated tests with mocked USGS; one manual run against the live API |

**Invariants** (pass or fail):

- **INV-1 — Backend only:** the browser never calls USGS directly; all USGS traffic goes through our backend.
- **INV-2 — Bounded staleness:** no result older than the cache TTL is ever served, and every result shows when it was fetched from USGS.
- **INV-3 — No silent truncation:** whenever fewer events are shown than match, the screen says so with both numbers.
- **INV-4 — No secrets:** no API keys anywhere; the map uses no-key OpenStreetMap tiles with visible attribution.

**Nouns and systems:** search point, radius, time range, magnitude range, earthquake event, result (events + total + fetched-at + capped flag); USGS FDSN Event API, OpenStreetMap tiles, browser Geolocation.

**Consistency stance (decided):** bounded staleness. The backend may serve a cached USGS result no older than a 60 s TTL — matching the once-a-minute USGS feed update — and every result shows the time it was fetched from USGS. When USGS is unreachable, the product returns a clear error rather than data older than the TTL (consistency over availability under partition).

**Measured on the live API (2026-11-30):**

| Query | Result |
|---|---|
| `/count`, 30 days, all magnitudes | 9,489 events, `maxAllowed` 20,000 |
| `/query`, 1 year, all magnitudes | HTTP 400 after 5.0 s: "142264 matching events exceeds search limit of 20000" |
| `/query`, 30 days, M≥2.5 | HTTP 200, 1.2 MB, 2.4 s |
| `/query`, 1 year, `orderby=magnitude&limit=20000` | HTTP 200, 20,000 events (M3.1–7.8), 14.2 MB, 7.0 s |
| `/count`, 1 year, all magnitudes | 4.9 s — counting a huge range costs about as much as the rejection |
| `/count`, 30 days, 100 km around Tokyo, M2.5+ | 0.85 s |
| `/query`, 7 days, 100 km around Tokyo, M2.5+ | 1.3 s |
| Latency, 5 runs each, uncached: 100 km around Tokyo, 7 days, M2.5+ | 0.81–1.25 s, 310 B |
| Latency, 5 runs each, uncached: 100 km around Los Angeles, 30 days, M2.5+ | 0.87–1.33 s, 23 KB |
| Latency, 5 runs each, uncached: worldwide, 30 days, M2.5+ | 2.32–2.89 s, 1.26 MB — why the worldwide target is 4 s, not 3 s |
| Newest event in the feed | 30 min old, status `automatic` (revised later); USGS feeds update every minute |
| `/query`, 1 year, 500 km around (−18, 179.9) — across the 180° meridian | 607 events: 22 east of 180°, 585 west — USGS handles the wrap |
| `/count`, 30 days, no magnitude filter vs `minmagnitude=-10` | 9,497 vs 9,496 — events with no magnitude drop out of any magnitude filter |

## Journeys and flows

### UJ-1 — "Were there earthquakes near my home recently?"

Linh lives in a quake-prone area and felt a light shake last night. She opens the dashboard on her laptop.

1. The app asks for her location straight away (browser permission prompt), explaining why in one line. (FR-1)
2. She allows it. The map centres on her position with a circle of 100 km radius (adjustable 10–1,000 km); time defaults to the last 7 days (presets 24 h / 7 days / 30 days, or a custom from–to date range) and magnitude to M2.5 and up (a min–max range she can set). (FR-2, FR-5, FR-6, FR-7)
3. Within 2 seconds the map shows the matching quakes as markers sized and coloured by magnitude, with a count ("12 earthquakes") and "data as of 21:04:10". (FR-8, FR-13–FR-16)
4. She clicks the largest marker and sees: M4.1, 29 Nov 23:12 (her local time), depth 10 km, "15 km SW of …", 38 km from her point, and a link to the USGS event page. (FR-9)
5. **Value lands:** she confirms last night's shake was a real M4.1 quake 38 km away.

### UJ-2 — "What about around my parents' town?"

From UJ-1, Linh clicks another spot on the map. The circle moves there, the results refresh with distances measured from the new point. She changes the radius, the time range (preset or custom dates) and the magnitude range; each change refreshes the map and the count. (FR-4–FR-8)

### Alternate flows

- **Location denied or unavailable:** the app explains it could not get her position and asks her to click a point on the map; until then it shows the whole world, last 7 days, M2.5+ so the screen is never empty. (FR-3)
- **No quakes match:** the map stays on her area and says "No earthquakes M2.5+ within 100 km in the last 7 days", suggesting a wider radius or longer period. (FR-10)
- **More than 20,000 match** (filters widened a lot): she sees the 20,000 strongest with a banner "Showing the 20,000 strongest of 142,264 — complete from M3.1 up" and a one-click "Show only M3.1+ (complete)". (FR-11)
- **USGS unreachable:** a clear message that live data is unavailable right now, with a retry; no stale results older than the cache TTL. (FR-12)

```mermaid
flowchart TD
  A[Open app] --> B{Allow location?}
  B -- yes --> C[Centre on position, default filters]
  B -- no / error --> D[World view + prompt: click a point]
  D --> E[User clicks point]
  C --> F[Fetch via backend]
  E --> F
  F --> G{Result}
  G -- 0 events --> H[Empty state + widen suggestion]
  G -- 1..20,000 --> I[Markers + count + data-as-of]
  G -- >20,000 --> J[20,000 strongest + cap banner + narrow button]
  G -- USGS down --> K[Error + retry]
  I --> L[Click marker -> details + USGS link]
  J --> L
```

## Requirements

### Area

- **FR-1 — Ask for location on open:** a visitor is asked for their location as soon as the app opens, with a one-line reason. Result: the browser permission prompt appears before any search.
- **FR-2 — Centre on my location:** when location is allowed, the search point is set to it and a 100 km circle is drawn. Result: circle centred within the accuracy the browser reports. (UJ-1 step 2)
- **FR-3 — Fallback when location fails:** when location is denied, unavailable or times out, the visitor sees worldwide results for the last 7 days, M2.5+, and a prompt to click a point. (Alternate flow)
- **FR-4 — Pick a point on the map:** a visitor can click anywhere on the map to move the search point there; distances and results refresh. (UJ-2)
- **FR-5 — Set the radius:** a visitor can set the radius from 10 to 1,000 km, default 100 km. (UJ-1 step 2, UJ-2)

### Time and magnitude

- **FR-6 — Time presets and custom range:** a visitor can choose last 24 hours, 7 days (default) or 30 days, or enter a custom from–to date range. (UJ-1 step 2, UJ-2)
- **FR-7 — Magnitude range:** a visitor can set a minimum and maximum magnitude between −1 and 10 in steps of 0.1, default 2.5 to 10. (UJ-1 step 2, UJ-2)

### Results

- **FR-8 — Show matching quakes:** after any change to point, radius, time or magnitude, the map shows every matching event as a marker sized and coloured by magnitude, with the event count and the time the data was fetched from USGS. Only the result of the latest change is shown. (UJ-1 step 3, UJ-2)
- **FR-9 — Event details:** a visitor can click a marker to see magnitude, time in their local time zone, depth, place name, distance from the search point, and a link to the event's USGS page. (UJ-1 step 4)
- **FR-10 — Empty result:** when nothing matches, the visitor sees a message naming the filters and suggesting a wider radius or longer period. (Alternate flow)
- **FR-11 — Over 20,000 matches:** when more than 20,000 events match, the visitor sees the 20,000 strongest, a banner with shown and total counts and the magnitude above which the result is complete, and a one-click action to narrow to that magnitude. (Alternate flow; KR-3, INV-3)
- **FR-12 — USGS unavailable:** when USGS errors or times out, the visitor sees that live data is unavailable and can retry; no result older than the cache TTL is shown. (Alternate flow; INV-2)

### Backend

- **FR-13 — Validate filters:** the backend rejects out-of-range or inconsistent filters with a message the UI can show, without calling USGS. (Rules table)
- **FR-14 — Short cache:** the backend may answer an identical query from a cache no older than the TTL; the fetched-at time is that of the original USGS call. (INV-2, KR-2)
- **FR-15 — Count alongside fetch:** the backend asks USGS for the total match count and for the strongest 20,000 matching events at the same time, so it always knows the total and an over-cap query costs one round trip, not a rejection plus a retry. (KR-3)
- **FR-16 — Slim results:** the backend sends the browser only the fields the map and details need. (KR-2, KR-3)

## Rules, edge cases and failure modes

| Case | What the product does |
|---|---|
| Radius outside 10–1,000 km | Rejected with a message; UI control cannot go outside the range |
| Custom range: start not before end | Rejected: "Start date must be before end date" |
| Custom range: end in the future | Rejected: "End date cannot be in the future" |
| Custom dates entered as days | Interpreted in the visitor's local time zone, start at 00:00, end at 23:59:59, converted to UTC for USGS |
| Very long custom range | Allowed; the 20,000 rule handles volume (FR-11) |
| Magnitude min > max, or outside −1..10 | Rejected with a message. Note: USGS records quakes below −1 (398 in the last year); these are deliberately excluded |
| Search point near the 180° meridian or a pole | Circle query is sent as point + radius; USGS handles the wrap (verified live, see Context) |
| Location denied, unavailable, or no position within 5 s after the visitor allows it (time spent reading the prompt does not count) | Fallback view (FR-3) |
| Visitor changes filters quickly | Only the latest request's result is shown; earlier responses are discarded |
| 0 matches | Empty state (FR-10) |
| More than 20,000 matches | 20,000 strongest + banner + narrow action (FR-11) |
| USGS returns an error, or no answer within 10 s (an over-cap fetch was measured at 7 s) | Error with retry (FR-12); nothing older than TTL shown; a loading state shows from the first moment of every fetch |
| Relative presets ("last 24 hours") and caching | "Now" is rounded to the minute before building the query, so identical searches within the TTL hit the cache |
| Map tiles fail to load | Markers and results still show; the map background is blank |
| Event with no magnitude in USGS data | Never shown, because a magnitude range is always applied; USGS drops these from any magnitude filter (verified live, see Context) |

## Instrumentation

| Measure | For | Recorded by | Read by |
|---|---|---|---|
| Per-request log line: filters, USGS total, events returned, capped flag, cache hit, USGS latency, total latency | KR-2, KR-3 | Backend structured log | Developer, during checks |
| Benchmark script: p95 latency over 10 runs for the default resident query and for 30 days worldwide M2.5+ | KR-2 | Script in the repo, run by hand | Developer; result written in `NOTES.md` |
| Contract-check script: compares backend results with direct USGS results for a fixed set of queries | KR-1 | Script in the repo, run by hand against the live API | Developer; result written in `NOTES.md` |
| Payload size of a capped (20,000-event) response | KR-3 | Benchmark script | Developer |

## Seams

| Other side | What this epic needs | Owner | When it is unavailable |
|---|---|---|---|
| USGS FDSN Event API (`/query`, `/count`) | Earthquake events and counts for a point + radius, time range and magnitude range | USGS | Error with retry (FR-12); no stale data beyond TTL |
| OpenStreetMap tile servers | Map background tiles, no key; must follow the OSM tile usage policy | OSM Foundation | Markers still render on a blank background |
| Browser Geolocation API | The visitor's position | Visitor's browser | Fallback view (FR-3) |

## Chunky story slice map

| Story | Outcome | Journey beats |
|---|---|---|
| **S1 — See quakes near me** | A visitor opens the app, shares their location (or falls back), and sees the matching quakes with defaults and can open any quake's details. Includes the backend in front of USGS, filter validation, count alongside fetch, 60 s cache, slim results, and project scaffolding. | UJ-1 steps 1–5; location-denied flow |
| **S2 — Explore other places and filters** | A visitor clicks elsewhere, changes radius, time (presets and custom dates) and magnitude range, and the map refreshes with only the latest result; empty results are explained. | UJ-2; no-match flow |
| **S3 — Trust the result under stress** | Over-cap queries show the 20,000 strongest with a banner and narrow action; USGS outages show an error with retry; the benchmark and contract-check scripts prove the key results. | Over-20,000 flow; USGS-unreachable flow |

**100% FR coverage matrix**

| Requirement | Story |
|---|---|
| FR-1, FR-2, FR-3 | S1 |
| FR-4, FR-5, FR-6, FR-7 | S2 |
| FR-8 | S1 (defaults), S2 (refresh on change, latest-only) |
| FR-9 | S1 |
| FR-10 | S2 |
| FR-11 | S3 |
| FR-12 | S3 |
| FR-13, FR-14, FR-15, FR-16 | S1 |
| Per-request log line | S1 |
| Benchmark script (KR-2, payload size) | S3 |
| Contract-check script (KR-1) | S3 |

## Open questions

- **OQ-1 — Slimmed payload target:** ≤ 3 MB for a 20,000-event response is an estimate until measured. Owner: developer. Needed by: S3. Blocks: KR-3 Excellent band only. Revisit: when the benchmark script first runs.
- **Later extensions (outside this epic):** rectangle area and polygon area (researchers), place-name search (residents) — see Context.
