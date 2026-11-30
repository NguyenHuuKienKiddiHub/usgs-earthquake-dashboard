---
name: USGS Earthquake Map Dashboard
status: final
updated: 2026-11-30
sources:
  - ../epic-earthquake-dashboard.md
  - ../prd-epic-earthquake-dashboard/prd-epic-earthquake-dashboard.md
  - ../tickets/tickets.toml
  - DESIGN.md
---

# USGS Earthquake Map Dashboard — Experience Spine

Behaviour contract for the epic's single map screen. Visual tokens live in [DESIGN.md](DESIGN.md). The interactive mockup [mockups/key-map.html](mockups/key-map.html) shows every state below; **this spine and `DESIGN.md` win on any conflict with the mockup.** Requirement ids: `R<n>` from the [epic](../epic-earthquake-dashboard.md#requirements), `FR-n` from the [PRD](../prd-epic-earthquake-dashboard/prd-epic-earthquake-dashboard.md#requirements).

## Foundation

One-screen responsive web app (React + Leaflet planned in the epic notes), desktop first. The map fills the window; everything else floats over it. Every result comes from our backend, never from `earthquake.usgs.gov` (C1). Map tiles are OpenStreetMap with visible attribution and no prefetching (C4).

## Information Architecture

| Surface | Reached from | Purpose | Covers |
|---|---|---|---|
| Map | App open (only route, `/`) | Search circle, quake markers, click to move the search point | R1, R2, R4 |
| Filter panel (floating, top left) | Always visible; collapses to its header | Search point, radius, time, magnitude, status line, empty-result card | R1–R4, R6, R9 |
| Location request card | App open, and "Use my location" | One-line reason next to the browser prompt | R1 |
| Banner area (top centre of the map) | Result state | Location fallback, capped result, USGS unavailable | R1, R7, R8 |
| Event popup | Click a marker | Details of one quake and its USGS link | R5 |
| Legend, scale bar, attribution | Always visible (bottom corners) | Read marker colours and distances; OSM credit | R4, C4 |

No other routes, dialogs or settings. The popup is the only overlay that takes focus; there is never more than one popup open.

## Voice and Tone

Plain, factual, short. Say what the data is and where it comes from; never reassure or alarm.

| Do | Don't |
|---|---|
| "12 earthquakes · data as of 21:04:10" | "Found 12 results!" |
| "No earthquakes M2.5+ within 100 km in the last 7 days. Try a wider radius or a longer period." | "Good news — no earthquakes near you!" |
| "Live data from USGS is unavailable right now. Nothing is shown rather than out-of-date data." | "Oops! Something went wrong." |
| "Start date must be before end date" | "Invalid input" |

### Microcopy table

| Key | Text | Where |
|---|---|---|
| `title.near-me` | Earthquakes near you | Panel title, search point is the visitor's position |
| `title.point` | Earthquakes near this point | Panel title after a map click |
| `title.world` | Earthquakes worldwide | Panel title, fallback view |
| `status.result` | **{n} earthquake(s)** · data as of {HH:MM:SS} | Status line; time is the USGS fetched-at time (C2) in local time |
| `status.capped` | **20,000 of {total} earthquakes** · data as of {HH:MM:SS} | Status line, capped |
| `status.loading` | Updating… | Status line while a request is in flight |
| `status.locating` | Waiting for your location… | Status line before geolocation resolves |
| `status.error` | **No data shown** · USGS unavailable | Status line, error |
| `status.not-applied` | · filters not applied | Appended to the status line while a filter is invalid |
| `locate.title` | Find earthquakes near you | Location request card |
| `locate.reason` | Allow location so we can centre the map on you. Your position is only used as the search point. | Location request card (R1, FR-1) |
| `point.hint` | Click anywhere on the map to move the search point. | Under the search point |
| `point.world` | Worldwide (no point yet) / Click the map to choose one | Search point, fallback |
| `radius.world-hint` | Radius applies once you pick a point. | Under the search point, fallback |
| `banner.fallback` | We couldn't get your location. Showing earthquakes **worldwide** — click the map to pick a point. | Info banner (R1, FR-3) |
| `empty.title` | No earthquakes found | Empty card |
| `empty.body` | No earthquakes {filters}. Try a wider radius or a longer period. | Empty card; `{filters}` reads like "M2.5+ within 100 km in the last 7 days" (R6, FR-10) |
| `empty.widen-radius` | Widen to {next} km | Empty card button |
| `empty.widen-time` | Last 30 days | Empty card button |
| `banner.cap` | Showing the **20,000 strongest** of **{total}** — complete from **M{m}** up. | Warning banner (R7, FR-11) |
| `banner.cap.action` | Show only M{m}+ (complete) | Warning banner button |
| `banner.error` | Live data from USGS is unavailable right now. Nothing is shown rather than out-of-date data. | Error banner (R8, FR-12) |
| `banner.error.action` | Try again | Error banner button |
| `popup.time` | {d MMM yyyy, HH:mm} (your time, GMT{±h}) | Popup |
| `popup.distance` | {n} km from your location / from the search point | Popup |
| `popup.link` | View on USGS ↗ | Popup, opens the event page in a new tab |
| `tiles.failed` | Map background couldn't load — results are still shown. | Small note above the attribution |
| `attribution` | © OpenStreetMap contributors · Data: USGS | Bottom right, always |

