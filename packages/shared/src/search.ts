import { z } from 'zod';

/** Search contract shared by the backend (validation) and the web app (types, story 2 validation). */

export const RADIUS_MIN_KM = 10;
export const RADIUS_MAX_KM = 1000;
export const MAG_MIN = -1;
export const MAG_MAX = 10;
/** USGS returns at most this many events per query; more than this means the result is capped. */
export const MAX_EVENTS = 20000;

export const PERIODS = ['24h', '7d', '30d', 'custom'] as const;
export type Period = (typeof PERIODS)[number];

/** Messages the UI shows verbatim. The two date texts are fixed by the PRD Rules table. */
export const SEARCH_MESSAGES = {
  mode: 'Search mode must be "circle" or "world"',
  lat: 'Latitude must be a number between −90 and 90',
  lon: 'Longitude must be a number between −180 and 180',
  radius: 'Radius must be between 10 and 1,000 km',
  worldPoint: 'A worldwide search cannot have a search point',
  worldRadius: 'A worldwide search cannot have a radius',
  period: 'Time period must be 24h, 7d, 30d or custom',
  magnitude: 'Magnitude must be between −1 and 10',
  magOrder: 'Minimum magnitude must not be above maximum',
  dateFormat: 'Date must be an ISO 8601 date-time with a time zone',
  startRequired: 'Start date is required for a custom period',
  endRequired: 'End date is required for a custom period',
  datesOnlyCustom: 'Start and end dates apply only to a custom period',
  startBeforeEnd: 'Start date must be before end date',
  endInFuture: 'End date cannot be in the future',
} as const;

const NUMERIC = /^[+-]?(\d+(\.\d*)?|\.\d+)$/;

/** Accepts a number, or a numeric string from a query string; anything else fails with `message`. */
function numberField(message: string, min: number, max: number) {
  return z.preprocess(
    (value) => (typeof value === 'string' && NUMERIC.test(value.trim()) ? Number(value) : value),
    z.number({ error: message }).min(min, { error: message }).max(max, { error: message }),
  );
}

const dateField = z.iso.datetime({ offset: true, error: SEARCH_MESSAGES.dateFormat });
const magField = numberField(SEARCH_MESSAGES.magnitude, MAG_MIN, MAG_MAX);

const common = {
  period: z.enum(PERIODS, { error: SEARCH_MESSAGES.period }),
  start: dateField.optional(),
  end: dateField.optional(),
  minMag: magField,
  maxMag: magField,
};

const circleSchema = z.object({
  mode: z.literal('circle'),
  lat: numberField(SEARCH_MESSAGES.lat, -90, 90),
  lon: numberField(SEARCH_MESSAGES.lon, -180, 180),
  radiusKm: numberField(SEARCH_MESSAGES.radius, RADIUS_MIN_KM, RADIUS_MAX_KM),
  ...common,
});

const worldSchema = z.object({
  mode: z.literal('world'),
  lat: z.undefined({ error: SEARCH_MESSAGES.worldPoint }).optional(),
  lon: z.undefined({ error: SEARCH_MESSAGES.worldPoint }).optional(),
  radiusKm: z.undefined({ error: SEARCH_MESSAGES.worldRadius }).optional(),
  ...common,
});

/**
 * Builds the search schema. `now` is injected so the "end in the future" rule is testable;
 * "in the future" means strictly after now.
 */
export function makeSearchQuerySchema(now: () => Date = () => new Date()) {
  return z
    .discriminatedUnion('mode', [circleSchema, worldSchema], { error: SEARCH_MESSAGES.mode })
    .superRefine((q, ctx) => {
      if (q.minMag > q.maxMag) {
        ctx.addIssue({ code: 'custom', path: ['minMag'], message: SEARCH_MESSAGES.magOrder });
      }
      if (q.period !== 'custom') {
        if (q.start !== undefined || q.end !== undefined) {
          ctx.addIssue({
            code: 'custom',
            path: [q.start !== undefined ? 'start' : 'end'],
            message: SEARCH_MESSAGES.datesOnlyCustom,
          });
        }
        return;
      }
      if (q.start === undefined) {
        ctx.addIssue({ code: 'custom', path: ['start'], message: SEARCH_MESSAGES.startRequired });
        return;
      }
      if (q.end === undefined) {
        ctx.addIssue({ code: 'custom', path: ['end'], message: SEARCH_MESSAGES.endRequired });
        return;
      }
      const start = Date.parse(q.start);
      const end = Date.parse(q.end);
      if (start >= end) {
        ctx.addIssue({ code: 'custom', path: ['start'], message: SEARCH_MESSAGES.startBeforeEnd });
      } else if (end > now().getTime()) {
        ctx.addIssue({ code: 'custom', path: ['end'], message: SEARCH_MESSAGES.endInFuture });
      }
    });
}

export const searchQuerySchema = makeSearchQuerySchema();

export type SearchQuery = z.output<typeof searchQuerySchema>;
export type CircleSearchQuery = Extract<SearchQuery, { mode: 'circle' }>;
export type WorldSearchQuery = Extract<SearchQuery, { mode: 'world' }>;

/** Error body of a rejected search: `field` names the query field the message belongs to. */
export interface SearchErrorBody {
  error: string;
  field?: string;
}

export type ParseSearchResult =
  | { ok: true; query: SearchQuery }
  | { ok: false; error: Required<SearchErrorBody> };

/** Validates raw input (e.g. a parsed query string) and returns the first problem with its field. */
export function parseSearchQuery(raw: unknown, now: () => Date = () => new Date()): ParseSearchResult {
  const result = makeSearchQuerySchema(now).safeParse(raw);
  if (result.success) return { ok: true, query: result.data };
  const issue = result.error.issues[0];
  const field = issue?.path[0];
  return {
    ok: false,
    error: {
      error: issue?.message ?? 'Invalid search',
      field: typeof field === 'string' ? field : 'mode',
    },
  };
}

/** One earthquake, slimmed to what the map and the popup need. */
export interface SlimEvent {
  id: string;
  mag: number;
  /** Origin time, milliseconds since the epoch (UTC). */
  time: number;
  depthKm: number;
  place: string | null;
  lat: number;
  lon: number;
  /** USGS event page. */
  url: string;
}

export interface SearchResult {
  /** Strongest first, at most MAX_EVENTS. */
  events: SlimEvent[];
  /** USGS total for the filters (may exceed MAX_EVENTS). */
  total: number;
  /** ISO time when both USGS answers arrived; unchanged when served from cache. */
  fetchedAt: string;
  /** True exactly when total > MAX_EVENTS. */
  capped: boolean;
  /**
   * When capped: the lowest magnitude (one decimal) from which the shown events are complete, so a
   * search with this minimum has at most MAX_EVENTS matches. Null when not capped.
   */
  completeFromMag: number | null;
}
