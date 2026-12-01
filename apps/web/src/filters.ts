import type { Period } from '@quake/shared';
import type { SearchRequest } from './api';
import { formatCount, formatMag } from './format';

/**
 * Control ranges (EXPERIENCE.md#component-patterns). They equal the shared contract's limits
 * (checked in filters.test.ts); the web app imports only types from @quake/shared so zod stays
 * out of the browser bundle.
 */
export const RADIUS_MIN_KM = 10;
export const RADIUS_MAX_KM = 1000;
export const MAG_MIN = -1;
export const MAG_MAX = 10;

/** What the visitor set in the panel. Values are kept as entered; the backend decides validity. */
export interface Filters {
  radiusKm: number;
  period: Period;
  /** Custom period bounds as local days, `YYYY-MM-DD`; empty until entered. */
  from: string;
  to: string;
  minMag: number;
  maxMag: number;
}

export const DEFAULT_FILTERS: Filters = { radiusKm: 100, period: '7d', from: '', to: '', minMag: 2.5, maxMag: 10 };

/** Where the search is centred: the visitor's position, a clicked point, or worldwide. */
export type View =
  | { kind: 'locating' }
  | { kind: 'circle'; lat: number; lon: number; mine: boolean }
  | { kind: 'world' };

/** Radius steps offered by the empty card (100 → 300 → 1,000 km). */
export const RADIUS_STEPS = [100, 300, 1000] as const;

/** Next widening step above `radiusKm`, or null at 1,000 km. */
export function nextRadius(radiusKm: number): number | null {
  return RADIUS_STEPS.find((step) => step > radiusKm) ?? null;
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Earliest accepted custom day. Chrome emits a value per year keystroke (0002, 0020, 0202), so a
 * pause mid-year would otherwise send a centuries-long range.
 */
export const MIN_DAY = '1900-01-01';
const MIN_YEAR = 1900;

/** Parses a `YYYY-MM-DD` local day; null if it is not a real calendar day. */
function parseDay(value: string): { y: number; m: number; d: number } | null {
  const match = DAY.exec(value);
  if (!match) return null;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (y < MIN_YEAR) return null;
  const date = new Date(y, m - 1, d);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return { y, m, d };
}

/** `YYYY-MM-DD` of `date` in the visitor's time zone. */
export function localDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * Custom period bounds: From at 00:00 and To at 23:59:59 local time, as ISO instants.
 * A To of today is clamped to `now` floored to the minute: the backend rejects an end in the
 * future, and a whole minute lets repeated searches share its 60 s cache.
 * Null until both days are complete.
 */
export function customBounds(from: string, to: string, now: Date): { start: string; end: string } | null {
  const f = parseDay(from);
  const t = parseDay(to);
  if (!f || !t) return null;
  const start = new Date(f.y, f.m - 1, f.d, 0, 0, 0);
  const end = to === localDay(now) ? new Date(Math.floor(now.getTime() / 60_000) * 60_000) : new Date(t.y, t.m - 1, t.d, 23, 59, 59);
  return { start: start.toISOString(), end: end.toISOString() };
}

/** The backend request for the current view and filters; null while locating or a custom range is incomplete. */
export function toSearchRequest(view: View, filters: Filters, now: Date): SearchRequest | null {
  const { period, minMag, maxMag } = filters;
  let dates: { start?: string; end?: string } = {};
  if (period === 'custom') {
    const bounds = customBounds(filters.from, filters.to, now);
    if (!bounds) return null;
    dates = bounds;
  }
  if (view.kind === 'circle') {
    return { mode: 'circle', lat: view.lat, lon: view.lon, radiusKm: filters.radiusKm, period, ...dates, minMag, maxMag };
  }
  if (view.kind === 'world') return { mode: 'world', period, ...dates, minMag, maxMag };
  return null;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatDay(value: string): string {
  const day = parseDay(value);
  return day ? `${day.d} ${MONTHS[day.m - 1]} ${day.y}` : value;
}

const PERIOD_TEXT: Record<Exclude<Period, 'custom'>, string> = {
  '24h': 'in the last 24 hours',
  '7d': 'in the last 7 days',
  '30d': 'in the last 30 days',
};

/** The `{filters}` of `empty.body`, e.g. "M2.5+ within 100 km in the last 7 days". */
export function describeFilters(view: View, filters: Filters): string {
  const mag = filters.maxMag >= 10 ? `${formatMag(filters.minMag)}+` : `${formatMag(filters.minMag)}–${filters.maxMag.toFixed(1)}`;
  const where = view.kind === 'circle' ? `within ${formatCount(filters.radiusKm)} km` : 'worldwide';
  const when =
    filters.period === 'custom'
      ? `from ${formatDay(filters.from)} to ${formatDay(filters.to)}`
      : PERIOD_TEXT[filters.period];
  return `${mag} ${where} ${when}`;
}
