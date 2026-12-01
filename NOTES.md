# Notes

Work done outside the code (manual checks, docs read, decisions answered), as "checked X, saw Y", dated.

## 2026-12-01 — Story 1 (see quakes near me)

- **UX-OQ-1 (can map markers take keyboard focus?)** — checked the Leaflet 1.9.4 source shipped in `node_modules/leaflet/src`: `layer/marker/Marker.js` has a `keyboard: true` option that sets `tabIndex = 0` and `role="button"` on the marker's icon element; `layer/vector/*.js` (Path, CircleMarker, Circle, Canvas, SVG) contain no `keyboard` option and no `tabindex`. Saw: **no** — the quake markers are `CircleMarker`s drawn on one canvas, so they have no DOM element and cannot take keyboard focus. Only icon `Marker`s could, and 20,000 DOM icons would not scale. Per the ticket, a keyboard-reachable quake list goes to a later epic; keyboard users still reach every panel, banner and popup control, and Esc closes the popup.
- **USGS live check** — checked `GET /fdsnws/event/1/count?format=geojson&...&latitude=35.68&longitude=139.69&maxradiuskm=100` and `/query?format=geojson&...&orderby=magnitude&limit=2` against the live API; saw `{"count":0,"maxAllowed":20000}` and a FeatureCollection whose features carry `id`, `properties.{mag,place,time,url}` and `geometry.coordinates [lon, lat, depth]`, strongest first (M7.4, then M6.8).
- **Backend smoke against live USGS** — checked the built server (`node apps/server/dist/index.js`) with a 300 km / 30 days / M2.5+ search around Tokyo, then the same search again, then min > max; saw 16 events (`usgsTotal` 16, `capped` false, USGS latency ≈ 1.0 s), the repeat served from cache (`cacheHit` true, `usgsLatencyMs` null, 0.3 ms), and a 400 `{"error":"Minimum magnitude must not be above maximum","field":"minMag"}`; one log line per request.
- **Pending (person, before review)** — see the live browser check below. Originally: run `pnpm dev`, open http://localhost:5173 in a real browser against the live USGS API, allow and then block location, and append "checked X, saw Y" here with the count, the fetched-at time and the network panel showing no `earthquake.usgs.gov` request (ticket Notes, criteria 2–5 and 10–12).

## 2026-12-01 — Story 1 live browser check (person, Chrome, `pnpm dev`, live USGS)

- **Location allowed** — the person checked http://localhost:5173 with location allowed; saw the panel titled "Earthquakes near you", the search point at 21.01° N, 105.81° E with a dashed 100 km circle, filters 100 km / Last 7 days / M2.5–10, status "0 earthquakes · data as of 09:37:03" (no M2.5+ event within 100 km of Hanoi in the last 7 days), the legend, scale bar and OSM attribution visible.
- **Tiles failed** — in the same run the map background did not load; saw the `tiles.failed` note "Map background couldn't load — results are still shown." above the attribution, with the circle still drawn on a blank background (criterion 11). Checked the tab's network requests via Claude in Chrome: all 73 `tile.openstreetmap.org` requests failed with `net::ERR_NAME_NOT_RESOLVED`; a `google.com` image loaded from the same page. `nslookup tile.openstreetmap.org` against the router (192.168.50.1) returned NXDOMAIN — a local DNS filter, not an app fault.
- **No browser request to USGS** — checked the same tab's network requests for "usgs"; saw only same-origin `localhost:5173` dev-server files (paths containing the repo name), no request to `earthquake.usgs.gov` (criterion 10).
- **Tiles after DNS change** — the person switched the Mac's DNS to 1.1.1.1 and 8.8.8.8; saw the OSM map background load.
- **Location blocked** — the person blocked location; saw the worldwide fallback view (criterion 4).
- **Event popup (worldwide fallback)** — the person clicked a marker; saw "M6.7", "62 km NNW of Yelizovo, Russia", Time "28 Nov 2026, 20:15 (your time, GMT+7)", Depth "191 km", the × button and "View on USGS ↗" pointing to https://earthquake.usgs.gov/earthquakes/eventpage/us6000ue3p; no Distance row (worldwide view, as designed); Esc closed the popup (criterion 5). The worldwide count and "data as of" time were not noted.

