import type { SearchResult } from '@quake/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, fetchEarthquakes } from './api';
import { Banner } from './components/Banner';
import { EmptyCard } from './components/EmptyCard';
import { FilterPanel, type FieldError } from './components/FilterPanel';
import { Legend } from './components/Legend';
import { LocationCard } from './components/LocationCard';
import { MapView, type SearchArea } from './components/MapView';
import { COPY, statusResult } from './copy';
import { DEFAULT_FILTERS, describeFilters, nextRadius, toSearchRequest, type Filters, type View } from './filters';
import { formatClock, formatCoords, formatCount } from './format';

/** No position within 5 s after the visitor allows → fallback. The browser starts this timer only once permission is granted. */
export const LOCATION_TIMEOUT_MS = 5000;

/** A result together with the view and filters it was searched with. */
interface Shown {
  result: SearchResult;
  view: View;
  filters: Filters;
}

type FetchState =
  | { status: 'idle' }
  | { status: 'loading'; previous: Shown | null }
  | { status: 'done'; shown: Shown }
  | { status: 'error' };

const shownOf = (s: FetchState): Shown | null =>
  s.status === 'done' ? s.shown : s.status === 'loading' ? s.previous : null;

/** Rounded to ~10 m: enough for a 10 km search, and identical positions share the backend cache. */
const round4 = (n: number) => Math.round(n * 1e4) / 1e4;

function startsCollapsed(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 1023.98px)').matches;
}

