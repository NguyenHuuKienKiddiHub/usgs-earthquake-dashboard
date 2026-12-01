import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { completeFromMag } from '../src/search-route';
import { feature, makeTestApp, mockUsgs, mswServer, USGS_TEST_BASE, type UsgsMock } from './helpers';

// 2026-12-01T10:00:00Z — exactly on a minute, so presets stay in this minute for 60 s.
const T = Date.parse('2026-12-01T10:00:00.000Z');

const CIRCLE = 'mode=circle&lat=35.68&lon=139.69&radiusKm=100&period=7d&minMag=2.5&maxMag=10';
const WORLD = 'mode=world&period=7d&minMag=2.5&maxMag=10';
const CUSTOM =
  'mode=world&period=custom&start=2026-11-01T00:00:00Z&end=2026-11-02T00:00:00Z&minMag=2.5&maxMag=10';

beforeAll(() => mswServer.listen({ onUnhandledRequest: 'error' }));
afterEach(() => mswServer.resetHandlers());
afterAll(() => mswServer.close());

const searchLines = (lines: Record<string, unknown>[]) =>
  lines.filter((l) => l.msg === 'search').map((l) => l.search as Record<string, unknown>);

/** C5: every USGS request carries both magnitude params. */
function expectMagnitudeOnEveryRequest(mock: UsgsMock) {
  expect(mock.requests.length).toBeGreaterThan(0);
  for (const url of mock.requests) {
    expect(url.searchParams.get('minmagnitude')).not.toBeNull();
    expect(url.searchParams.get('maxmagnitude')).not.toBeNull();
  }
}