## 2026-12-01 — Story 2 browser check (Claude in Chrome, `pnpm dev`, live USGS)

Run by Claude through Claude in Chrome on the person's Chrome (location blocked), at the person's request; screenshots saved locally, not committed.

- **Fallback** — opened http://localhost:5173; saw "Earthquakes worldwide", 484 earthquakes · data as of 10:28:40, the info banner, radius disabled with its hint.
- **Map click** — clicked the Sea of Japan; saw "Earthquakes near this point", "Chosen point 38.82° N, 136.76° E", a 100 km circle, 0 earthquakes and the empty card "No earthquakes M2.5+ within 100 km in the last 7 days…" with "Widen to 300 km" and "Last 30 days".
- **Empty-card widenings** — "Widen to 300 km" set the slider to 300 km (still 0, button became "Widen to 1,000 km"); "Last 30 days" selected 30 days and showed 2 earthquakes.
- **Popup with distance** — clicked a marker; saw M5.2, "86 km NW of Ryōtsu-minato, Japan", 18 Nov 2026, 16:37 (your time, GMT+7), depth 10 km, "97 km from the search point", "View on USGS ↗"; Esc closed it.
- **Quick pick** — "All" set Min to −1 and searched again (new data-as-of time, still 2 events).
- **Invalid magnitude** — typed Min −2; saw Min marked red, "Magnitude must be between −1 and 10" under it, status "2 earthquakes · data as of 10:29:31 · filters not applied", markers kept. "Felt (2.5+)" cleared the error and searched.
- **Invalid custom range** — Custom with From 25/11/2026 and To 20/11/2026; saw both date fields red and "Start date must be before end date", status "filters not applied".
- **Custom range ending today** — To 01/12/2026; accepted (no future-date error), 0 earthquakes, empty card describing "from 25 Nov 2026 to 1 Dec 2026" with only "Widen to 1,000 km" (no "Last 30 days" for Custom).
- **Radius slider** — dragged to 950 km; the circle refitted and 3 earthquakes showed; no request to `earthquake.usgs.gov` in the tab's network log after tracking started.
- **Cosmetic, not fixed** — at the opening world zoom on a tall window, grey bands show above and below the map tiles (the world is shorter than the viewport at zoom 2).

## 2026-12-01 — Story 3 (trust the result under stress)

- **Pending (person)** — done; see "Story 3 live measurements" below. Originally: run `pnpm bench` and `pnpm contract` against the live USGS API and paste the printed Markdown tables here (KR-1, KR-2, OQ-1).

## 2026-12-01 — Story 3 live measurements (person ran the scripts)

The person ran `pnpm bench` (2026-12-01T04:26:18Z) and `pnpm contract` (2026-12-01T04:26:53Z) against the live USGS API in this session; tables as printed.

**KR-2 — uncached latency (`GET /api/earthquakes`)** — checked 10 uncached runs per query; saw:

| Query | p95 | Min – max | USGS total | Payload | KR-2 target |
| --- | --- | --- | --- | --- | --- |
| Resident: 100 km around Tokyo, 7 days, M2.5+ | 1,152 ms | 226 ms – 1,152 ms | 0 | 100 B | Good < 2 s |
| Worldwide, 30 days, M2.5+ | 1,711 ms | 335 ms – 1,711 ms | 1,869 | 388.8 KB | Good < 4 s |

**KR-2 — cached repeat (resident query, 60 s TTL)** — saw:

| First (uncached) | Repeat | Served from cache (same fetchedAt) | KR-2 Excellent target |
| --- | --- | --- | --- |
| 257 ms | 2.2 ms | yes | < 300 ms |

**KR-3 / OQ-1 — capped payload (worldwide, last 365 days, M−1–10)** — saw:

| USGS total | Events returned | Capped | Complete from | Payload | Time | OQ-1 target |
| --- | --- | --- | --- | --- | --- | --- |
| 142,125 | 20,000 | yes | M3.2 | 4.12 MB (4,118,045 B) | 6,284 ms | ≤ 3 MB |