Validation messages come from the backend (R9, FR-13) and are shown verbatim under the field they belong to; the PRD Rules table fixes the date texts ("Start date must be before end date", "End date cannot be in the future").

## Component Patterns

Visual specs live in `DESIGN.md#components`.

| Component | Behavioural rules | Covers |
|---|---|---|
| Search point and circle | Set from geolocation on open, or by a single click anywhere on the map (no drag). Each move starts a new search. The map fits the circle into the area the panel does not cover after every change of point or radius. | R1, R2 |
| Radius slider | 10–1,000 km in 10 km steps, default 100; the control cannot leave the range. Label shows the live value; the search runs 300 ms after the last movement. Disabled in the worldwide fallback until a point is picked. | R2, FR-5 |
| Time segmented control | 24 h / 7 days (default) / 30 days / Custom. Presets search at once. Custom reveals From and To date inputs; it searches 450 ms after both are valid. Dates are local days, sent as 00:00 to 23:59:59 local (PRD Rules). | R3, FR-6 |
| Magnitude inputs | Min and Max number inputs, −1 to 10, step 0.1, default 2.5 and 10; search 450 ms after the last keystroke. Quick picks set Min and reset Max to 10: **All** (−1), **Felt (2.5+)**, **Strong (4.5+)**. | R3, FR-7 |
| Apply model | There is no Apply button: every valid change searches by itself. Only the latest request's result is ever shown; older responses are dropped. | R4, FR-8 |
| Quake marker | One per event, sized and coloured by magnitude (`DESIGN.md#components`), larger events drawn on top. Click opens the popup. Hover shows the magnitude as a tooltip. | R4, FR-8 |
| Event popup | Anchored above the clicked marker. Shows magnitude badge, place, time in the visitor's time zone, depth, distance from the search point and the USGS link. Closes on ×, Esc, or any new search. While it is open, a click on the map only closes it; the next click moves the search point. In the worldwide view with no point, the Distance row is hidden. | R5, FR-9 |
| Filter panel | Collapse button hides everything but the header (title and status stay readable). Scrolls inside itself when the window is short. | — |
| Empty card | Inside the panel under the filters. Names the active filters and offers two one-click widenings: radius to the next step (100 → 300 → 1,000 km; hidden at 1,000) and **Last 30 days** (hidden when already 30 days or Custom). | R6, FR-10 |
| Cap banner | Shown whenever the result is capped (C3). The action sets Min magnitude to the complete-from value and searches. | R7, FR-11 |
| Error banner | Shown when USGS errors or does not answer within 10 s. **Try again** repeats the same search. | R8, FR-12 |
| Legend | Five magnitude classes with sample dot sizes. Static. | R4 |

## State Patterns