describe('GET /api/earthquakes — valid searches', () => {
  it('answers a circle search with events, total, fetchedAt and capped', async () => {
    const usgs = mockUsgs({ count: 2 });
    const { app } = makeTestApp(T);
    const res = await app.inject(`/api/earthquakes?${CIRCLE}`);

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      events: [
        expect.objectContaining({ id: 'a', mag: 4.1 }),
        expect.objectContaining({ id: 'b', mag: 2.7 }),
      ],
      total: 2,
      fetchedAt: '2026-12-01T10:00:00.000Z',
      capped: false,
      completeFromMag: null,
    });

    const count = usgs.requests.find((u) => u.pathname.endsWith('/count'));
    const query = usgs.requests.find((u) => u.pathname.endsWith('/query'));
    expect(usgs.requests).toHaveLength(2);
    for (const url of [count!, query!]) {
      expect(Object.fromEntries(url.searchParams)).toMatchObject({
        format: 'geojson',
        latitude: '35.68',
        longitude: '139.69',
        maxradiuskm: '100',
        starttime: '2026-11-24T10:00:00',
        endtime: '2026-12-01T10:00:00',
        minmagnitude: '2.5',
        maxmagnitude: '10',
      });
    }
    expect(query!.searchParams.get('orderby')).toBe('magnitude');
    expect(query!.searchParams.get('limit')).toBe('20000');
    expect(count!.searchParams.get('limit')).toBeNull();
    expectMagnitudeOnEveryRequest(usgs);
  });

  it('sends a worldwide search without latitude, longitude or maxradiuskm', async () => {
    const usgs = mockUsgs();
    const { app } = makeTestApp(T);
    const res = await app.inject(`/api/earthquakes?${WORLD}`);

    expect(res.statusCode).toBe(200);
    expect(usgs.requests).toHaveLength(2);
    for (const url of usgs.requests) {
      expect(url.searchParams.has('latitude')).toBe(false);
      expect(url.searchParams.has('longitude')).toBe(false);
      expect(url.searchParams.has('maxradiuskm')).toBe(false);
    }
    expectMagnitudeOnEveryRequest(usgs);
  });

  it('starts /count and /query together, not one after the other', async () => {
    const entered = new Set<string>();
    let releaseBoth!: () => void;
    const bothEntered = new Promise<void>((resolve) => (releaseBoth = resolve));
    const usgs = mockUsgs({
      gate: async (kind) => {
        entered.add(kind);
        if (entered.size === 2) releaseBoth();
        // Sequential requests would never see the second handler start: fail after 1 s.
        await Promise.race([
          bothEntered,
          new Promise((_, reject) => setTimeout(() => reject(new Error('not parallel')), 1000)),
        ]);
      },
    });
    const { app } = makeTestApp(T);
    const res = await app.inject(`/api/earthquakes?${CIRCLE}`);

    expect(res.statusCode).toBe(200);
    expect(entered).toEqual(new Set(['count', 'query']));
    expect(usgs.requests).toHaveLength(2);
  });

  it.each([
    [20_001, true, 5.2],
    [20_000, false, null],
  ])('sets capped from the USGS total (%i → %s, complete from %s), events as returned', async (count, capped, from) => {
    mockUsgs({ count, features: [feature('x', 6.2), feature('y', 5.1)] });
    const { app } = makeTestApp(T);
    const body = (await app.inject(`/api/earthquakes?${WORLD}`)).json();
    expect(body.capped).toBe(capped);
    expect(body.total).toBe(count);
    expect(body.completeFromMag).toBe(from);
    expect(body.events.map((e: { id: string }) => e.id)).toEqual(['x', 'y']);
  });

  it('a capped result names the next 0.1 step above the weakest returned event', async () => {
    mockUsgs({ count: 142_264, features: [feature('x', 7.8), feature('y', 4.0), feature('z', 3.1)] });
    const { app, lines } = makeTestApp(T);
    const body = (await app.inject(`/api/earthquakes?${WORLD}`)).json();
    expect(body).toMatchObject({ capped: true, total: 142_264, completeFromMag: 3.2 });
    expect(searchLines(lines)[0]).toMatchObject({ capped: true, usgsTotal: 142_264, eventsReturned: 3 });
  });

  it('slims each event to the fields the map and popup need', async () => {
    mockUsgs({
      features: [
        feature('us1', 4.1, { lon: 140.1, lat: 35.1, depth: 12.3, time: 1_796_000_000_000, place: '15 km SW of Kamogawa, Japan' }),
        feature('nomag', null),
      ],
    });
    const { app } = makeTestApp(T);
    const body = (await app.inject(`/api/earthquakes?${CIRCLE}`)).json();
    expect(body.events).toEqual([
      {
        id: 'us1',
        mag: 4.1,
        time: 1_796_000_000_000,
        depthKm: 12.3,
        place: '15 km SW of Kamogawa, Japan',
        lat: 35.1,
        lon: 140.1,
        url: 'https://earthquake.usgs.gov/earthquakes/eventpage/us1',
      },
    ]);
  });
});