**KR-1 — contract check** — saw all 4 queries pass:

| Query | Backend events | USGS /query events | Backend total | USGS /count | Result |
| --- | --- | --- | --- | --- | --- |
| Resident: 100 km around Tokyo, 7 days, M2.5+ | 0 | 0 | 0 | 0 | pass |
| 100 km around Los Angeles, 30 days, M2.5+ | 29 | 29 | 29 | 29 | pass |
| Worldwide, 24 h, M4.5+ | 26 | 26 | 26 | 26 | pass |
| 500 km around (−18, 179.9) across the 180° meridian, 30 days, M2.5+ | 35 | 35 | 35 | 35 | pass |

**Reading against the key results (target band: Good):**
- KR-1 Good — met: the automated contract check over a fixed query set passes, and every backend total equals USGS `/count`.
- KR-2 Good — met: resident p95 1.15 s < 2 s; worldwide 30 days p95 1.71 s < 4 s. Excellent cached repeat (2.2 ms < 300 ms) also met. The first run of each query was the slowest (1.15 s, 1.71 s); later runs were 0.2–0.5 s, likely warm connections on our side or caching on USGS's side.
- KR-3 Good — met: count and strongest 20,000 fetched in parallel, capped at 142,125 with "complete from M3.2" in 6.3 s (under the 10 s timeout). Excellent not met: **OQ-1 answered — the slimmed 20,000-event payload is 4.12 MB, above the ≤ 3 MB estimate**. Not this epic's target band; further slimming (shorter keys, fewer decimals, compression) would be a follow-up.

## 2026-12-01 — Story 3 browser check (Claude in Chrome, `pnpm dev`, live USGS)

Run by Claude through Claude in Chrome on the person's Chrome (location blocked), at the person's request; screenshots saved locally, not committed.

- **Loading** — worldwide fallback, then Custom 01/12/2025–01/12/2026 and quick pick "All"; saw "Updating…", the loading bar and the previous markers dimmed.
- **USGS unavailable** — that one-year search came back as an error; saw all markers removed, status "No data shown · USGS unavailable" and the red banner "Live data from USGS is unavailable right now. Nothing is shown rather than out-of-date data." with "Try again". Cause not confirmed (the dev server log runs in the person's terminal); the same request sent with curl right after returned 200 in 4.9 s (total 142,264, capped, complete from M3.2), so most likely USGS took longer than the 10 s timeout that time.
- **Try again** — clicked it; saw "20,000 of 142,264 earthquakes · data as of 11:30:37" (same fetched-at as the curl call, i.e. served from the 60 s cache) and the warning banner "Showing the 20,000 strongest of 142,264 — complete from M3.2 up." with "Show only M3.2+ (complete)".
- **Narrow** — clicked "Show only M3.2+ (complete)"; saw Min set to 3.2, Max still 10, "19,674 earthquakes · data as of 11:31:12" and the cap banner gone — the next-0.1-step rule gives a complete (uncapped) result, as the plan's Design Notes intended.

## 2026-12-01 — AI session logs (`ai-logs/`)

Claude Code was the only AI tool used. Its logs are kept per machine, so the work is split across two machines:

- **Linux machine** — planning sessions on 2026-11-30 (PRD, epic, UX): `c6056002…`, `cdf6fa74…`, `d6e1fb72…`. The submission-prep session on 2026-12-01 also ran here: `1a50aa7e…` (merging the logs, checking against the brief).
- **Mac** — story build sessions on 2026-12-01: `0493291d…`, `848fa7cd…`, `8bfaa267…`, plus the `memory/` folder.

Each machine's `~/.claude/projects/<project>/` folder was copied verbatim, with its subagent sessions and tool results, into one flat `ai-logs/` folder. Session ids don't collide, so there are no per-machine subfolders. Each machine's logs went in as a separate commit. Checked with `cmp` that the copies on the Linux machine are byte-identical to the originals. Checked the git history and the logs with a regex for common token patterns (Anthropic, GitHub, AWS, Slack, private keys) and saw no matches. No sessions are missing. The Mac memory note still says the README is "pending"; it was written before the README was added, and the logs are left unedited.
