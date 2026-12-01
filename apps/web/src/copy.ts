/**
 * Microcopy from EXPERIENCE.md#microcopy-table, verbatim. Keys match the table.
 * Rich entries are split into parts so the bold run can be rendered as <strong>.
 */
export const COPY = {
  'title.near-me': 'Earthquakes near you',
  'title.point': 'Earthquakes near this point',
  'title.world': 'Earthquakes worldwide',
  'status.loading': 'Updating…',
  'status.locating': 'Waiting for your location…',
  'status.error': { strong: 'No data shown', rest: ' · USGS unavailable' },
  'status.not-applied': ' · filters not applied',
  'locate.title': 'Find earthquakes near you',
  'locate.reason':
    'Allow location so we can centre the map on you. Your position is only used as the search point.',
  'point.hint': 'Click anywhere on the map to move the search point.',
  'point.world': { name: 'Worldwide (no point yet)', detail: 'Click the map to choose one' },
  'radius.world-hint': 'Radius applies once you pick a point.',
  'banner.fallback': {
    before: "We couldn't get your location. Showing earthquakes ",
    strong: 'worldwide',
    after: ' — click the map to pick a point.',
  },
  'empty.title': 'No earthquakes found',
  'empty.widen-time': 'Last 30 days',
  'popup.link': 'View on USGS ↗',
  'tiles.failed': "Map background couldn't load — results are still shown.",
  'attribution':
    '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors · Data: USGS',
} as const;

/** `status.result`: **{n} earthquake(s)** · data as of {HH:MM:SS} */
export function statusResult(count: string, singular: boolean, time: string) {
  return { strong: `${count} ${singular ? 'earthquake' : 'earthquakes'}`, rest: ` · data as of ${time}` };
}

/** `empty.body`: No earthquakes {filters}. Try a wider radius or a longer period. */
export function emptyBody(filters: string): string {
  return `No earthquakes ${filters}. Try a wider radius or a longer period.`;
}

/** `empty.widen-radius`: Widen to {next} km */
export function widenRadius(next: string): string {
  return `Widen to ${next} km`;
}

/** `popup.time`: {d MMM yyyy, HH:mm} (your time, GMT{±h}) */
export function popupTime(dateTime: string, offset: string): string {
  return `${dateTime} (your time, ${offset})`;
}

/** `popup.distance`: {n} km from your location / from the search point */
export function popupDistance(km: string, fromMyLocation: boolean): string {
  return `${km} km from ${fromMyLocation ? 'your location' : 'the search point'}`;
}
