import { parseSearchQuery, type SlimEvent } from '@quake/shared';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { apiServer, mockSearch, sampleEvents } from '../test/msw';
import { App, LOCATION_TIMEOUT_MS } from './App';
import { localDay } from './filters';
import type { MapViewProps } from './components/MapView';

// Leaflet needs a real layout and canvas; App tests replace the map with a probe that exposes its props.
vi.mock('./components/MapView', () => ({
  MapView: (props: MapViewProps) => (
    <div
      data-testid="map"
      data-area={props.area ? JSON.stringify(props.area) : 'none'}
      data-loading={String(props.loading)}
      data-selected={props.selectedId ?? ''}
      data-mine={String(props.pointIsMine)}
    >
      <button type="button" onClick={() => props.onMapClick(10.123456, 106.654321)}>
        click map
      </button>
      {props.events.map((e) => (
        <button key={e.id} type="button" onClick={() => props.onSelect(e.id)}>
          marker {e.id}
        </button>
      ))}
    </div>
  ),
}));

type Success = PositionCallback;
type Failure = PositionErrorCallback;

/** A controllable navigator.geolocation: tests decide when and how each request answers. */
function stubGeolocation() {
  const calls: { success: Success; failure: Failure; options?: PositionOptions }[] = [];
  const getCurrentPosition = vi.fn((success: Success, failure?: Failure | null, options?: PositionOptions) => {
    calls.push({ success, failure: failure ?? (() => {}), options });
  });
  vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } });
  return {
    calls,
    getCurrentPosition,
    allow(lat: number, lon: number, i = calls.length - 1) {
      act(() =>
        calls[i]!.success({ coords: { latitude: lat, longitude: lon }, timestamp: Date.now() } as GeolocationPosition),
      );
    },
    fail(code: 1 | 2 | 3, i = calls.length - 1) {
      act(() =>
        calls[i]!.failure({ code, message: 'nope', PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 } as GeolocationPositionError),
      );
    },
  };
}

const status = () => screen.getByText((_, el) => el?.classList.contains('status') ?? false);
const title = () => screen.getByRole('heading', { level: 1 });

beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query }));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('App — asking for location (criterion 2)', () => {
  it('asks for the position on open with a 5 s timeout and shows the locating state, no search yet', () => {
    const requests = mockSearch();
    const geo = stubGeolocation();
    render(<App />);

    expect(geo.getCurrentPosition).toHaveBeenCalledOnce();
    expect(geo.calls[0]!.options).toEqual({ timeout: LOCATION_TIMEOUT_MS });
    expect(LOCATION_TIMEOUT_MS).toBe(5000);
    expect(screen.getByRole('heading', { name: 'Find earthquakes near you' })).toBeInTheDocument();
    expect(
      screen.getByText('Allow location so we can centre the map on you. Your position is only used as the search point.'),
    ).toBeInTheDocument();
    expect(status()).toHaveTextContent('Waiting for your location…');
    expect(status()).toHaveAttribute('aria-live', 'polite');
    expect(screen.getByTestId('map')).toHaveAttribute('data-area', 'none');
    expect(screen.queryByRole('button', { name: /marker/ })).not.toBeInTheDocument();
    expect(screen.getByTestId('loading-bar')).toHaveClass('on');
    expect(requests).toHaveLength(0);
  });
});

describe('App — location allowed (criterion 3)', () => {
  it('searches a 100 km circle around the position with the default filters', async () => {
    let release!: () => void;
    const requests = mockSearch({}, { delay: new Promise<void>((r) => (release = r)) });
    const geo = stubGeolocation();
    render(<App />);
    geo.allow(35.681236, 139.767125);

    // Loading shows from the first moment of the request.
    expect(status()).toHaveTextContent('Updating…');
    expect(screen.getByTestId('loading-bar')).toHaveClass('on');
    expect(title()).toHaveTextContent('Earthquakes near you');
    expect(screen.getByTestId('map')).toHaveAttribute(
      'data-area',
      JSON.stringify({ kind: 'circle', lat: 35.6812, lon: 139.7671, radiusKm: 100 }),
    );
    expect(screen.queryByText('Find earthquakes near you')).not.toBeInTheDocument();

    release();
    await waitFor(() => expect(status()).toHaveTextContent('2 earthquakes · data as of 21:04:10'));
    expect(screen.getByTestId('loading-bar')).not.toHaveClass('on');
    expect(screen.getAllByRole('button', { name: /marker/ })).toHaveLength(2);

    expect(requests).toHaveLength(1);
    expect(Object.fromEntries(requests[0]!.searchParams)).toEqual({
      mode: 'circle',
      lat: '35.6812',
      lon: '139.7671',
      radiusKm: '100',
      period: '7d',
      minMag: '2.5',
      maxMag: '10',
    });
    expect(requests[0]!.pathname).toBe('/api/earthquakes');
    expect(requests[0]!.origin).toBe(window.location.origin);

    expect(screen.getByRole('slider', { name: 'Radius' })).toHaveValue('100');
    expect(screen.getByText('100 km')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '7 days' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('spinbutton', { name: 'Min' })).toHaveValue(2.5);
    expect(screen.getByRole('spinbutton', { name: 'Max' })).toHaveValue(10);
    expect(screen.getByText('35.68° N, 139.77° E')).toBeInTheDocument();
  });

  it('uses the singular for one earthquake', async () => {
    mockSearch({
      events: [
        { id: 'one', mag: 3, time: 0, depthKm: 1, place: 'x', lat: 0, lon: 0, url: 'https://earthquake.usgs.gov/x' },
      ],
      total: 1,
    });
    const geo = stubGeolocation();
    render(<App />);
    geo.allow(1, 2);
    await waitFor(() => expect(status()).toHaveTextContent('1 earthquake · data as of 21:04:10'));
  });
});

