import { http, HttpResponse, type JsonBodyType } from 'msw';
import { setupServer } from 'msw/node';
import pino from 'pino';
import { buildApp } from '../src/app';

/** Fake base URL: tests can never reach the real USGS API. */
export const USGS_TEST_BASE = 'https://usgs.test/fdsnws/event/1';

export const mswServer = setupServer();

export function feature(
  id: string,
  mag: number | null,
  opts: { time?: number; lon?: number; lat?: number; depth?: number; place?: string | null } = {},
) {
  return {
    type: 'Feature',
    id,
    properties: {
      mag,
      place: opts.place === undefined ? `Place ${id}` : opts.place,
      time: opts.time ?? Date.UTC(2026, 10, 30, 12),
      updated: 0,
      url: `https://earthquake.usgs.gov/earthquakes/eventpage/${id}`,
      detail: 'ignored',
      felt: null,
      sig: 100,
      magType: 'ml',
      type: 'earthquake',
      title: `M ${mag} - somewhere`,
    },
    geometry: { type: 'Point', coordinates: [opts.lon ?? 139.7, opts.lat ?? 35.7, opts.depth ?? 10] },
  };
}

export interface UsgsMock {
  /** Every URL USGS received, in order. */
  requests: URL[];
}

/** Installs `/count` and `/query` handlers that answer with the given total and features. */
export function mockUsgs(
  opts: {
    count?: number;
    features?: unknown[];
    status?: number;
    /** Runs inside each handler before it answers (used to prove parallelism). */
    gate?: (kind: 'count' | 'query') => Promise<void>;
  } = {},
): UsgsMock {
  const mock: UsgsMock = { requests: [] };
  const respond = async (kind: 'count' | 'query', request: Request, body: JsonBodyType) => {
    mock.requests.push(new URL(request.url));
    if (opts.gate) await opts.gate(kind);
    if (opts.status && opts.status >= 400) {
      return HttpResponse.text('Bad Request', { status: opts.status });
    }
    return HttpResponse.json(body);
  };
  mswServer.use(
    http.get(`${USGS_TEST_BASE}/count`, ({ request }) =>
      respond('count', request, { count: opts.count ?? 2, maxAllowed: 20000 }),
    ),
    http.get(`${USGS_TEST_BASE}/query`, ({ request }) =>
      respond('query', request, {
        type: 'FeatureCollection',
        metadata: {},
        features: (opts.features ?? [feature('a', 4.1), feature('b', 2.7)]) as JsonBodyType[],
      }),
    ),
  );
  return mock;
}

export interface TestApp {
  app: ReturnType<typeof buildApp>;
  /** Parsed JSON log lines written by the app. */
  lines: Record<string, unknown>[];
  /** Current fake time in ms; tests move it. */
  clock: { now: number };
}

export function makeTestApp(startMs: number, opts: { usgsTimeoutMs?: number } = {}): TestApp {
  const lines: Record<string, unknown>[] = [];
  const logger = pino({ level: 'info' }, { write: (msg: string) => void lines.push(JSON.parse(msg)) });
  const clock = { now: startMs };
  const app = buildApp({ clock: () => clock.now, usgsBaseUrl: USGS_TEST_BASE, logger, ...opts });
  return { app, lines, clock };
}
