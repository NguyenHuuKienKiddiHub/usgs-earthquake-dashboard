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
- **Still to check** — clicking a marker to open the popup (criterion 5), and noting the worldwide count and "data as of" time.