describe('App — location fallback (criterion 4)', () => {
  it.each([
    [1, 'denied'],
    [2, 'unavailable'],
    [3, 'timed out'],
  ] as const)('falls back to a worldwide search when location is %s (%s)', async (code, _label) => {
    const requests = mockSearch();
    const geo = stubGeolocation();
    render(<App />);
    geo.fail(code);

    await waitFor(() => expect(status()).toHaveTextContent('2 earthquakes · data as of 21:04:10'));
    expect(Object.fromEntries(requests[0]!.searchParams)).toEqual({
      mode: 'world',
      period: '7d',
      minMag: '2.5',
      maxMag: '10',
    });
    expect(title()).toHaveTextContent('Earthquakes worldwide');
    const banner = screen.getByRole('status');
    expect(banner).toHaveTextContent(
      "We couldn't get your location. Showing earthquakes worldwide — click the map to pick a point.",
    );
    expect(banner.querySelector('strong')).toHaveTextContent('worldwide');
    expect(screen.getByText('Worldwide (no point yet)')).toBeInTheDocument();
    expect(screen.getByText('Click the map to choose one')).toBeInTheDocument();
    expect(screen.getByText('Radius applies once you pick a point.')).toBeInTheDocument();
    expect(screen.getByTestId('map')).toHaveAttribute('data-area', JSON.stringify({ kind: 'world' }));
  });

  it('falls back when the browser has no geolocation at all', async () => {
    const requests = mockSearch();
    vi.stubGlobal('navigator', { ...navigator, geolocation: undefined });
    render(<App />);
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]!.searchParams.get('mode')).toBe('world');
    expect(await screen.findByRole('status')).toHaveTextContent(/worldwide/);
  });

  it('"Use my location" asks again and continues as when allowed', async () => {
    const requests = mockSearch();
    const geo = stubGeolocation();
    render(<App />);
    geo.fail(1);
    await waitFor(() => expect(requests).toHaveLength(1));

    await userEvent.click(screen.getByRole('button', { name: 'Use my location' }));
    expect(geo.getCurrentPosition).toHaveBeenCalledTimes(2);
    expect(status()).toHaveTextContent('Waiting for your location…');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /marker/ })).not.toBeInTheDocument();

    geo.allow(10, 20);
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1]!.searchParams.get('mode')).toBe('circle');
    await waitFor(() => expect(status()).toHaveTextContent('2 earthquakes'));
    expect(title()).toHaveTextContent('Earthquakes near you');
  });
});

describe('App — details, keyboard and panel (criteria 5, 12)', () => {
  it('Esc closes the popup from anywhere in the document', async () => {
    mockSearch();
    const geo = stubGeolocation();
    render(<App />);
    geo.allow(35.68, 139.69);
    await userEvent.click(await screen.findByRole('button', { name: 'marker us1' }));
    expect(screen.getByTestId('map')).toHaveAttribute('data-selected', 'us1');

    await userEvent.keyboard('{Escape}');
    expect(screen.getByTestId('map')).toHaveAttribute('data-selected', '');
  });

  it('a new search closes the popup', async () => {
    mockSearch();
    const geo = stubGeolocation();
    render(<App />);
    geo.allow(35.68, 139.69);
    await userEvent.click(await screen.findByRole('button', { name: 'marker us1' }));
    await userEvent.click(screen.getByRole('button', { name: 'Use my location' }));
    geo.allow(35.7, 139.7);
    expect(screen.getByTestId('map')).toHaveAttribute('data-selected', '');
  });

  it('toggles the panel with the collapse button, keeping title and status visible', async () => {
    mockSearch();
    stubGeolocation();
    render(<App />);
    const toggle = screen.getByRole('button', { name: 'Hide filters' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    toggle.focus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Show filters' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Use my location' })).not.toBeInTheDocument();
    expect(title()).toBeVisible();
    expect(status()).toBeVisible();

    await userEvent.keyboard(' ');
    expect(screen.getByRole('button', { name: 'Hide filters' })).toHaveAttribute('aria-expanded', 'true');
  });

  it('starts collapsed below 1024 px', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('1023'), media: query }));
    mockSearch();
    stubGeolocation();
    render(<App />);
    expect(screen.getByRole('button', { name: 'Show filters' })).toHaveAttribute('aria-expanded', 'false');
  });

  it('passes loading to the map while a search is in flight and clears it when the answer lands', async () => {
    let release!: () => void;
    const requests = mockSearch({}, { delay: new Promise<void>((r) => (release = r)) });
    const geo = stubGeolocation();
    render(<App />);
    geo.fail(1);
    await waitFor(() => expect(requests).toHaveLength(1));
    expect(screen.getByTestId('map')).toHaveAttribute('data-loading', 'true');

    release();
    await waitFor(() => expect(screen.getByTestId('map')).toHaveAttribute('data-loading', 'false'));
    expect(screen.getAllByRole('button', { name: /marker/ })).toHaveLength(2);
  });

  it('drops a stale world response that lands after "Use my location" started a circle search', async () => {
    let releaseWorld!: () => void;
    const worldGate = new Promise<void>((r) => (releaseWorld = r));
    let releaseCircle!: () => void;
    const circleGate = new Promise<void>((r) => (releaseCircle = r));
    const modes: string[] = [];
    apiServer.use(
      http.get('*/api/earthquakes', async ({ request }) => {
        const mode = new URL(request.url).searchParams.get('mode')!;
        modes.push(mode);
        await (mode === 'world' ? worldGate : circleGate);
        const event = mode === 'world' ? { ...sampleEvents[0]!, id: 'world-1' } : { ...sampleEvents[1]!, id: 'circle-1' };
        return HttpResponse.json({ events: [event], total: 1, fetchedAt: '2026-12-01T14:04:10.000Z', capped: false });
      }),
    );
    const geo = stubGeolocation();
    render(<App />);
    geo.fail(1); // world search starts and stays in flight

    await waitFor(() => expect(modes).toEqual(['world']));
    await userEvent.click(screen.getByRole('button', { name: 'Use my location' }));

    // The stale world answer lands while locating: it must not show up, now or later as dimmed markers.
    releaseWorld();
    await new Promise((r) => setTimeout(r, 20));
    expect(status()).toHaveTextContent('Waiting for your location…');
    geo.allow(35.68, 139.69);
    await waitFor(() => expect(modes).toEqual(['world', 'circle']));
    expect(screen.getByTestId('map')).toHaveAttribute('data-loading', 'true');
    expect(screen.queryByRole('button', { name: 'marker world-1' })).not.toBeInTheDocument();

    releaseCircle();
    await waitFor(() => expect(status()).toHaveTextContent('1 earthquake · data as of 21:04:10'));
    expect(screen.getByRole('button', { name: 'marker circle-1' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'marker world-1' })).not.toBeInTheDocument();
  });

  it('drops a stale world response that lands after the circle result', async () => {
    let releaseWorld!: () => void;
    const worldGate = new Promise<void>((r) => (releaseWorld = r));
    apiServer.use(
      http.get('*/api/earthquakes', async ({ request }) => {
        const mode = new URL(request.url).searchParams.get('mode');
        if (mode === 'world') await worldGate;
        const event = mode === 'world' ? { ...sampleEvents[0]!, id: 'world-1' } : { ...sampleEvents[1]!, id: 'circle-1' };
        return HttpResponse.json({ events: [event], total: 1, fetchedAt: '2026-12-01T14:04:10.000Z', capped: false });
      }),
    );
    const geo = stubGeolocation();
    render(<App />);
    geo.fail(1);
    await userEvent.click(screen.getByRole('button', { name: 'Use my location' }));
    geo.allow(35.68, 139.69);
    expect(await screen.findByRole('button', { name: 'marker circle-1' })).toBeInTheDocument();

    releaseWorld();
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByRole('button', { name: 'marker circle-1' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'marker world-1' })).not.toBeInTheDocument();
    expect(title()).toHaveTextContent('Earthquakes near you');
  });
});

