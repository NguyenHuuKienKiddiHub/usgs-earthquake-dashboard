import type { Period, SearchResult } from '@quake/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchEarthquakes, type SearchRequest } from './api';
import { Banner } from './components/Banner';
import { FilterPanel } from './components/FilterPanel';
import { Legend } from './components/Legend';
import { LocationCard } from './components/LocationCard';
import { MapView, type SearchArea } from './components/MapView';
import { COPY, statusResult } from './copy';
import { formatClock, formatCoords, formatCount } from './format';

/** Story 1 searches with the defaults only; story 2 makes them editable. */
export const DEFAULT_FILTERS = { radiusKm: 100, period: '7d' as Period, minMag: 2.5, maxMag: 10 };
/** No position within 5 s after the visitor allows → fallback. The browser starts this timer only once permission is granted. */
export const LOCATION_TIMEOUT_MS = 5000;

const PERIOD_LABELS: Record<Period, string> = {
  '24h': 'Last 24 hours',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  custom: 'Custom',
};

type View = { kind: 'locating' } | { kind: 'circle'; lat: number; lon: number } | { kind: 'world' };

type FetchState =
  | { status: 'idle' }
  | { status: 'loading'; previous: SearchResult | null }
  | { status: 'done'; result: SearchResult }
  | { status: 'error' };

const resultOf = (s: FetchState): SearchResult | null =>
  s.status === 'done' ? s.result : s.status === 'loading' ? s.previous : null;

/** Rounded to ~10 m: enough for a 10 km search, and identical positions share the backend cache. */
const round4 = (n: number) => Math.round(n * 1e4) / 1e4;

function startsCollapsed(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 1023.98px)').matches;
}

export function App() {
  const [view, setView] = useState<View>({ kind: 'locating' });
  const [fetchState, setFetchState] = useState<FetchState>({ status: 'idle' });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(startsCollapsed);
  const [tilesFailed, setTilesFailed] = useState(false);

  // Only the current request may update state; a response from an older one is dropped.
  const requestId = useRef(0);

  const runSearch = useCallback(async (req: SearchRequest) => {
    const id = ++requestId.current;
    setSelectedId(null); // a new search closes the popup
    setFetchState((prev) => ({ status: 'loading', previous: resultOf(prev) }));
    try {
      const result = await fetchEarthquakes(req);
      if (id === requestId.current) setFetchState({ status: 'done', result });
    } catch {
      // The USGS-unavailable banner and retry are story 3; here the status line says no data is shown.
      if (id === requestId.current) setFetchState({ status: 'error' });
    }
  }, []);

  const requestPosition = useCallback(() => {
    const { minMag, maxMag, period, radiusKm } = DEFAULT_FILTERS;
    const fallback = () => {
      setView({ kind: 'world' });
      void runSearch({ mode: 'world', period, minMag, maxMag });
    };
    const geo = typeof navigator !== 'undefined' ? navigator.geolocation : undefined;
    if (!geo) {
      queueMicrotask(fallback);
      return;
    }
    geo.getCurrentPosition(
      (position) => {
        const lat = round4(position.coords.latitude);
        const lon = round4(position.coords.longitude);
        setView({ kind: 'circle', lat, lon });
        void runSearch({ mode: 'circle', lat, lon, radiusKm, period, minMag, maxMag });
      },
      fallback, // denied, unavailable or timed out
      { timeout: LOCATION_TIMEOUT_MS },
    );
  }, [runSearch]);

  const useMyLocation = useCallback(() => {
    requestId.current += 1; // any search still in flight is now stale
    setView({ kind: 'locating' });
    setFetchState({ status: 'idle' });
    setSelectedId(null);
    requestPosition();
  }, [requestPosition]);

  // Ask for location once on open (guarded against StrictMode's double effect run).
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    requestPosition();
  }, [requestPosition]);

  // Esc closes the popup wherever focus is.
  useEffect(() => {
    if (!selectedId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedId(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [selectedId]);

  const result = resultOf(fetchState);
  const loading = fetchState.status === 'loading';
  const locating = view.kind === 'locating';
  const world = view.kind === 'world';

  const area: SearchArea | null =
    view.kind === 'circle'
      ? { kind: 'circle', lat: view.lat, lon: view.lon, radiusKm: DEFAULT_FILTERS.radiusKm }
      : world
        ? { kind: 'world' }
        : null;

  const status = locating ? (
    COPY['status.locating']
  ) : loading ? (
    COPY['status.loading']
  ) : fetchState.status === 'error' ? (
    <>
      <strong>{COPY['status.error'].strong}</strong>
      {COPY['status.error'].rest}
    </>
  ) : result ? (
    <StatusResult result={result} />
  ) : null;

  const fallbackBanner = COPY['banner.fallback'];

  return (
    <div className="app">
      <FilterPanel
        title={world ? COPY['title.world'] : COPY['title.near-me']}
        status={status}
        busy={locating || loading}
        collapsed={collapsed}
        onToggleCollapsed={() => setCollapsed((c) => !c)}
        point={
          world
            ? COPY['point.world']
            : view.kind === 'circle'
              ? { name: 'Your location', detail: formatCoords(view.lat, view.lon) }
              : { name: 'Your location', detail: '—' }
        }
        world={world}
        radiusLabel={`${formatCount(DEFAULT_FILTERS.radiusKm)} km`}
        periodLabel={PERIOD_LABELS[DEFAULT_FILTERS.period]}
        magnitudeLabel={`M${DEFAULT_FILTERS.minMag.toFixed(1)}–${DEFAULT_FILTERS.maxMag}`}
        locating={locating}
        onUseMyLocation={useMyLocation}
      />

      <div className="overlays">
        {locating && <LocationCard />}
        {world && (
          <Banner tone="info">
            {fallbackBanner.before}
            <strong>{fallbackBanner.strong}</strong>
            {fallbackBanner.after}
          </Banner>
        )}
      </div>

      <MapView
        area={area}
        events={locating ? [] : (result?.events ?? [])}
        loading={loading}
        selectedId={selectedId}
        onSelect={setSelectedId}
        pointIsMine
        onTilesFailedChange={setTilesFailed}
      />

      <Legend />
      {tilesFailed && <div className="tiles-note">{COPY['tiles.failed']}</div>}
    </div>
  );
}

function StatusResult({ result }: { result: SearchResult }) {
  const n = result.events.length;
  const { strong, rest } = statusResult(formatCount(n), n === 1, formatClock(new Date(result.fetchedAt)));
  return (
    <>
      <strong>{strong}</strong>
      <span className="status-time">{rest}</span>
    </>
  );
}
