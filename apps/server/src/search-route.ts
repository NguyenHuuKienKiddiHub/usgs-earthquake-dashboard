import { performance } from 'node:perf_hooks';
import {
  MAX_EVENTS,
  parseSearchQuery,
  type SearchErrorBody,
  type SearchResult,
} from '@quake/shared';
import type { FastifyInstance } from 'fastify';
import { TtlCache } from './cache';
import { buildUsgsParams, paramsKey, UsgsError, type UsgsClient } from './usgs';

export const CACHE_TTL_MS = 60_000;

export interface SearchRouteOptions {
  clock: () => number;
  usgs: UsgsClient;
  cacheTtlMs?: number;
}

/** The fields of the one structured log line written per search request (R11). */
export interface SearchLogLine {
  filters: unknown;
  status: number;
  usgsTotal: number | null;
  eventsReturned: number | null;
  capped: boolean | null;
  cacheHit: boolean | null;
  usgsLatencyMs: number | null;
  totalLatencyMs: number;
  error: string | null;
}

const elapsed = (since: number) => Math.round((performance.now() - since) * 10) / 10;

export async function searchRoute(app: FastifyInstance, opts: SearchRouteOptions) {
  const cache = new TtlCache<SearchResult>(opts.cacheTtlMs ?? CACHE_TTL_MS);

  app.get('/api/earthquakes', async (request, reply) => {
    const startedAt = performance.now();
    const line: Omit<SearchLogLine, 'totalLatencyMs'> = {
      filters: request.query,
      status: 200,
      usgsTotal: null,
      eventsReturned: null,
      capped: null,
      cacheHit: null,
      usgsLatencyMs: null,
      error: null,
    };
    const finish = <T>(status: number, body: T): T => {
      line.status = status;
      request.log.info({ search: { ...line, totalLatencyMs: elapsed(startedAt) } }, 'search');
      reply.code(status);
      return body;
    };

    const parsed = parseSearchQuery(request.query, () => new Date(opts.clock()));
    if (!parsed.ok) {
      line.error = parsed.error.error;
      return finish<SearchErrorBody>(400, parsed.error);
    }
    line.filters = parsed.query;

    const params = buildUsgsParams(parsed.query, opts.clock());
    const key = paramsKey(params);
    const cached = cache.get(key, opts.clock());
    if (cached) {
      Object.assign(line, {
        cacheHit: true,
        usgsTotal: cached.total,
        eventsReturned: cached.events.length,
        capped: cached.capped,
      });
      return finish(200, cached);
    }

    line.cacheHit = false;
    const usgsStartedAt = performance.now();
    try {
      // Both requests leave together; the total and the strongest events arrive in one round trip.
      const [total, events] = await Promise.all([opts.usgs.count(params), opts.usgs.query(params)]);
      line.usgsLatencyMs = elapsed(usgsStartedAt);
      const now = opts.clock();
      const result: SearchResult = {
        events,
        total,
        fetchedAt: new Date(now).toISOString(),
        capped: total > MAX_EVENTS,
      };
      cache.set(key, result, now);
      Object.assign(line, {
        usgsTotal: total,
        eventsReturned: events.length,
        capped: result.capped,
      });
      return finish(200, result);
    } catch (err) {
      line.usgsLatencyMs = elapsed(usgsStartedAt);
      line.error = err instanceof Error ? err.message : String(err);
      const message =
        err instanceof UsgsError ? 'Live data from USGS is unavailable' : 'Search failed';
      return finish<SearchErrorBody>(err instanceof UsgsError ? 502 : 500, { error: message });
    }
  });
}