describe('GET /api/earthquakes — rejected filters', () => {
  const now = '2026-12-01T10:00:00Z';
  const cases: [string, string, string, string?][] = [
    ['radius below 10 km', 'mode=circle&lat=1&lon=2&radiusKm=5&period=7d&minMag=2.5&maxMag=10', 'radiusKm'],
    ['radius above 1,000 km', 'mode=circle&lat=1&lon=2&radiusKm=1001&period=7d&minMag=2.5&maxMag=10', 'radiusKm'],
    ['min magnitude below −1', 'mode=world&period=7d&minMag=-1.1&maxMag=10', 'minMag'],
    ['max magnitude above 10', 'mode=world&period=7d&minMag=2.5&maxMag=10.1', 'maxMag'],
    ['min above max', 'mode=world&period=7d&minMag=5&maxMag=3', 'minMag', 'Minimum magnitude must not be above maximum'],
    ['start equal to end', `mode=world&period=custom&start=${now}&end=${now}&minMag=2.5&maxMag=10`, 'start', 'Start date must be before end date'],
    ['start after end', 'mode=world&period=custom&start=2026-11-03T00:00:00Z&end=2026-11-02T00:00:00Z&minMag=2.5&maxMag=10', 'start', 'Start date must be before end date'],
    ['end in the future', 'mode=world&period=custom&start=2026-11-03T00:00:00Z&end=2026-12-01T10:00:01Z&minMag=2.5&maxMag=10', 'end', 'End date cannot be in the future'],
    ['mode missing', 'period=7d&minMag=2.5&maxMag=10', 'mode'],
    ['mode unknown', 'mode=box&period=7d&minMag=2.5&maxMag=10', 'mode'],
    ['circle without lat', 'mode=circle&lon=2&radiusKm=100&period=7d&minMag=2.5&maxMag=10', 'lat'],
    ['circle without lon', 'mode=circle&lat=1&radiusKm=100&period=7d&minMag=2.5&maxMag=10', 'lon'],
    ['circle without radius', 'mode=circle&lat=1&lon=2&period=7d&minMag=2.5&maxMag=10', 'radiusKm'],
    ['world with a point', 'mode=world&lat=1&lon=2&period=7d&minMag=2.5&maxMag=10', 'lat'],
    ['world with a radius', 'mode=world&radiusKm=100&period=7d&minMag=2.5&maxMag=10', 'radiusKm'],
    ['non-numeric magnitude', 'mode=world&period=7d&minMag=abc&maxMag=10', 'minMag'],
    ['empty magnitude', 'mode=world&period=7d&minMag=&maxMag=10', 'minMag'],
    ['missing magnitude', 'mode=world&period=7d&minMag=2.5', 'maxMag'],
    ['non-numeric latitude', 'mode=circle&lat=north&lon=2&radiusKm=100&period=7d&minMag=2.5&maxMag=10', 'lat'],
    ['missing period', 'mode=world&minMag=2.5&maxMag=10', 'period'],
    ['unknown period', 'mode=world&period=1y&minMag=2.5&maxMag=10', 'period'],
    ['malformed start', 'mode=world&period=custom&start=yesterday&end=2026-11-02T00:00:00Z&minMag=2.5&maxMag=10', 'start'],
    ['custom without end', 'mode=world&period=custom&start=2026-11-01T00:00:00Z&minMag=2.5&maxMag=10', 'end'],
  ];

  it.each(cases)('rejects %s with 400 and calls no USGS endpoint', async (_name, qs, field, message) => {
    const usgs = mockUsgs();
    const { app, lines } = makeTestApp(T);
    const res = await app.inject(`/api/earthquakes?${qs}`);

    expect(res.statusCode).toBe(400);
    const body = res.json();
    expect(body.field).toBe(field);
    expect(typeof body.error).toBe('string');
    if (message) expect(body.error).toBe(message);
    expect(usgs.requests).toHaveLength(0);
    expect(searchLines(lines)).toHaveLength(1);
  });
});

describe('GET /api/earthquakes — cache', () => {
  it('serves a preset search within the same rounded minute from cache with the original fetchedAt', async () => {
    const usgs = mockUsgs();
    const { app, clock } = makeTestApp(T);
    const first = (await app.inject(`/api/earthquakes?${CIRCLE}`)).json();
    clock.now = T + 59_000;
    const second = (await app.inject(`/api/earthquakes?${CIRCLE}`)).json();

    expect(second).toEqual(first);
    expect(second.fetchedAt).toBe('2026-12-01T10:00:00.000Z');
    expect(usgs.requests).toHaveLength(2);
  });

  it('goes back to USGS at T + 60 s with a new fetchedAt', async () => {
    const usgs = mockUsgs();
    const { app, clock } = makeTestApp(T);
    await app.inject(`/api/earthquakes?${CUSTOM}`);
    clock.now = T + 59_999;
    const cached = (await app.inject(`/api/earthquakes?${CUSTOM}`)).json();
    expect(cached.fetchedAt).toBe('2026-12-01T10:00:00.000Z');
    expect(usgs.requests).toHaveLength(2);

    clock.now = T + 60_000;
    const fresh = (await app.inject(`/api/earthquakes?${CUSTOM}`)).json();
    expect(fresh.fetchedAt).toBe('2026-12-01T10:01:00.000Z');
    expect(usgs.requests).toHaveLength(4);
  });

  it('shares an entry between equivalent queries written differently', async () => {
    const usgs = mockUsgs();
    const { app } = makeTestApp(T);
    await app.inject(`/api/earthquakes?${WORLD}`);
    await app.inject('/api/earthquakes?maxMag=10.0&minMag=2.50&period=7d&mode=world');
    expect(usgs.requests).toHaveLength(2);
  });
});

