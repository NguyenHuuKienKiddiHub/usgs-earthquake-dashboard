import type { SearchResult } from '@quake/shared';
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, fetchEarthquakes, type SearchRequest } from './api';
import { Banner } from './components/Banner';
import { EmptyCard } from './components/EmptyCard';
import { FilterPanel, type FieldError } from './components/FilterPanel';
import { Legend } from './components/Legend';
import { LocationCard } from './components/LocationCard';
import { MapView, type SearchArea } from './components/MapView';
import { capAction, capBanner, COPY, statusCapped, statusResult } from './copy';
import { DEFAULT_FILTERS, describeFilters, nextRadius, toSearchRequest, type Filters, type View } from './filters';
import { formatClock, formatCoords, formatCount, formatMag } from './format';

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
  /** USGS errored, timed out or the request failed: no markers, nothing older than the TTL (C2). */
  | { status: 'error' };

/** A request exactly as sent, with the view and filters it came from; Try again resends it unchanged. */
interface Sent {
  req: SearchRequest;
  view: View;
  filters: Filters;
}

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
  // The last request sent, so Try again repeats exactly what failed (not the filters as they are now).
  const lastSent = useRef<Sent | null>(null);

  const cancelInFlight = useCallback(() => {
    requestId.current += 1;
    inFlight.current?.abort();
    inFlight.current = null;
  }, []);

  const send = useCallback(
    async ({ req, view: searchView, filters: searchFilters }: Sent) => {
      cancelInFlight();
      lastSent.current = { req, view: searchView, filters: searchFilters };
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
          // USGS error or timeout (502/504), any other failure, or offline (fetch rejects):
          // all markers go, the error banner offers Try again (R8, FR-12).
          setInvalid(null);
          setFetchState({ status: 'error' });
        }
      } finally {
        if (inFlight.current === controller) inFlight.current = null;
      }
    },
    [cancelInFlight],
  );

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
      await send({ req, view: searchView, filters: searchFilters });
    },
    [cancelInFlight, send],
  );

  /** Try again: resend the request that failed, unchanged. */
  const retry = () => {
    if (lastSent.current) void send(lastSent.current);
  };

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
      {result && (result.capped ? <StatusCapped result={result} /> : <StatusResult result={result} />)}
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
  // Capped (C3): both exact numbers and the magnitude from which the result is complete.
  const capped = fetchState.status === 'done' && fetchState.shown.result.capped ? fetchState.shown : null;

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
        {capped && <CapBanner shown={capped} onNarrow={(minMag) => changeFilters({ minMag })} />}
        {fetchState.status === 'error' && (
          <Banner tone="error" action={{ label: COPY['banner.error.action'], onClick: retry }}>
            {COPY['banner.error']}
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

function StatusCapped({ result }: { result: SearchResult }) {
  const { strong, rest } = statusCapped(
    formatCount(result.events.length),
    formatCount(result.total),
    formatClock(new Date(result.fetchedAt)),
  );
  return (
    <>
      <strong>{strong}</strong>
      <span className="status-time">{rest}</span>
    </>
  );
}

/**
 * `banner.cap` with its narrow action. The action sets Min to the complete-from magnitude (Max
 * unchanged); it is hidden when that would put Min above Max, which no valid search allows.
 */
function CapBanner({ shown, onNarrow }: { shown: Shown; onNarrow: (minMag: number) => void }) {
  const { result, filters } = shown;
  const from = result.completeFromMag;
  const mag = from === null ? null : formatMag(from);
  const segments = capBanner(formatCount(result.events.length), formatCount(result.total), mag);
  const action =
    from !== null && mag !== null && from <= filters.maxMag
      ? { label: capAction(mag), onClick: () => onNarrow(from) }
      : undefined;
  return (
    <Banner tone="warn" action={action}>
      {segments.map((seg, i) => (seg.strong ? <strong key={i}>{seg.text}</strong> : <Fragment key={i}>{seg.text}</Fragment>))}
    </Banner>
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
