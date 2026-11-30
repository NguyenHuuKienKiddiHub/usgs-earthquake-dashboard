---
name: USGS Earthquake Map Dashboard
description: Light, calm, trust-first map dashboard for residents checking nearby earthquakes. Standalone tokens for this epic; no parent design system exists.
status: final
updated: 2026-11-30
sources:
  - ux-epic-earthquake-dashboard.md
  - EXPERIENCE.md
colors:
  surface: '#FFFFFF'
  surface-muted: '#F5F7F9'
  ink: '#1B2430'
  ink-muted: '#5B6675'
  border: '#E2E6EB'
  primary: '#1F5FAD'
  primary-hover: '#184F92'
  primary-ink: '#FFFFFF'
  focus: '#1F5FAD'
  map-land-placeholder: '#EEF0EA'
  map-water-placeholder: '#CFE0EA'
  search-circle: '#1F5FAD'
  search-circle-fill: '#1F5FAD12'
  mag-minor: '#8DA3B8'
  mag-light: '#F2C14E'
  mag-moderate: '#F08A3C'
  mag-strong: '#D9483B'
  mag-major: '#7A1F3D'
  warn-bg: '#FFF4E0'
  warn-border: '#F0B44C'
  warn-ink: '#5C3B00'
  error-bg: '#FDECEA'
  error-border: '#E5897F'
  error-ink: '#8A1C12'
  info-bg: '#EAF2FB'
  info-border: '#9DBFE6'
  info-ink: '#123A66'
typography:
  panel-title:
    fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
    fontSize: 17px
    fontWeight: '650'
    lineHeight: '1.3'
    letterSpacing: -0.01em
  body:
    fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
    fontSize: 14px
    fontWeight: '400'
    lineHeight: '1.45'
  status:
    fontSize: 13px
    fontWeight: '400'
  section-label:
    fontSize: 12px
    fontWeight: '600'
    letterSpacing: 0.04em
  caption:
    fontSize: 12px
    fontWeight: '400'
  mag-badge:
    fontSize: 16px
    fontWeight: '700'
rounded:
  sm: 6px
  md: 10px
  lg: 14px
  full: 9999px
spacing:
  '1': 4px
  '2': 8px
  '3': 12px
  '4': 16px
  panel-width: 360px
  map-inset: 16px
components:
  filter-panel:
    background: '{colors.surface}'
    radius: '{rounded.lg}'
    width: '{spacing.panel-width}'
    inset: '{spacing.map-inset}'
    shadow: '0 6px 24px rgba(20,30,45,.16), 0 1px 3px rgba(20,30,45,.08)'
  button-primary:
    background: '{colors.primary}'
    foreground: '{colors.primary-ink}'
    radius: '{rounded.sm}'
  segmented-selected:
    background: '{colors.primary}'
    foreground: '{colors.primary-ink}'
  input-invalid:
    background: '{colors.error-bg}'
    border: '{colors.error-border}'
    message: '{colors.error-ink}'
  banner-info:
    background: '{colors.info-bg}'
    border: '{colors.info-border}'
    foreground: '{colors.info-ink}'
    radius: '{rounded.md}'
  banner-cap:
    background: '{colors.warn-bg}'
    border: '{colors.warn-border}'
    foreground: '{colors.warn-ink}'
    radius: '{rounded.md}'
  banner-error:
    background: '{colors.error-bg}'
    border: '{colors.error-border}'
    foreground: '{colors.error-ink}'
    radius: '{rounded.md}'
  search-circle:
    stroke: '{colors.search-circle}'
    fill: '{colors.search-circle-fill}'
    strokeWidth: 2px
    dash: '6 4'
  quake-marker:
    stroke: '{colors.surface}'
    strokeWidth: 1.2px
    fillOpacity: '0.85'
  event-popup:
    background: '{colors.surface}'
    radius: '{rounded.md}'
    width: 290px
---

## Brand & Style