describe('GET /api/earthquakes — USGS errors', () => {
  it('answers 502 when USGS answers non-2xx and still logs one line', async () => {
    mockUsgs({ status: 503 });
    const { app, lines } = makeTestApp(T);
    const res = await app.inject(`/api/earthquakes?${WORLD}`);

    expect(res.statusCode).toBe(502);
    expect(res.json()).toEqual({ error: 'Live data from USGS is unavailable' });
    const [line] = searchLines(lines);
    expect(searchLines(lines)).toHaveLength(1);
    expect(line).toMatchObject({ status: 502, cacheHit: false, usgsTotal: null, eventsReturned: null });
    expect(typeof line!.usgsLatencyMs).toBe('number');
  });

  it('answers 502 when USGS cannot be reached at all', async () => {
    mswServer.use(
      http.get(`${USGS_TEST_BASE}/count`, () => HttpResponse.error()),
      http.get(`${USGS_TEST_BASE}/query`, () => HttpResponse.error()),
    );
    const { app, lines } = makeTestApp(T);
    const res = await app.inject(`/api/earthquakes?${WORLD}`);
    expect(res.statusCode).toBe(502);
    expect(res.json()).toEqual({ error: 'Live data from USGS is unavailable' });
    expect(searchLines(lines)).toHaveLength(1);
  });

  it('answers 504 when USGS does not answer in time, aborts both requests, logs one line and caches nothing', async () => {
    const aborted: string[] = [];
    let release!: () => void;
    const never = new Promise<void>((resolve) => (release = resolve));
    const hang = (kind: string) => async ({ request }: { request: Request }) => {
      request.signal.addEventListener('abort', () => aborted.push(kind));
      await never;
      return HttpResponse.json({});
    };
    mswServer.use(
      http.get(`${USGS_TEST_BASE}/count`, hang('count')),
      http.get(`${USGS_TEST_BASE}/query`, hang('query')),
    );
    const { app, lines } = makeTestApp(T, { usgsTimeoutMs: 200 });
    const res = await app.inject(`/api/earthquakes?${WORLD}`);
    release();

    expect(res.statusCode).toBe(504);
    expect(res.json()).toEqual({ error: 'Live data from USGS did not answer in time' });
    expect(new Set(aborted)).toEqual(new Set(['count', 'query']));
    const logged = searchLines(lines);
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ status: 504, cacheHit: false, usgsTotal: null, eventsReturned: null });
    expect(logged[0]!.error).toMatch(/no answer within 200 ms/);

    // Nothing was cached: the same search goes to USGS again.
    mswServer.resetHandlers();
    const ok = mockUsgs();
    expect((await app.inject(`/api/earthquakes?${WORLD}`)).statusCode).toBe(200);
    expect(ok.requests).toHaveLength(2);
  });

  it('when one request fails, the other is aborted instead of left running', async () => {
    let queryAborted = false;
    let release!: () => void;
    const never = new Promise<void>((resolve) => (release = resolve));
    let queryEntered!: () => void;
    const entered = new Promise<void>((resolve) => (queryEntered = resolve));
    mswServer.use(
      // /count fails only once /query is running, so the abort has something to cancel.
      http.get(`${USGS_TEST_BASE}/count`, async () => {
        await entered;
        return HttpResponse.text('Server Error', { status: 500 });
      }),
      http.get(`${USGS_TEST_BASE}/query`, async ({ request }) => {
        request.signal.addEventListener('abort', () => (queryAborted = true));
        queryEntered();
        await never;
        return HttpResponse.json({});
      }),
    );
    const { app } = makeTestApp(T);
    const res = await app.inject(`/api/earthquakes?${WORLD}`);
    release();
    expect(res.statusCode).toBe(502);
    expect(queryAborted).toBe(true);
  });

  it('does not cache a failed answer', async () => {
    const failing = mockUsgs({ status: 500 });
    const { app } = makeTestApp(T);
    expect((await app.inject(`/api/earthquakes?${WORLD}`)).statusCode).toBe(502);
    mswServer.resetHandlers();
    const ok = mockUsgs();
    expect((await app.inject(`/api/earthquakes?${WORLD}`)).statusCode).toBe(200);
    expect(failing.requests).toHaveLength(2);
    expect(ok.requests).toHaveLength(2);
  });
});

