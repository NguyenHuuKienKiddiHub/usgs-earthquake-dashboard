import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { apiServer, mockSearch, sampleEvents } from '../test/msw';
import { App, LOCATION_TIMEOUT_MS } from './App';
import type { MapViewProps } from './components/MapView';

// Leaflet needs a real layout and canvas; App tests replace the map with a probe that exposes its props.
vi.mock('./components/MapView', () => ({
  MapView: (props: MapViewProps) => (
    <div
      data-testid="map"
      data-area={props.area ? JSON.stringify(props.area) : 'none'}
      data-loading={String(props.loading)}
      data-selected={props.selectedId ?? ''}
    >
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

    expect(screen.getByText('100 km')).toBeInTheDocument();
    expect(screen.getByText('Last 7 days')).toBeInTheDocument();
    expect(screen.getByText('M2.5–10')).toBeInTheDocument();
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