// ---------------------------------------------------------------------------------------------
// Story 2: editable point, radius, time and magnitude.
// ---------------------------------------------------------------------------------------------

const FETCHED_AT = '2026-12-01T14:04:10.000Z';

/**
 * Stands in for our backend: validates with the shared contract (as the server does) and answers
 * 400 `{error, field}` or a result. `answer` may pick the events or hold the response at a gate.
 */
function mockBackend(
  answer: (params: URLSearchParams) => {
    events?: SlimEvent[];
    gate?: Promise<void>;
    status?: number;
    total?: number;
    capped?: boolean;
    completeFromMag?: number | null;
  } = () => ({}),
) {
  const requests: URL[] = [];
  const aborted: boolean[] = [];
  apiServer.use(
    http.get('*/api/earthquakes', async ({ request }) => {
      const url = new URL(request.url);
      const i = requests.push(url) - 1;
      const parsed = parseSearchQuery(Object.fromEntries(url.searchParams));
      if (!parsed.ok) return HttpResponse.json(parsed.error, { status: 400 });
      const { events = sampleEvents, gate, status, total, capped = false, completeFromMag = null } = answer(
        url.searchParams,
      );
      if (gate) await gate;
      if (status) return HttpResponse.json({ error: 'USGS unavailable' }, { status });
      aborted[i] = request.signal.aborted;
      return HttpResponse.json({
        events,
        total: total ?? events.length,
        fetchedAt: FETCHED_AT,
        capped,
        completeFromMag,
      });
    }),
  );
  return { requests, aborted };
}

const params = (url: URL) => Object.fromEntries(url.searchParams);
const map = () => screen.getByTestId('map');
const slider = () => screen.getByRole('slider', { name: 'Radius' });
const minInput = () => screen.getByRole('spinbutton', { name: 'Min' });
const maxInput = () => screen.getByRole('spinbutton', { name: 'Max' });
const markers = () => screen.queryAllByRole('button', { name: /^marker / });

/** Opens the app with location allowed and waits for the first result. */
async function openNearMe(backend = mockBackend()) {
  const geo = stubGeolocation();
  render(<App />);
  geo.allow(35.681236, 139.767125);
  await waitFor(() => expect(status()).toHaveTextContent(/earthquakes? · data as of 21:04:10/));
  return { ...backend, geo };
}

describe('App — map click moves the search point (story 2)', () => {
  it('moves the point, retitles the panel and searches around the new point', async () => {
    const { requests } = await openNearMe();
    await userEvent.click(screen.getByRole('button', { name: 'click map' }));

    expect(title()).toHaveTextContent('Earthquakes near this point');
    expect(map()).toHaveAttribute(
      'data-area',
      JSON.stringify({ kind: 'circle', lat: 10.1235, lon: 106.6543, radiusKm: 100 }),
    );
    expect(map()).toHaveAttribute('data-mine', 'false'); // popup distances read "from the search point"
    expect(screen.getByText('Chosen point')).toBeInTheDocument();
    expect(screen.getByText('10.12° N, 106.65° E')).toBeInTheDocument();
    expect(screen.getByText('Click anywhere on the map to move the search point.')).toBeInTheDocument();

    await waitFor(() => expect(requests).toHaveLength(2));
    expect(params(requests[1]!)).toEqual({
      mode: 'circle',
      lat: '10.1235',
      lon: '106.6543',
      radiusKm: '100',
      period: '7d',
      minMag: '2.5',
      maxMag: '10',
    });
    await waitFor(() => expect(status()).toHaveTextContent('2 earthquakes'));
  });

  it('a click in the worldwide fallback switches to circle mode at the click with the current radius', async () => {
    const { requests } = mockBackend();
    const geo = stubGeolocation();
    render(<App />);
    geo.fail(1);
    await waitFor(() => expect(status()).toHaveTextContent('2 earthquakes'));
    expect(slider()).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'click map' }));
    expect(title()).toHaveTextContent('Earthquakes near this point');
    expect(screen.queryByRole('status')).not.toBeInTheDocument(); // fallback banner gone
    expect(slider()).toBeEnabled();
    expect(screen.queryByText('Radius applies once you pick a point.')).not.toBeInTheDocument();
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(params(requests[1]!)).toMatchObject({ mode: 'circle', lat: '10.1235', lon: '106.6543', radiusKm: '100' });
  });

  it('ignores map clicks while waiting for the location', async () => {
    const { requests } = mockBackend();
    stubGeolocation();
    render(<App />);
    await userEvent.click(screen.getByRole('button', { name: 'click map' }));
    expect(map()).toHaveAttribute('data-area', 'none');
    expect(requests).toHaveLength(0);
  });

  it('a new point closes an open popup', async () => {
    await openNearMe();
    await userEvent.click(screen.getByRole('button', { name: 'marker us1' }));
    expect(map()).toHaveAttribute('data-selected', 'us1');
    await userEvent.click(screen.getByRole('button', { name: 'click map' }));
    expect(map()).toHaveAttribute('data-selected', '');
  });
});