| State | Trigger | Map | Panel / banners | Story |
|---|---|---|---|---|
| Asking for location | App open; "Use my location" | World view, no markers, no circle | Location request card beside the browser prompt; status `status.locating`; loading bar on | S1 |
| Location allowed | Position within 5 s of allowing | Circle centred on the position | Title `title.near-me`, then Loading | S1 |
| Location fallback | Denied, unavailable, or no position within 5 s after allowing (time reading the prompt doesn't count) | World view, worldwide M2.5+ 7 days markers, no circle | Info `banner.fallback`; search point `point.world`; radius disabled | S1 |
| Loading | Every search, from the first moment | Previous markers stay at 35% opacity; circle already at the new point | Status `status.loading`; 3 px loading bar under the panel header; popup closed | S1 |
| Populated | 1–20,000 events | Markers | Status `status.result` | S1 |
| Details open | Marker click | Marker gets the selected stroke | Popup | S1 |
| Empty | 0 events | Circle, no markers | Status shows 0; empty card | S2 |
| Invalid filter | Backend rejects the filters | Last valid result stays | Field turns `input-invalid` with the backend message under it; status gets `status.not-applied`; no USGS call is made (R9) | S2 |
| Capped | Total > 20,000 | The 20,000 strongest | Status `status.capped`; warning `banner.cap` with action | S3 |
| USGS unavailable | USGS error or no answer in 10 s | Circle only; all markers removed (nothing older than the 60 s TTL is shown, C2) | Error `banner.error` with **Try again**; status `status.error` | S3 |
| Tiles failed | OSM tiles do not load | Blank white background; circle and markers still drawn | `tiles.failed` note; everything else normal | S1 |
| Offline | Browser offline | Same as USGS unavailable (the request fails) | Same banner and retry | S3 |

Permission states other than location do not exist: there are no accounts.

### Keyframes: a filter change

`K0 Populated` (12 markers, "data as of 21:04:10") → `K1 Loading` (visitor drags radius to 300 km; after 300 ms the bar runs, markers dim, status "Updating…") → `K2a Populated` (new markers at full opacity, new count and time) **or** `K2b Empty` / `K2c Capped` / `K2d Error`. If the visitor changes another filter during K1, K1 restarts and the first response is discarded.

## Interaction Primitives

- **Mouse first.** Click the map to move the point (when a popup is open, the first click only closes it); click a marker for details. No drag-to-move, no right-click, no drawing.
- **Debounce:** slider 300 ms, typed inputs 450 ms, presets and buttons immediate.
- **Keyboard:** every panel control, banner button and popup control is reachable with Tab in visual order; Esc closes the popup; the collapse button toggles with Enter or Space.
- **Map navigation** (pan, zoom, scroll wheel) keeps the map library's defaults and never starts a search by itself; only point, radius, time and magnitude do.

## Accessibility Floor

No formal WCAG target was requested for this epic. The floor:

- Visible focus ring (`{colors.focus}`) on every interactive element.
- The status line is a polite live region, so a screen reader hears "Updating…" then the new count; the error banner uses `role="alert"`, the other banners `role="status"`.
- Every input has a visible label; validation messages sit right under their field.
- Magnitude is never told by colour alone: marker size grows with it, the popup shows the number, the legend labels the classes.

## Responsive & Platform

| Width | Behaviour |
|---|---|
| ≥ 1024 px | As designed: panel 360 px floating top left, banners centred over the rest of the map |
| < 1024 px | Panel starts collapsed to its header; banners span the full width under it; popup stays 290 px |

Mobile only needs to stay usable in this epic; no mobile-specific layout.

## Inspiration & Anti-patterns

- **Kept:** the full-bleed map with a floating panel, so the map is the answer and the controls stay out of its way.
- **Rejected — auto-search on pan or zoom:** the search area is the circle the visitor set, not the viewport.
- **Rejected — keeping old markers on error:** that would show data older than the 60 s TTL as if it were live (C2).
- **Rejected — "20k+" style counts:** the cap banner and status always show both exact numbers (C3).

## Key Flows

### Flow 1 — Were there earthquakes near my home recently? (Linh, UJ-1)

1. Linh opens the dashboard on her laptop. The location card explains why, next to the browser prompt (R1, FR-1).
2. She clicks Allow. The circle centres on her home at 100 km; 7 days and M2.5–10 are preselected; the loading bar runs (R1, FR-2).
3. Within 2 s the status reads "12 earthquakes · data as of 21:04:10" and coloured markers appear (R4, FR-8).
4. She clicks the largest, orange marker: "M4.1 · 15 km SW of …, 29 Nov 2026, 23:12 (your time), depth 10 km, 38 km from your location", with "View on USGS ↗" (R5, FR-9).
5. **Climax:** she confirms last night's shake was a real M4.1 quake 38 km away.

Failure: she clicks Block, or no position arrives within 5 s → worldwide view with the info banner; one click on her town and Flow 1 continues from step 3 with "Earthquakes near this point" (R1, FR-3).

### Flow 2 — What about around my parents' town? (Linh, UJ-2)

1. From Flow 1, Linh clicks her parents' town. The circle moves there, the popup closes, the search runs (R2, FR-4).
2. She drags the radius to 300 km, picks 30 days and types Min 3.5. Each change dims the markers and refreshes the count; only the last result is shown (R2, R3, R4).
3. **Climax:** the map shows only the quakes around her parents' town that match what she set, with distances measured from there.

Failure: she types From after To → the date fields turn red with "Start date must be before end date", the map keeps the last valid result and the status says "filters not applied" (R9). Nothing matches → the empty card offers "Widen to 1,000 km" or "Last 30 days" (R6).

### Flow 3 — Trust the result under stress (S3)

1. A researcher sets 1,000 km, a one-year custom range and Min −1.
2. The status reads "20,000 of 142,264 earthquakes" and the amber banner says the result is complete from M3.1 (R7, FR-11, C3).
3. **Climax:** one click on "Show only M3.1+ (complete)" sets Min to 3.1, and the banner disappears because the result is now complete.

Failure: USGS does not answer within 10 s → all markers clear, the red banner explains why, **Try again** repeats the same search (R8, FR-12).
