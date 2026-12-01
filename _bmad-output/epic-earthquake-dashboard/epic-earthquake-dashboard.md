---
type: epic
title: USGS Earthquake Map Dashboard
parent: none
sources:
  - _bmad-output/epic-earthquake-dashboard/prd-epic-earthquake-dashboard/prd-epic-earthquake-dashboard.md
  - AGENTS.md
companions:
  - _bmad-output/epic-earthquake-dashboard/prd-epic-earthquake-dashboard/prd-epic-earthquake-dashboard.md
  - _bmad-output/epic-earthquake-dashboard/ux-epic-earthquake-dashboard/ux-epic-earthquake-dashboard.md
  - _bmad-output/epic-earthquake-dashboard/ux-epic-earthquake-dashboard/EXPERIENCE.md
  - _bmad-output/epic-earthquake-dashboard/ux-epic-earthquake-dashboard/DESIGN.md
after: []
refined: true
risk: high
---

# USGS Earthquake Map Dashboard

## Description

A resident opens a web map, shares (or skips) their location, and sees the USGS earthquakes around a point they choose, filtered by radius, time and magnitude, with every result fetched through our own backend and never staler than 60 s. Derived from the final epic PRD; journeys, rules and live API measurements stay in that companion.

## Outcome

A resident in a quake-prone area can confirm within seconds, from USGS data, whether and how strongly the ground shook near them; success is measured by KR-1 (matches USGS), KR-2 (fast) and KR-3 (handles the 20,000 cap).

## Requirements

- R1 (FR-1, FR-2, FR-3): On open the visitor is asked for location with a one-line reason; allowed, the search point sits on their position with a 100 km circle; denied, unavailable or no position within 5 s, they see worldwide, last 7 days, M2.5+ and a prompt to click a point.
- R2 (FR-4, FR-5): The visitor can click anywhere to move the search point and set the radius from 10 to 1,000 km (default 100); distances and results refresh.
- R3 (FR-6, FR-7): The visitor can pick last 24 h, 7 days (default) or 30 days, or a custom from–to date range, and a magnitude range −1..10 in 0.1 steps (default 2.5–10).
- R4 (FR-8): After any change the map shows every matching event as a marker sized and coloured by magnitude, with the count and the USGS fetched-at time; only the latest change's result is shown.
- R5 (FR-9): Clicking a marker shows magnitude, time in local time zone, depth, place, distance from the search point and a link to the USGS event page.
- R6 (FR-10): When nothing matches, a message names the filters and suggests a wider radius or longer period.
- R7 (FR-11): When more than 20,000 events match, the visitor sees the 20,000 strongest, a banner with shown and total counts and the magnitude above which the result is complete, and a one-click narrow to that magnitude.
- R8 (FR-12): When USGS errors or gives no answer within 10 s, the visitor sees that live data is unavailable and can retry; nothing older than the cache TTL is shown.
- R9 (FR-13): The backend rejects out-of-range or inconsistent filters with a message the UI can show, without calling USGS.
- R10 (FR-14, FR-15, FR-16): The backend asks USGS for the total count and the strongest 20,000 events in parallel, may answer an identical query from a cache no older than 60 s (fetched-at stays that of the original USGS call), and sends only the fields the map and details need.
- R11 (Instrumentation — per-request log): Each backend request writes one structured log line with filters, USGS total, events returned, capped flag, cache hit, USGS latency and total latency (KR-2, KR-3).
- R12 (Instrumentation — benchmark): A hand-run repo script reports p95 latency over 10 runs for the default resident query and 30 days worldwide M2.5+, plus the payload size of a capped response; results are written to `NOTES.md` (KR-2, KR-3).
- R13 (Instrumentation — contract check): A hand-run repo script compares backend results with direct USGS results for a fixed set of queries against the live API; results are written to `NOTES.md` (KR-1).

## Constraints