describe('App — debounce per control (story 2)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('radius searches 300 ms after the last movement; the label follows the slider live', async () => {
    const { requests } = await openNearMe();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    fireEvent.change(slider(), { target: { value: '200' } });
    expect(screen.getByText('200 km')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(200));
    fireEvent.change(slider(), { target: { value: '300' } });
    expect(screen.getByText('300 km')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(299));
    expect(status()).toHaveTextContent('2 earthquakes'); // still settling: no search yet
    act(() => vi.advanceTimersByTime(1));
    expect(status()).toHaveTextContent('Updating…');

    vi.useRealTimers();
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(params(requests[1]!)).toMatchObject({ radiusKm: '300' });
    expect(map()).toHaveAttribute('data-area', JSON.stringify({ kind: 'circle', lat: 35.6812, lon: 139.7671, radiusKm: 300 }));
  });

  it('magnitude searches 450 ms after the last keystroke', async () => {
    const { requests } = await openNearMe();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    fireEvent.change(minInput(), { target: { value: '3' } });
    act(() => vi.advanceTimersByTime(300));
    fireEvent.change(minInput(), { target: { value: '3.5' } });
    act(() => vi.advanceTimersByTime(449));
    expect(status()).toHaveTextContent('2 earthquakes');
    act(() => vi.advanceTimersByTime(1));
    expect(status()).toHaveTextContent('Updating…');

    vi.useRealTimers();
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(params(requests[1]!)).toMatchObject({ minMag: '3.5', maxMag: '10' });
  });

  it('does not send an empty magnitude; the field just waits', async () => {
    const { requests } = await openNearMe();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fireEvent.change(minInput(), { target: { value: '' } });
    act(() => vi.advanceTimersByTime(1000));
    expect(status()).toHaveTextContent('2 earthquakes');
    vi.useRealTimers();
    await new Promise((r) => setTimeout(r, 20));
    expect(requests).toHaveLength(1);
  });

  it('custom dates search 450 ms after both are valid, as local-day bounds', async () => {
    const { requests } = await openNearMe();
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }));
    expect(screen.getByRole('button', { name: 'Custom' })).toHaveAttribute('aria-pressed', 'true');
    // Custom alone has no range yet: nothing is sent.
    await new Promise((r) => setTimeout(r, 20));
    expect(requests).toHaveLength(1);

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2025-11-01' } });
    act(() => vi.advanceTimersByTime(1000));
    expect(status()).toHaveTextContent('2 earthquakes'); // To still empty
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2025-11-20' } });
    act(() => vi.advanceTimersByTime(449));
    expect(status()).toHaveTextContent('2 earthquakes');
    act(() => vi.advanceTimersByTime(1));
    expect(status()).toHaveTextContent('Updating…');

    vi.useRealTimers();
    await waitFor(() => expect(requests).toHaveLength(2));
    // Tests run at GMT+7: local midnight is 17:00 UTC the day before.
    expect(params(requests[1]!)).toMatchObject({
      period: 'custom',
      start: '2025-10-31T17:00:00.000Z',
      end: '2025-11-20T16:59:59.000Z',
    });
    await waitFor(() => expect(status()).toHaveTextContent('2 earthquakes'));
  });
});

describe('App — presets and quick picks search at once (story 2)', () => {
  it('a time preset searches immediately', async () => {
    const { requests } = await openNearMe();
    fireEvent.click(screen.getByRole('button', { name: '30 days' }));
    expect(status()).toHaveTextContent('Updating…');
    expect(screen.getByRole('button', { name: '30 days' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '7 days' })).toHaveAttribute('aria-pressed', 'false');
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(params(requests[1]!)).toMatchObject({ period: '30d' });
    expect(requests[1]!.searchParams.has('start')).toBe(false);
  });

  it.each([
    ['All', '-1'],
    ['Felt (2.5+)', '2.5'],
    ['Strong (4.5+)', '4.5'],
  ])('quick pick %s sets Min to %s, resets Max to 10 and searches immediately', async (label, min) => {
    const { requests } = await openNearMe();
    fireEvent.change(maxInput(), { target: { value: '6' } });
    await waitFor(() => expect(requests).toHaveLength(2), { timeout: 2000 });
    await waitFor(() => expect(status()).toHaveTextContent('2 earthquakes'));

    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(status()).toHaveTextContent('Updating…');
    expect(minInput()).toHaveValue(Number(min));
    expect(maxInput()).toHaveValue(10);
    await waitFor(() => expect(requests).toHaveLength(3));
    expect(params(requests[2]!)).toMatchObject({ minMag: min, maxMag: '10' });
  });

  it('a custom range ending today is clamped to now', async () => {
    const { requests } = await openNearMe();
    const today = localDay(new Date());
    const yesterday = localDay(new Date(Date.now() - 86_400_000));
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }));
    fireEvent.change(screen.getByLabelText('From'), { target: { value: yesterday } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: today } });
    await waitFor(() => expect(requests).toHaveLength(2), { timeout: 2000 });
    const end = Date.parse(requests[1]!.searchParams.get('end')!);
    expect(end % 60_000).toBe(0); // floored to the minute
    expect(end).toBeLessThanOrEqual(Date.now());
    expect(Date.now() - end).toBeLessThan(65_000);
    await waitFor(() => expect(status()).toHaveTextContent('2 earthquakes'));
    expect(screen.queryByText(/filters not applied/)).not.toBeInTheDocument();
  });
});

