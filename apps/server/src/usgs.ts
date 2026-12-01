import { MAX_EVENTS, type SearchQuery, type SlimEvent } from '@quake/shared';
import { z } from 'zod';

export const USGS_BASE_URL = 'https://earthquake.usgs.gov/fdsnws/event/1';

const PERIOD_HOURS = { '24h': 24, '7d': 24 * 7, '30d': 24 * 30 } as const;
const MINUTE_MS = 60_000;

/**
 * Turns the period into absolute times. Relative presets end at "now" rounded down to the
 * minute, so identical searches within the same minute build identical USGS params (cache key).
 */
export function resolveTimes(query: SearchQuery, nowMs: number): { start: Date; end: Date } {
  if (query.period === 'custom') {
    // The schema guarantees both are present for a custom period.
    return { start: new Date(query.start as string), end: new Date(query.end as string) };
  }
  const end = Math.floor(nowMs / MINUTE_MS) * MINUTE_MS;
  return { start: new Date(end - PERIOD_HOURS[query.period] * 60 * MINUTE_MS), end: new Date(end) };
}

/** USGS reads date-times without a zone as UTC. */
function usgsTime(date: Date): string {
  return date.toISOString().slice(0, 19);
}

/**
 * The filter params shared by `/count` and `/query`. Always carries the magnitude range, so
 * events with no magnitude never appear (C5).
 */
export function buildUsgsParams(query: SearchQuery, nowMs: number): Record<string, string> {
  const { start, end } = resolveTimes(query, nowMs);
  const params: Record<string, string> = {
    format: 'geojson',
    starttime: usgsTime(start),
    endtime: usgsTime(end),
    minmagnitude: String(query.minMag),
    maxmagnitude: String(query.maxMag),
  };
  if (query.mode === 'circle') {
    params.latitude = String(query.lat);
    params.longitude = String(query.lon);
    params.maxradiuskm = String(query.radiusKm);
  }
  return params;
}

/** Stable string for a param set: sorted keys, so it doubles as the cache key. */
export function paramsKey(params: Record<string, string>): string {
  return new URLSearchParams(Object.entries(params).sort(([a], [b]) => a.localeCompare(b))).toString();
}

export class UsgsError extends Error {
  override name = 'UsgsError';
}

const countSchema = z.object({ count: z.number().int().nonnegative() });

const featureSchema = z.object({
  id: z.string(),
  properties: z.object({
    mag: z.number().nullable(),
    place: z.string().nullable(),
    time: z.number(),
    url: z.string(),
  }),
  geometry: z.object({ coordinates: z.array(z.number()).min(3) }),
});

const collectionSchema = z.object({ features: z.array(featureSchema) });

async function getJson(url: string): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, { headers: { accept: 'application/json' } });
  } catch (err) {
    throw new UsgsError(`USGS request failed: ${(err as Error).message}`);
  }
  if (!res.ok) throw new UsgsError(`USGS answered ${res.status}`);
  try {
    return await res.json();
  } catch {
    throw new UsgsError('USGS answered with invalid JSON');
  }
}

function parse<T>(schema: z.ZodType<T>, data: unknown, what: string): T {
  const result = schema.safeParse(data);
  if (!result.success) throw new UsgsError(`Unexpected USGS ${what} response`);
  return result.data;
}

export function toSlimEvent(feature: z.infer<typeof featureSchema>): SlimEvent | null {
  const { mag, place, time, url } = feature.properties;
  const [lon, lat, depthKm] = feature.geometry.coordinates as [number, number, number];
  if (mag === null) return null;
  return { id: feature.id, mag, time, depthKm, place, lat, lon, url };
}

export function createUsgsClient(baseUrl: string = USGS_BASE_URL) {
  const url = (path: string, params: Record<string, string>) =>
    `${baseUrl}/${path}?${new URLSearchParams(params).toString()}`;

  return {
    async count(params: Record<string, string>): Promise<number> {
      return parse(countSchema, await getJson(url('count', params)), 'count').count;
    },
    /** The strongest events first, at most MAX_EVENTS. */
    async query(params: Record<string, string>): Promise<SlimEvent[]> {
      const data = await getJson(
        url('query', { ...params, orderby: 'magnitude', limit: String(MAX_EVENTS) }),
      );
      return parse(collectionSchema, data, 'query')
        .features.map(toSlimEvent)
        .filter((e): e is SlimEvent => e !== null);
    },
  };
}

export type UsgsClient = ReturnType<typeof createUsgsClient>;