A public-information tool, not a product with a personality. A resident who just felt the ground move wants a straight answer from a source they trust, so the surface is quiet: white floating cards over the map, one blue for actions and the search area, and all strong colour reserved for the earthquakes themselves. Nothing animates for show; the only motion is the loading bar and the map moving to a new point.

## Colors

- **Primary blue `{colors.primary}`** marks what the visitor controls: the search point, the dashed search circle, the selected time preset, primary buttons, links and focus rings. It is never used for earthquakes.
- **Magnitude scale** is the only loud colour on screen and is used only for markers, the legend and the popup badge:

| Token | Magnitude | Meaning for a resident |
|---|---|---|
| `{colors.mag-minor}` | below 2.5 | usually not felt |
| `{colors.mag-light}` | 2.5 to < 4 | felt, light |
| `{colors.mag-moderate}` | 4 to < 5 | moderate |
| `{colors.mag-strong}` | 5 to < 6 | strong |
| `{colors.mag-major}` | 6 and up | major |

- **Status colours** each mean one thing: info blue (location fallback), warning amber (the capped result — data is true but partial), error red (no data, invalid filter). They never appear decoratively.
- `map-land-placeholder` and `map-water-placeholder` exist only for the mockup's drawn background; the shipped map uses OpenStreetMap tiles as they come.

## Typography

System font stack only, so nothing loads from the network. Panel title in `{typography.panel-title}`; everything else in `{typography.body}`. Section labels (`SEARCH POINT`, `RADIUS`, `TIME`, `MAGNITUDE`) are `{typography.section-label}` uppercase in `{colors.ink-muted}`. Counts in the status line are bold `{colors.ink}`; the "data as of" time stays muted. Magnitudes always show one decimal (`M4.1`, `M3.0`).

## Layout & Spacing

Full-bleed map. The filter panel floats at the top left, `{spacing.panel-width}` wide and `{spacing.map-inset}` from the edges; it scrolls inside itself if the window is short and collapses to its header. Banners sit top centre over the part of the map the panel does not cover. Legend bottom left, scale bar and OSM attribution bottom right; the attribution is never covered. Desktop first (designed at 1440×900, must hold at 1280×720).

## Elevation & Depth

Two levels only: the map, and white cards floating above it (panel, popup, legend, banners) with the `filter-panel` shadow. Banners use a lighter shadow. No nested elevation.

## Shapes

`{rounded.sm}` for inputs and buttons, `{rounded.md}` for banners, popup and legend, `{rounded.lg}` for the panel, `{rounded.full}` for the quick-pick chips. Markers are circles; the search point is a solid blue dot with a white ring.

## Components

- **Quake marker** — circle filled with the magnitude colour at `{components.quake-marker.fillOpacity}`, white stroke. Radius `max(3, 3 + (magnitude + 1) × 1.6)` px, so M2.5 ≈ 8.6 px and M6.5 = 15 px. Larger events are drawn on top. Hover and selected: dark `{colors.ink}` stroke, 2–2.5 px.
- **Search circle** — dashed `{colors.search-circle}` outline, faint blue fill, solid dot at the centre.
- **Filter panel** — header (title, status line, collapse button, 3 px loading bar on its bottom edge), then fields separated by `{colors.border}` lines.
- **Time control** — four-way segmented control; the selected segment is `{components.segmented-selected.background}`.
- **Event popup** — `{components.event-popup.width}` card with a pointer, magnitude badge in the magnitude colour (dark text below M4, white text from M4), place, a definition list (Time, Depth, Distance) and a "View on USGS ↗" link in `{colors.primary}`.
- **Banners** — icon, one sentence, optional single action button on white.

## Do's and Don'ts

| Do | Don't |
|---|---|
| Keep strong colour for earthquakes and status only | Tint the panel, buttons or circle with magnitude colours |
| Show every count as a number with thousands separators (`20,000 of 142,264`) | Round or abbreviate counts (`20k`, `140k+`) |
| Keep OSM attribution visible in every state | Let a banner, legend or popup cover the attribution |
| Use system fonts and inline SVG icons | Load web fonts, icon fonts or anything from a CDN |