- C1 (INV-1): The browser never calls `earthquake.usgs.gov`; all USGS traffic goes through the backend.
- C2 (INV-2): Bounded staleness with a 60 s TTL: nothing older is served, every result shows its USGS fetched-at time, and USGS being down yields an error rather than stale data.
- C3 (INV-3): Whenever fewer events are shown than match, the screen says so with both numbers.
- C4 (INV-4, AGENTS.md): No API keys anywhere; no-key OpenStreetMap tiles with visible attribution and no bulk or offline tile prefetching.
- C5 (PRD Rules table): Validation messages, local-day date interpretation, "now" rounded to the minute, the 5 s geolocation and 10 s USGS timeouts, tile-failure behaviour and dropped no-magnitude events follow the PRD's Rules, edge cases and failure modes table.
- C6 (AGENTS.md): Unit and API tests mock USGS (MSW) and never hit the live API; only the hand-run scripts call it.

## Done when

- UJ-1, UJ-2 and every alternate flow (location denied, no match, over 20,000, USGS unreachable) work end to end in the running app.
- KR-1, KR-2 and KR-3 each reach the Good band: automated contract check over a fixed query set passes; resident query p95 < 2 s and 30 days worldwide M2.5+ p95 < 4 s; count and strongest 20,000 fetched in parallel with a banner naming the complete-from magnitude. Results are recorded in `NOTES.md`.
- INV-1 to INV-4 hold: no browser request to USGS, fetched-at shown on every result, cap banner whenever capped, no secrets in code or history.
- The per-request log line is emitted for every backend request, and the automated suite passes with USGS mocked.

## Boundaries

- Out (later extensions): rectangle or polygon area, place-name search.
- Out: accounts, saved searches, alerts or notifications, data export, depth filter, mobile app.
- Out: magnitudes below −1, and events with no magnitude.
- Touch point: USGS FDSN Event API (`/query`, `/count`) — events and counts; owner: USGS.
- Touch point: OpenStreetMap tiles — map background under the tile usage policy; owner: OSM Foundation.
- Touch point: browser Geolocation API — visitor position; owner: visitor's browser.

## References

- prd — _bmad-output/epic-earthquake-dashboard/prd-epic-earthquake-dashboard/prd-epic-earthquake-dashboard.md, sections Journeys and flows, Rules, edge cases and failure modes, Chunky story slice map
- design — _bmad-output/epic-earthquake-dashboard/ux-epic-earthquake-dashboard/ux-epic-earthquake-dashboard.md, run summary and UX-OQ-1
- design — _bmad-output/epic-earthquake-dashboard/ux-epic-earthquake-dashboard/EXPERIENCE.md, sections Information Architecture, Microcopy table, Component Patterns, State Patterns (states mapped to S1–S3)
- design — _bmad-output/epic-earthquake-dashboard/ux-epic-earthquake-dashboard/DESIGN.md, tokens and Components
- design — _bmad-output/epic-earthquake-dashboard/ux-epic-earthquake-dashboard/mockups/key-map.html, interactive key-screen mockup (EXPERIENCE.md and DESIGN.md win on conflict)
- parent — AGENTS.md, section Policy

## Notes

- Parked: OQ-1 — the ≤ 3 MB slimmed payload for a 20,000-event response is an estimate until the benchmark first runs; it gates only the KR-3 Excellent band, which is not this epic's target. The benchmark still records the payload size (R12).
- Decision: 2026-11-30 — target band for KR-1, KR-2 and KR-3 is Good.
- Decision: 2026-11-30 — the tech stack (AGENTS.md proposes TypeScript monorepo, Fastify + Zod, React + Vite + Leaflet, Vitest + MSW) is settled in story 1's scaffold; no separate architecture run.
- Decision: 2026-11-30 — run ux-epic with Sally in a fresh chat before the stories are detailed.
- Decision: 2026-11-30 — split S1–S3 approved verbatim from the PRD slice map; R4 (FR-8) is split with defaults in S1 and refresh-on-change plus latest-only in S2.
- Decision: 2026-11-30 — S3 waits on S1 and S2: both edit the magnitude filter and results view, and an over-cap query is only reachable in the app through S2's filters.
- Decision: 2026-12-01 — UX run adopted; it adds UI detail inside R1–R9 and changes no requirement or constraint.
- Decision: 2026-12-01 — the approved split stands for the fallback: S1 shows the worldwide view and the click-a-point prompt; moving the point by clicking (FR-4) works from S2.