export function App() {
  const [view, setView] = useState<View>({ kind: 'locating' });
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [fetchState, setFetchState] = useState<FetchState>({ status: 'idle' });
  const [invalid, setInvalid] = useState<FieldError | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(startsCollapsed);
  const [tilesFailed, setTilesFailed] = useState(false);

  // Filters as last set, for callbacks that outlive a render (geolocation answers).
  const filtersRef = useRef(filters);
  // Only the current request may update state; an older one is aborted and its response dropped.
  const requestId = useRef(0);
  const inFlight = useRef<AbortController | null>(null);

  const cancelInFlight = useCallback(() => {
    requestId.current += 1;
    inFlight.current?.abort();
    inFlight.current = null;
  }, []);

  const runSearch = useCallback(
    async (searchView: View, searchFilters: Filters) => {
      // Locating, or a custom range still being entered: nothing to send yet.
      const req = toSearchRequest(searchView, searchFilters, new Date());
      if (!req) {
        // A search still in flight was for other filters: drop it and stop showing "Updating…".
        cancelInFlight();
        setInvalid(null);
        setFetchState((prev) =>
          prev.status !== 'loading' ? prev : prev.previous ? { status: 'done', shown: prev.previous } : { status: 'idle' },
        );
        return;
      }
      cancelInFlight();
      const id = requestId.current;
      const controller = new AbortController();
      inFlight.current = controller;
      setSelectedId(null); // a new search closes the popup
      setFetchState((prev) => ({ status: 'loading', previous: shownOf(prev) }));
      try {
        const result = await fetchEarthquakes(req, controller.signal);
        if (id !== requestId.current) return;
        setInvalid(null);
        setFetchState({ status: 'done', shown: { result, view: searchView, filters: searchFilters } });
      } catch (err) {
        if (id !== requestId.current) return;
        if (err instanceof ApiError && err.status === 400 && err.body) {
          // Rejected filters (R9): the message goes under its field and the last valid result stays.
          setInvalid({ field: err.body.field ?? 'mode', message: err.body.error });
          setFetchState((prev) =>
            prev.status === 'loading' && prev.previous ? { status: 'done', shown: prev.previous } : { status: 'idle' },
          );
        } else {
          // The USGS-unavailable banner and retry are story 3; here the status line says no data is shown.
          setInvalid(null);
          setFetchState({ status: 'error' });
        }
      } finally {
        if (inFlight.current === controller) inFlight.current = null;
      }
    },
    [cancelInFlight],
  );

  const requestPosition = useCallback(() => {
    const fallback = () => {
      const world: View = { kind: 'world' };
      setView(world);
      void runSearch(world, filtersRef.current);
    };
    const geo = typeof navigator !== 'undefined' ? navigator.geolocation : undefined;
    if (!geo) {
      queueMicrotask(fallback);
      return;
    }
    geo.getCurrentPosition(
      (position) => {
        const mine: View = {
          kind: 'circle',
          lat: round4(position.coords.latitude),
          lon: round4(position.coords.longitude),
          mine: true,
        };
        setView(mine);
        void runSearch(mine, filtersRef.current);
      },
      fallback, // denied, unavailable or timed out
      { timeout: LOCATION_TIMEOUT_MS },
    );
  }, [runSearch]);

  const useMyLocation = useCallback(() => {
    cancelInFlight(); // any search still in flight is now stale
    setView({ kind: 'locating' });
    setFetchState({ status: 'idle' });
    setInvalid(null);
    setSelectedId(null);
    requestPosition();
  }, [cancelInFlight, requestPosition]);

  /** A settled filter change: every valid change searches by itself (no Apply button). */
  const changeFilters = (patch: Partial<Filters>) => {
    const next = { ...filtersRef.current, ...patch };
    filtersRef.current = next;
    setFilters(next);
    void runSearch(view, next);
  };

  /** A map click moves the search point (and leaves the worldwide fallback); MapView skips the click that closes a popup. */
  const moveSearchPoint = (lat: number, lon: number) => {
    if (view.kind === 'locating') return;
    const point: View = { kind: 'circle', lat: round4(lat), lon: round4(lon), mine: false };
    setView(point);
    void runSearch(point, filtersRef.current);
  };

  // Ask for location once on open (guarded against StrictMode's double effect run).
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    requestPosition();
  }, [requestPosition]);

  useEffect(() => () => inFlight.current?.abort(), []);

  // Esc closes the popup wherever focus is.
  useEffect(() => {
    if (!selectedId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedId(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [selectedId]);

  const shown = shownOf(fetchState);
  const result = shown?.result ?? null;
  const loading = fetchState.status === 'loading';
  const locating = view.kind === 'locating';
  const world = view.kind === 'world';
  const pointIsMine = view.kind !== 'circle' || view.mine;

  const area: SearchArea | null =
    view.kind === 'circle'
      ? { kind: 'circle', lat: view.lat, lon: view.lon, radiusKm: filters.radiusKm }
      : world
        ? { kind: 'world' }
        : null;

  // Without a count to follow, the text drops its leading " · " separator.
  const notApplied = invalid ? (
    <span className="status-invalid">
      {result ? COPY['status.not-applied'] : COPY['status.not-applied'].replace(/^ · /, '')}
    </span>
  ) : null;
  const status = locating ? (
    COPY['status.locating']
  ) : loading ? (
    COPY['status.loading']
  ) : fetchState.status === 'error' ? (
    <>
      <strong>{COPY['status.error'].strong}</strong>
      {COPY['status.error'].rest}
    </>
  ) : (
    <>
      {result && <StatusResult result={result} />}
      {notApplied}
    </>
  );

  // Hidden while a filter is invalid: its widen buttons would resend the rejected filter.
  // Also hidden while the current filters cannot form a request (Custom without both dates): widening would send nothing.
  const showEmpty =
    !invalid &&
    fetchState.status === 'done' &&
    fetchState.shown.result.events.length === 0 &&
    toSearchRequest(view, filters, new Date()) !== null;
  const fallbackBanner = COPY['banner.fallback'];

  return (
    <div className="app">
      <FilterPanel
        title={world ? COPY['title.world'] : pointIsMine ? COPY['title.near-me'] : COPY['title.point']}
        status={status}
        busy={locating || loading}
        collapsed={collapsed}
        onToggleCollapsed={() => setCollapsed((c) => !c)}
        point={
          view.kind === 'world'
            ? COPY['point.world']
            : view.kind === 'circle'
              ? { name: view.mine ? 'Your location' : 'Chosen point', detail: formatCoords(view.lat, view.lon) }
              : { name: 'Your location', detail: '—' }
        }
        world={world}
        locating={locating}
        onUseMyLocation={useMyLocation}
        filters={filters}
        onChange={changeFilters}
        error={invalid}
      >
        {showEmpty && (
          <EmptyCard
            description={describeFilters(fetchState.shown.view, fetchState.shown.filters)}
            nextRadiusKm={view.kind === 'circle' ? nextRadius(filters.radiusKm) : null}
            canWidenTime={filters.period !== '30d' && filters.period !== 'custom'}
            onWidenRadius={(radiusKm) => changeFilters({ radiusKm })}
            onWidenTime={() => changeFilters({ period: '30d' })}
          />
        )}
      </FilterPanel>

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
        pointIsMine={pointIsMine}
        onTilesFailedChange={setTilesFailed}
        onMapClick={moveSearchPoint}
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