describe('GET /api/earthquakes — log line (R11)', () => {
  const FIELDS = [
    'filters',
    'status',
    'usgsTotal',
    'eventsReturned',
    'capped',
    'cacheHit',
    'usgsLatencyMs',
    'totalLatencyMs',
    'error',
  ];

  it('writes exactly one line per request: fresh, cached and rejected', async () => {
    mockUsgs({ count: 2 });
    const { app, lines } = makeTestApp(T);

    await app.inject(`/api/earthquakes?${CIRCLE}`);
    expect(lines).toHaveLength(1);
    expect(Object.keys(lines[0]!.search as object).sort()).toEqual([...FIELDS].sort());
    expect(lines[0]!.search).toMatchObject({
      filters: { mode: 'circle', lat: 35.68, lon: 139.69, radiusKm: 100, period: '7d', minMag: 2.5, maxMag: 10 },
      status: 200,
      usgsTotal: 2,
      eventsReturned: 2,
      capped: false,
      cacheHit: false,
      error: null,
    });
    expect(typeof (lines[0]!.search as { usgsLatencyMs: unknown }).usgsLatencyMs).toBe('number');
    expect(typeof (lines[0]!.search as { totalLatencyMs: unknown }).totalLatencyMs).toBe('number');

    await app.inject(`/api/earthquakes?${CIRCLE}`);
    expect(lines).toHaveLength(2);
    expect(lines[1]!.search).toMatchObject({
      status: 200,
      usgsTotal: 2,
      eventsReturned: 2,
      capped: false,
      cacheHit: true,
      usgsLatencyMs: null,
    });

    await app.inject('/api/earthquakes?mode=world&period=7d&minMag=5&maxMag=3');
    expect(lines).toHaveLength(3);
    expect(lines[2]!.search).toMatchObject({
      filters: { mode: 'world', period: '7d', minMag: '5', maxMag: '3' },
      status: 400,
      usgsTotal: null,
      eventsReturned: null,
      capped: null,
      cacheHit: null,
      usgsLatencyMs: null,
      error: 'Minimum magnitude must not be above maximum',
    });
  });
});

describe('completeFromMag', () => {
  const ev = (mag: number) => ({ id: String(mag), mag, time: 0, depthKm: 0, place: null, lat: 0, lon: 0, url: '' });

  it.each([
    [3.1, 3.2],
    [3.14, 3.2],
    [3.0, 3.1],
    [2.99, 3.0],
    [-0.55, -0.5],
    [-1, -0.9],
    [10, 10],
  ])('weakest M%s → complete from M%s', (weakest, expected) => {
    expect(completeFromMag([ev(Math.max(6, weakest)), ev(weakest)])).toBe(expected);
  });

  it('uses the weakest event even if the list is not sorted', () => {
    expect(completeFromMag([ev(3.1), ev(6), ev(4)])).toBe(3.2);
  });

  it('is null without events', () => {
    expect(completeFromMag([])).toBeNull();
  });
});
