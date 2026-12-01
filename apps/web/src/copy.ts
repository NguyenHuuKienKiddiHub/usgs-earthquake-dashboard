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
  'banner.error':
    'Live data from USGS is unavailable right now. Nothing is shown rather than out-of-date data.',
  'banner.error.action': 'Try again',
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

/** `status.capped`: **20,000 of {total} earthquakes** · data as of {HH:MM:SS} */
export function statusCapped(shown: string, total: string, time: string) {
  return { strong: `${shown} of ${total} earthquakes`, rest: ` · data as of ${time}` };
}

/** A run of banner text; `strong` runs are rendered bold. */
export interface Segment {
  text: string;
  strong?: boolean;
}

/**
 * `banner.cap`: Showing the **20,000 strongest** of **{total}** — complete from **M{m}** up.
 * Without a complete-from magnitude (no events at all) the sentence ends after the total.
 */
export function capBanner(shown: string, total: string, mag: string | null): Segment[] {
  const head: Segment[] = [
    { text: 'Showing the ' },
    { text: `${shown} strongest`, strong: true },
    { text: ' of ' },
    { text: total, strong: true },
  ];
  if (mag === null) return [...head, { text: '.' }];
  return [...head, { text: ' — complete from ' }, { text: mag, strong: true }, { text: ' up.' }];
}

/** `banner.cap.action`: Show only M{m}+ (complete) */
export function capAction(mag: string): string {
  return `Show only ${mag}+ (complete)`;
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