describe('App — only the latest response is shown (story 2)', () => {
  it('keeps previous markers dimmed while a search is in flight', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    await openNearMe(mockBackend((p) => (p.get('period') === '30d' ? { gate } : {})));

    fireEvent.click(screen.getByRole('button', { name: '30 days' }));
    expect(map()).toHaveAttribute('data-loading', 'true');
    expect(markers()).toHaveLength(2); // still drawn; MapView dims them
    expect(screen.getByTestId('loading-bar')).toHaveClass('on');

    release();
    await waitFor(() => expect(map()).toHaveAttribute('data-loading', 'false'));
  });

  it('aborts a slow first response and shows only the latest', async () => {
    let releaseSlow!: () => void;
    const slowGate = new Promise<void>((r) => (releaseSlow = r));
    const slow = { ...sampleEvents[0]!, id: 'slow-1' };
    const fast = { ...sampleEvents[1]!, id: 'fast-1' };
    const backend = mockBackend((p) => {
      if (p.get('period') === '24h') return { events: [slow], gate: slowGate };
      if (p.get('period') === '30d') return { events: [fast] };
      return {};
    });
    await openNearMe(backend);

    fireEvent.click(screen.getByRole('button', { name: '24 h' }));
    await waitFor(() => expect(backend.requests).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: '30 days' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'marker fast-1' })).toBeInTheDocument());
    expect(status()).toHaveTextContent('1 earthquake · data as of 21:04:10');

    releaseSlow();
    await waitFor(() => expect(backend.aborted[1]).toBe(true));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByRole('button', { name: 'marker fast-1' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'marker slow-1' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '30 days' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('App — invalid filters show the backend message under the field (story 2)', () => {
  it('From after To: message under the dates, last result kept, status says not applied, cleared on the next valid search', async () => {
    const { requests } = await openNearMe();
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }));
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2025-11-20' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2025-11-10' } });

    expect(await screen.findByText('Start date must be before end date', {}, { timeout: 2000 })).toBeInTheDocument();
    expect(requests).toHaveLength(2);
    expect(screen.getByLabelText('From')).toHaveClass('input-invalid');
    expect(screen.getByLabelText('From')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('To')).toHaveClass('input-invalid');
    expect(status()).toHaveTextContent('2 earthquakes · data as of 21:04:10 · filters not applied');
    expect(markers()).toHaveLength(2);
    expect(map()).toHaveAttribute('data-loading', 'false');

    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2025-11-01' } });
    await waitFor(() => expect(screen.queryByText('Start date must be before end date')).not.toBeInTheDocument(), {
      timeout: 2000,
    });
    expect(screen.getByLabelText('From')).not.toHaveClass('input-invalid');
    expect(screen.getByLabelText('To')).not.toHaveClass('input-invalid');
    expect(status()).toHaveTextContent('2 earthquakes · data as of 21:04:10');
    expect(status()).not.toHaveTextContent('filters not applied');
  });

  it('To in the future: message under the To date', async () => {
    await openNearMe();
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }));
    fireEvent.change(screen.getByLabelText('From'), { target: { value: localDay(new Date(Date.now() - 3 * 86_400_000)) } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: localDay(new Date(Date.now() + 2 * 86_400_000)) } });
    expect(await screen.findByText('End date cannot be in the future', {}, { timeout: 2000 })).toBeInTheDocument();
    expect(screen.getByLabelText('To')).toHaveClass('input-invalid');
  });

  it.each([
    ['Min above Max', '6', '5', 'Minimum magnitude must not be above maximum'],
    ['Min −2', '-2', '10', 'Magnitude must be between −1 and 10'],
  ])('%s: message under the magnitude, Min marked invalid', async (_label, min, max, message) => {
    const { requests } = await openNearMe();
    fireEvent.change(maxInput(), { target: { value: max } });
    fireEvent.change(minInput(), { target: { value: min } });

    const error = await screen.findByText(message, {}, { timeout: 2000 });
    const magnitudeField = minInput().closest('.field') as HTMLElement;
    expect(within(magnitudeField).getByText(message)).toBe(error);
    expect(minInput()).toHaveClass('input-invalid');
    expect(minInput()).toHaveAttribute('aria-describedby', 'magnitude-error');
    expect(requests).toHaveLength(2);
    expect(status()).toHaveTextContent('filters not applied');
    expect(markers()).toHaveLength(2);
  });
});

