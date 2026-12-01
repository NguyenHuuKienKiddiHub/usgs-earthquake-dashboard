import type { Period, SearchErrorBody, SearchResult } from '@quake/shared';

/** `start` and `end` (ISO instants) go with a custom period only. */
interface TimeAndMagnitude {
  period: Period;
  start?: string;
  end?: string;
  minMag: number;
  maxMag: number;
}

export type SearchRequest =
  | ({ mode: 'circle'; lat: number; lon: number; radiusKm: number } & TimeAndMagnitude)
  | ({ mode: 'world' } & TimeAndMagnitude);

export class ApiError extends Error {
  override name = 'ApiError';
  constructor(
    readonly status: number,
    readonly body: SearchErrorBody | null,
  ) {
    super(body?.error ?? `Search failed with status ${status}`);
  }
}

/** Our backend's search URL. Same origin only: the browser never calls USGS (C1). */
export function searchUrl(req: SearchRequest): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(req)) if (value !== undefined) params.set(key, String(value));
  return new URL(`/api/earthquakes?${params.toString()}`, window.location.origin).toString();
}

export async function fetchEarthquakes(req: SearchRequest, signal?: AbortSignal): Promise<SearchResult> {
  const res = await fetch(searchUrl(req), { headers: { accept: 'application/json' }, signal });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as SearchErrorBody | null;
    throw new ApiError(res.status, body);
  }
  return (await res.json()) as SearchResult;
}
