---
title: "USGS Earthquake Map Dashboard — Epic UX"
template: ux-epic
label: "Epic UX Design"
version: 1.0.0
category: ux-product
companions: [EXPERIENCE.md, DESIGN.md]
status: final
created: "2026-11-30"
updated: "2026-11-30"
sources:
  - ../epic-earthquake-dashboard.md
  - ../prd-epic-earthquake-dashboard/prd-epic-earthquake-dashboard.md
  - ../tickets/tickets.toml
  - ../../../AGENTS.md
---

# USGS Earthquake Map Dashboard — Epic UX

## Table of Contents

- [Context and inherited system](#context-and-inherited-system) — inputs, no parent system, layout decision
- [Screens and IA](#screens-and-ia) — the one screen and its floating parts
- [Flows and journeys](#flows-and-journeys) — Linh's two journeys and the stress flow
- [States and edge cases](#states-and-edge-cases) — twelve states, the filter-change keyframes
- [Component and visual deltas](#component-and-visual-deltas) — tokens, magnitude scale, behaviours
- [Microcopy and accessibility](#microcopy-and-accessibility) — copy table, accessibility floor
- [Mockups and visual references](#mockups-and-visual-references) — interactive key-screen mockup
- [System impact and deferred](#system-impact-and-deferred)
- [Open questions](#open-questions)

This document is the run summary. The contracts stories build against are [EXPERIENCE.md](EXPERIENCE.md) (behaviour) and [DESIGN.md](DESIGN.md) (visual tokens); they win on any conflict with the mockup.

## Context and inherited system

- Epic: [USGS Earthquake Map Dashboard](../epic-earthquake-dashboard.md) (R1–R13, C1–C6); PRD: [Epic PRD](../prd-epic-earthquake-dashboard/prd-epic-earthquake-dashboard.md) (FR-1–FR-16, UJ-1, UJ-2, alternate flows, Rules table). Their requirements and constraints are taken as settled.
- No parent `ux-system` or company design system exists, so this run writes a compact standalone [DESIGN.md](DESIGN.md).
- **Layout (decided 2026-11-30):** full-bleed map with a floating, collapsible filter panel. Desktop first; mobile only needs to stay usable.
- **Visual direction (confirmed 2026-11-30):** light, calm, trust-first; light theme only in this epic; strong colour reserved for earthquakes and status.
- R10–R13 (backend fetching, logging, benchmark and contract scripts) have no UI and are out of this document's scope.

## Screens and IA

One route, one screen. Full inventory in [EXPERIENCE.md#information-architecture](EXPERIENCE.md#information-architecture).

| Surface | Reached from | Purpose | Covers FR/R |
|---|---|---|---|
| Map | App open | Circle, markers, click to move the point | R1, R2, R4 |
| Filter panel | Always (collapsible) | Point, radius, time, magnitude, status, empty card | R1–R4, R6, R9 |
| Location request card | App open, "Use my location" | One-line reason beside the browser prompt | R1 |
| Banner area | Result state | Fallback, capped, USGS unavailable | R1, R7, R8 |
| Event popup | Marker click | Quake details and USGS link | R5 |
| Legend, scale, attribution | Always | Read colours and distances; OSM credit | R4, C4 |

## Flows and journeys

Recorded in [EXPERIENCE.md#key-flows](EXPERIENCE.md#key-flows):

- **Flow 1 — near my home (UJ-1, R1, R4, R5):** allow location → default search → count and "data as of" → open the M4.1 marker. Failure: blocked or no position in 5 s → worldwide view, click a point.
- **Flow 2 — my parents' town (UJ-2, R2, R3, R4, R6, R9):** click elsewhere, change radius, time and magnitude; only the latest result shows. Failures: invalid dates shown under the field; empty result with one-click widenings.
- **Flow 3 — under stress (R7, R8):** capped result with banner and one-click narrow; USGS timeout clears markers and offers Try again.

## States and edge cases

Full matrix and the filter-change keyframes (`K0 Populated → K1 Loading → K2 Populated / Empty / Capped / Error`) in [EXPERIENCE.md#state-patterns](EXPERIENCE.md#state-patterns). Settled calls:

- Every valid change searches by itself (no Apply button); slider waits 300 ms, typed inputs 450 ms.
- Loading keeps the previous markers at 35% opacity; an error removes all markers (nothing older than the 60 s TTL, C2).
- An invalid filter keeps the last valid result, marks the field and adds "filters not applied" to the status.
- The empty card offers one-click "Widen to {next} km" and "Last 30 days".
- With a popup open, a map click only closes the popup; it does not move the search point.
- Worldwide fallback disables the radius until a point is picked and hides the popup's distance row.
- Offline behaves like USGS unavailable. There are no other permission states (no accounts).

## Component and visual deltas

Tokens and visual specs: [DESIGN.md](DESIGN.md). Behaviour: [EXPERIENCE.md#component-patterns](EXPERIENCE.md#component-patterns).

- Magnitude scale `{colors.mag-minor}` → `{colors.mag-light}` → `{colors.mag-moderate}` → `{colors.mag-strong}` → `{colors.mag-major}` at < 2.5 / 2.5 / 4 / 5 / 6+; marker radius `max(3, 3 + (M + 1) × 1.6)` px.
- `{colors.primary}` only for what the visitor controls (point, circle, selected preset, buttons, links, focus).
- Status colours each mean one thing: info (fallback), warning (capped), error (no data or invalid filter).
- Quick magnitude picks **All / Felt (2.5+) / Strong (4.5+)** added on top of the min–max inputs.

## Microcopy and accessibility

- Every user-facing string, keyed, in [EXPERIENCE.md#microcopy-table](EXPERIENCE.md#microcopy-table); voice rules in [EXPERIENCE.md#voice-and-tone](EXPERIENCE.md#voice-and-tone). PRD strings ("data as of", the empty message, the cap banner, the date validation messages) are used verbatim.
- No formal WCAG target was requested. The floor in [EXPERIENCE.md#accessibility-floor](EXPERIENCE.md#accessibility-floor): visible focus, a polite live region on the status line, `role="alert"` on the error banner, labelled inputs, magnitude never by colour alone.

## Mockups and visual references

- [mockups/key-map.html](mockups/key-map.html) — interactive desktop mockup of the whole screen with a state switcher for all ten designed states (asking for location, results, details open, loading, worldwide fallback, empty, invalid filters, capped, USGS unavailable, tiles failed); clicking the map, the radius, time and magnitude controls run a fake search. Linked from [EXPERIENCE.md](EXPERIENCE.md). Self-contained: drawn placeholder background instead of OSM tiles, fake data, no network requests.
- `EXPERIENCE.md` and `DESIGN.md` win on any conflict with the mockup.

## System impact and deferred

None upstream: there is no parent `ux-system`. If more epics follow, `DESIGN.md` here is the seed for a shared system.

Deferred past this epic: dark mode; a mobile-specific layout; a keyboard-reachable list of quakes as an alternative to clicking markers; rectangle, polygon and place-name search (PRD later extensions).

## Open questions

- **UX-OQ-1 — Keyboard access to markers:** markers are mouse-only in this design. Owner: developer during S1, to check what the map library supports. Needed by: S1. Non-blocking; if markers can't take focus, a quake list moves into a later epic.