describe('App — empty result card (story 2)', () => {
  it('names the filters and widens the radius step by step, then hides the button at 1,000 km', async () => {
    const { requests } = await openNearMe(mockBackend(() => ({ events: [] })));
    expect(status()).toHaveTextContent('0 earthquakes · data as of 21:04:10');
    expect(screen.getByRole('heading', { name: 'No earthquakes found' })).toBeInTheDocument();
    expect(
      screen.getByText('No earthquakes M2.5+ within 100 km in the last 7 days. Try a wider radius or a longer period.'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Widen to 300 km' }));
    expect(status()).toHaveTextContent('Updating…');
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(params(requests[1]!)).toMatchObject({ radiusKm: '300' });
    expect(slider()).toHaveValue('300');

    fireEvent.click(await screen.findByRole('button', { name: 'Widen to 1,000 km' }));
    await waitFor(() => expect(requests).toHaveLength(3));
    expect(params(requests[2]!)).toMatchObject({ radiusKm: '1000' });
    await screen.findByText(/within 1,000 km/);
    expect(screen.queryByRole('button', { name: /^Widen to/ })).not.toBeInTheDocument();
  });

  it('"Last 30 days" switches the period and hides itself at 30 days', async () => {
    const { requests } = await openNearMe(mockBackend(() => ({ events: [] })));
    fireEvent.click(screen.getByRole('button', { name: 'Last 30 days' }));
    await waitFor(() => expect(requests).toHaveLength(2));
    expect(params(requests[1]!)).toMatchObject({ period: '30d' });
    await screen.findByText(/in the last 30 days/);
    expect(screen.queryByRole('button', { name: 'Last 30 days' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Widen to 300 km' })).toBeInTheDocument();
  });

  it('hides the radius widening in the worldwide fallback', async () => {
    mockBackend(() => ({ events: [] }));
    const geo = stubGeolocation();
    render(<App />);
    geo.fail(1);
    await screen.findByText('No earthquakes M2.5+ worldwide in the last 7 days. Try a wider radius or a longer period.');
    expect(screen.queryByRole('button', { name: /^Widen to/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Last 30 days' })).toBeInTheDocument();
  });

  it('disappears once a search finds earthquakes', async () => {
    let empty = true;
    await openNearMe(mockBackend(() => (empty ? { events: [] } : {})));
    expect(screen.getByText('No earthquakes found')).toBeInTheDocument();
    empty = false;
    fireEvent.click(screen.getByRole('button', { name: 'Last 30 days' }));
    await waitFor(() => expect(status()).toHaveTextContent('2 earthquakes'));
    expect(screen.queryByText('No earthquakes found')).not.toBeInTheDocument();
  });
});

describe('App — review fixes (story 2)', () => {
  it('picking Custom with no dates drops the in-flight preset search and stops "Updating…"', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const stale = { ...sampleEvents[0]!, id: 'stale-24h' };
    const backend = mockBackend((p) => (p.get('period') === '24h' ? { events: [stale], gate } : {}));
    await openNearMe(backend);

    fireEvent.click(screen.getByRole('button', { name: '24 h' }));
    await waitFor(() => expect(backend.requests).toHaveLength(2));
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }));
    expect(status()).toHaveTextContent('2 earthquakes · data as of 21:04:10');
    expect(map()).toHaveAttribute('data-loading', 'false');

    release();
    await waitFor(() => expect(backend.aborted[1]).toBe(true));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('button', { name: 'marker stale-24h' })).not.toBeInTheDocument();
    expect(markers()).toHaveLength(2);
  });

  it('a cleared date is not silently replaced by the last complete range on the next change', async () => {
    const { requests } = await openNearMe();
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }));
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2025-11-01' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2025-11-20' } });
    await waitFor(() => expect(requests).toHaveLength(2), { timeout: 2000 });
    await waitFor(() => expect(status()).toHaveTextContent('2 earthquakes'));

    fireEvent.change(screen.getByLabelText('To'), { target: { value: '' } });
    await new Promise((r) => setTimeout(r, 500)); // past the typing debounce
    fireEvent.click(screen.getByRole('button', { name: 'Strong (4.5+)' }));
    await new Promise((r) => setTimeout(r, 50));
    expect(requests).toHaveLength(2); // incomplete custom range: nothing is sent
    expect(status()).not.toHaveTextContent('Updating…');
  });

  it('hides the empty card while a filter is invalid', async () => {
    await openNearMe(mockBackend(() => ({ events: [] })));
    expect(screen.getByText('No earthquakes found')).toBeInTheDocument();
    fireEvent.change(minInput(), { target: { value: '-2' } });
    await screen.findByText('Magnitude must be between −1 and 10', {}, { timeout: 2000 });
    expect(screen.queryByText('No earthquakes found')).not.toBeInTheDocument();
    expect(status()).toHaveTextContent('0 earthquakes · data as of 21:04:10 · filters not applied');
  });

  it('without a previous result, the not-applied text has no leading separator', async () => {
    apiServer.use(
      http.get('*/api/earthquakes', () =>
        HttpResponse.json({ error: 'Magnitude must be between −1 and 10', field: 'minMag' }, { status: 400 }),
      ),
    );
    const geo = stubGeolocation();
    render(<App />);
    geo.fail(1);
    await screen.findByText('Magnitude must be between −1 and 10');
    expect(status().textContent).toBe('filters not applied');
  });
});

