import type { SearchResult, SlimEvent } from '@quake/shared';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

/** Mocks our own backend; the web app never talks to anything else. */
export const apiServer = setupServer();

export const sampleEvents: SlimEvent[] = [
  {
    id: 'us1',
    mag: 4.1,
    time: Date.UTC(2026, 10, 29, 16, 12),
    depthKm: 10,
    place: '15 km SW of Kamogawa, Japan',
    lat: 35.05,
    lon: 140.0,
    url: 'https://earthquake.usgs.gov/earthquakes/eventpage/us1',
  },
  {
    id: 'us2',
    mag: 2.7,
    time: Date.UTC(2026, 10, 30, 1, 2),
    depthKm: 35.4,
    place: 'near Choshi, Japan',
    lat: 35.7,
    lon: 140.8,
    url: 'https://earthquake.usgs.gov/earthquakes/eventpage/us2',
  },
];

/** Records each /api/earthquakes request URL and answers with `result`. */
export function mockSearch(
  result: Partial<SearchResult> = {},
  opts: { delay?: Promise<void> } = {},
): URL[] {
  const requests: URL[] = [];
  apiServer.use(
    http.get('*/api/earthquakes', async ({ request }) => {
      requests.push(new URL(request.url));
      if (opts.delay) await opts.delay;
      return HttpResponse.json({
        events: sampleEvents,
        total: sampleEvents.length,
        fetchedAt: '2026-12-01T14:04:10.000Z',
        capped: false,
        completeFromMag: null,
        ...result,
      });
    }),
  );
  return requests;
}