describe('App — second review fixes (story 2)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('"Use my location" after a map click keeps the radius and period and is "near you" again', async () => {
    const { requests, geo } = await openNearMe();
    fireEvent.change(slider(), { target: { value: '300' } });
    await waitFor(() => expect(requests).toHaveLength(2), { timeout: 2000 });
    fireEvent.click(screen.getByRole('button', { name: '30 days' }));
    await waitFor(() => expect(requests).toHaveLength(3));
    await userEvent.click(screen.getByRole('button', { name: 'click map' }));
    await waitFor(() => expect(requests).toHaveLength(4));
    expect(title()).toHaveTextContent('Earthquakes near this point');

    await userEvent.click(screen.getByRole('button', { name: 'Use my location' }));
    geo.allow(35.681236, 139.767125);
    await waitFor(() => expect(requests).toHaveLength(5));
    expect(params(requests[4]!)).toMatchObject({
      mode: 'circle',
      lat: '35.6812',
      lon: '139.7671',
      radiusKm: '300',
      period: '30d',
    });
    expect(title()).toHaveTextContent('Earthquakes near you');
    expect(map()).toHaveAttribute('data-mine', 'true');
  });

  it('a 502 after a valid result shows the error status without field message or "not applied"', async () => {
    let fail = false;
    await openNearMe(mockBackend(() => (fail ? { status: 502 } : {})));
    fail = true;
    fireEvent.click(screen.getByRole('button', { name: '30 days' }));
    await waitFor(() => expect(status()).toHaveTextContent('No data shown · USGS unavailable'));
    expect(status()).not.toHaveTextContent('filters not applied');
    // The only alert is the USGS error banner (story 3), not a field message.
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).toHaveTextContent('Live data from USGS is unavailable right now.');
  });

  it('a 502 after a 400 clears the field message', async () => {
    let fail = false;
    await openNearMe(mockBackend(() => (fail ? { status: 502 } : {})));
    fireEvent.change(minInput(), { target: { value: '-2' } });
    expect(await screen.findByRole('alert', {}, { timeout: 2000 })).toHaveTextContent(
      'Magnitude must be between −1 and 10',
    );
    fail = true;
    fireEvent.change(minInput(), { target: { value: '3' } });
    await waitFor(() => expect(status()).toHaveTextContent('No data shown · USGS unavailable'), { timeout: 2000 });
    // The only alert is the USGS error banner (story 3), not the field message.
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('alert')).not.toHaveTextContent('Magnitude must be between');
    expect(minInput()).not.toHaveClass('input-invalid');
    expect(status()).not.toHaveTextContent('filters not applied');
  });

  it('a quick pick during the typing debounce wins: the typed value is never sent', async () => {
    const { requests } = await openNearMe();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    fireEvent.change(minInput(), { target: { value: '3' } });
    act(() => vi.advanceTimersByTime(200));
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    act(() => vi.advanceTimersByTime(600));
    vi.useRealTimers();

    await waitFor(() => expect(requests).toHaveLength(2));
    await new Promise((r) => setTimeout(r, 20));
    expect(requests).toHaveLength(2);
    expect(params(requests.at(-1)!)).toMatchObject({ minMag: '-1', maxMag: '10' });
    expect(minInput()).toHaveValue(-1);
  });

  it('a pending date edit travels with a period change, so re-picking Custom searches the dates shown', async () => {
    const { requests } = await openNearMe();
    await userEvent.click(screen.getByRole('button', { name: 'Custom' }));
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2025-11-01' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2025-11-20' } });
    fireEvent.click(screen.getByRole('button', { name: '7 days' })); // before the 450 ms debounce
    await waitFor(() => expect(requests).toHaveLength(2));
    await waitFor(() => expect(status()).toHaveTextContent('2 earthquakes'));

    fireEvent.click(screen.getByRole('button', { name: 'Custom' }));
    await waitFor(() => expect(requests).toHaveLength(3));
    expect(params(requests[2]!)).toMatchObject({ period: 'custom', start: '2025-10-31T17:00:00.000Z' });
  });

  it('hides the empty card while Custom has no complete range', async () => {
    await openNearMe(mockBackend(() => ({ events: [] })));
    expect(screen.getByText('No earthquakes found')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Custom' }));
    expect(screen.queryByText('No earthquakes found')).not.toBeInTheDocument();
  });

  it('"Use my location" clears a stale field error', async () => {
    const { geo } = await openNearMe();
    fireEvent.change(minInput(), { target: { value: '-2' } });
    await screen.findByRole('alert', {}, { timeout: 2000 });
    await userEvent.click(screen.getByRole('button', { name: 'Use my location' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    geo.allow(35.68, 139.69);
    expect(status()).not.toHaveTextContent('filters not applied');
  });
});

// ---------------------------------------------------------------------------------------------
// Story 3: capped results and USGS outages.
// ---------------------------------------------------------------------------------------------

/** Answers a capped result while `minMag` is below `completeFrom`, an uncapped one from there up. */
function mockCapped(opts: { total?: number; completeFrom?: number } = {}) {
  const total = opts.total ?? 142_264;
  const completeFrom = opts.completeFrom ?? 3.2;
  return mockBackend((p) => {
    const capped = Number(p.get('minMag')) < completeFrom;
    return capped ? { events: sampleEvents, total, capped: true, completeFromMag: completeFrom } : {};
  });
}

const capBanner = () => screen.queryByText((_, el) => el?.classList.contains('banner-warn') ?? false);

describe('App — capped result (story 3)', () => {
  it('shows both exact counts with separators in the status and the warning banner', async () => {
    const backend = mockCapped();
    const geo = stubGeolocation();
    render(<App />);
    geo.allow(35.681236, 139.767125);
    // The mock answers 2 events for a total of 142,264; the app shows the counts it got.
    await waitFor(() => expect(status()).toHaveTextContent('2 of 142,264 earthquakes · data as of 21:04:10'));
    const banner = capBanner()!;
    expect(banner).toHaveAttribute('role', 'status');
    expect(banner).toHaveTextContent('Showing the 2 strongest of 142,264 — complete from M3.2 up.');
    expect(within(banner).getByText('142,264').tagName).toBe('STRONG');
    expect(within(banner).getByText('M3.2').tagName).toBe('STRONG');
    expect(within(banner).getByRole('button', { name: 'Show only M3.2+ (complete)' })).toBeInTheDocument();
    expect(markers()).toHaveLength(2);
    expect(backend.requests).toHaveLength(1);
  });

  it('counts above 999 carry thousands separators in both the status and the banner', async () => {
    const many = Array.from({ length: 1_200 }, (_, i) => ({ ...sampleEvents[1]!, id: `e${i}` }));
    mockBackend(() => ({ events: many, total: 142_264, capped: true, completeFromMag: 3.2 }));
    const geo = stubGeolocation();
    render(<App />);
    geo.allow(35.681236, 139.767125);
    await waitFor(() => expect(status()).toHaveTextContent('1,200 of 142,264 earthquakes · data as of 21:04:10'));
    expect(capBanner()).toHaveTextContent('Showing the 1,200 strongest of 142,264 — complete from M3.2 up.');
  });

  it('the narrow action sets Min to the complete-from magnitude, keeps Max, searches at once, and the banner goes', async () => {
    const backend = mockCapped();
    const geo = stubGeolocation();
    render(<App />);
    geo.allow(35.681236, 139.767125);
    await waitFor(() => expect(capBanner()).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'Show only M3.2+ (complete)' }));
    await waitFor(() => expect(backend.requests).toHaveLength(2));
    expect(params(backend.requests[1]!)).toMatchObject({ minMag: '3.2', maxMag: '10' });
    expect(minInput()).toHaveValue(3.2);
    expect(maxInput()).toHaveValue(10);
    await waitFor(() => expect(status()).toHaveTextContent('2 earthquakes · data as of 21:04:10'));
    expect(capBanner()).not.toBeInTheDocument();
  });

  it('the narrow action wins over a typed magnitude still waiting for its debounce', async () => {
    const backend = mockCapped();
    const geo = stubGeolocation();
    render(<App />);
    geo.allow(35.681236, 139.767125);
    await waitFor(() => expect(capBanner()).toBeInTheDocument());

    fireEvent.change(maxInput(), { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show only M3.2+ (complete)' }));
    await new Promise((r) => setTimeout(r, 600));
    expect(backend.requests).toHaveLength(2);
    expect(params(backend.requests[1]!)).toMatchObject({ minMag: '3.2', maxMag: '10' });
    expect(minInput()).toHaveValue(3.2);
    expect(maxInput()).toHaveValue(10);
  });

  it('hides the narrow action when the complete-from magnitude is above Max', async () => {
    const backend = mockBackend(() => ({ events: sampleEvents, total: 25_000, capped: true, completeFromMag: 10 }));
    const geo = stubGeolocation();
    render(<App />);
    geo.allow(35.681236, 139.767125);
    await waitFor(() => expect(capBanner()).toBeInTheDocument());
    expect(within(capBanner()!).getByRole('button', { name: 'Show only M10.0+ (complete)' })).toBeInTheDocument();

    fireEvent.change(maxInput(), { target: { value: '9.5' } });
    await waitFor(() => expect(backend.requests).toHaveLength(2), { timeout: 2000 });
    await waitFor(() => expect(within(capBanner()!).queryByRole('button')).not.toBeInTheDocument());
    expect(capBanner()).toHaveTextContent('complete from M10.0 up.');
  });

  it('no cap banner when the result is not capped', async () => {
    await openNearMe();
    expect(capBanner()).not.toBeInTheDocument();
  });
});

describe('App — USGS unavailable (story 3)', () => {
  const errorBanner = () => screen.queryByRole('alert');

  it.each([502, 504])('a %i removes all markers, keeps the circle and shows the error banner with Try again', async (code) => {
    let fail = false;
    await openNearMe(mockBackend(() => (fail ? { status: code } : {})));
    expect(markers()).toHaveLength(2);
    fail = true;
    fireEvent.click(screen.getByRole('button', { name: '30 days' }));

    await waitFor(() => expect(status()).toHaveTextContent('No data shown · USGS unavailable'));
    expect(markers()).toHaveLength(0);
    expect(JSON.parse(map().getAttribute('data-area')!)).toMatchObject({ kind: 'circle', radiusKm: 100 });
    expect(errorBanner()).toHaveTextContent(
      'Live data from USGS is unavailable right now. Nothing is shown rather than out-of-date data.',
    );
    expect(within(errorBanner()!).getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('Try again repeats the identical request and shows the result when USGS is back', async () => {
    let fail = false;
    const backend = mockBackend(() => (fail ? { status: 502 } : {}));
    await openNearMe(backend);
    fail = true;
    fireEvent.click(screen.getByRole('button', { name: '30 days' }));
    await waitFor(() => expect(errorBanner()).toBeInTheDocument());
    const failed = backend.requests[1]!;

    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(backend.requests).toHaveLength(3));
    expect(backend.requests[2]!.toString()).toBe(failed.toString());
    await waitFor(() => expect(status()).toHaveTextContent('2 earthquakes · data as of 21:04:10'));
    expect(errorBanner()).not.toBeInTheDocument();
    expect(markers()).toHaveLength(2);
  });

  it('Try again that fails again shows the error banner again', async () => {
    let fail = false;
    const backend = mockBackend(() => (fail ? { status: 504 } : {}));
    await openNearMe(backend);
    fail = true;
    fireEvent.click(screen.getByRole('button', { name: '24 h' }));
    await waitFor(() => expect(errorBanner()).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(backend.requests).toHaveLength(3));
    await waitFor(() => expect(errorBanner()).toBeInTheDocument());
    expect(markers()).toHaveLength(0);
  });

  it('offline (the request itself fails) behaves the same, and Try again recovers', async () => {
    const backend = await openNearMe();
    const offline: URL[] = [];
    apiServer.use(
      http.get('*/api/earthquakes', ({ request }) => {
        offline.push(new URL(request.url));
        return HttpResponse.error();
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: '30 days' }));
    await waitFor(() => expect(status()).toHaveTextContent('No data shown · USGS unavailable'));
    expect(markers()).toHaveLength(0);
    expect(errorBanner()).toHaveTextContent('Live data from USGS is unavailable right now.');

    // Back online: drop the failing handler; Try again sends the same request to the backend mock.
    apiServer.resetHandlers();
    mockBackend();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(markers()).toHaveLength(2));
    expect(errorBanner()).not.toBeInTheDocument();
    expect(offline).toHaveLength(1);
    expect(backend.requests).toHaveLength(1);
  });
});
