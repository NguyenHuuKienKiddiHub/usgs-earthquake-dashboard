import type { SlimEvent } from '@quake/shared';
import L from 'leaflet';
import { useEffect, useMemo, useRef } from 'react';
import {
  AttributionControl,
  Circle,
  CircleMarker,
  MapContainer,
  Pane,
  Popup,
  ScaleControl,
  TileLayer,
  useMap,
  useMapEvents,
  ZoomControl,
} from 'react-leaflet';
import { COPY } from '../copy';
import { magRadius } from '../magnitude';
import { EventPopup } from './EventPopup';
import { QuakeLayer } from './QuakeLayer';

export type SearchArea = { kind: 'circle'; lat: number; lon: number; radiusKm: number } | { kind: 'world' };

export interface MapViewProps {
  /** null while asking for location: world view, no circle. */
  area: SearchArea | null;
  events: SlimEvent[];
  loading: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** The search point is the visitor's own position. */
  pointIsMine: boolean;
  onTilesFailedChange: (failed: boolean) => void;
  /** A click on the map itself (not a marker, not a control) while no popup is open. */
  onMapClick: (lat: number, lon: number) => void;
}

const WORLD_CENTER: L.LatLngTuple = [20, 0];
const WORLD_ZOOM = 2;
const PRIMARY = '#1F5FAD';

export function MapView(props: MapViewProps) {
  const { area, events, loading, selectedId, onSelect, pointIsMine, onTilesFailedChange, onMapClick } = props;
  const selected = useMemo(() => events.find((e) => e.id === selectedId) ?? null, [events, selectedId]);
  const selectedPos = useMemo<L.LatLngTuple | null>(() => (selected ? [selected.lat, selected.lon] : null), [selected]);
  const circle = area?.kind === 'circle' ? area : null;

  return (
    <MapContainer
      className="map"
      center={WORLD_CENTER}
      zoom={WORLD_ZOOM}
      minZoom={2}
      worldCopyJump
      zoomControl={false}
      attributionControl={false}
    >
      <OsmTiles onTilesFailedChange={onTilesFailedChange} />
      <AttributionControl position="bottomright" prefix={false} />
      <ScaleControl position="bottomright" imperial={false} />
      <ZoomControl position="topright" />
      <FitToArea area={area} />
      <MapClicks popupOpen={selected !== null} onMapClick={onMapClick} />

      <Pane name="search-area" style={{ zIndex: 390 }}>
        {circle && (
          <Circle
            center={[circle.lat, circle.lon]}
            radius={circle.radiusKm * 1000}
            interactive={false}
            pathOptions={{ color: PRIMARY, weight: 2, dashArray: '6 4', fillColor: PRIMARY, fillOpacity: 0.07 }}
          />
        )}
      </Pane>

      <QuakeLayer events={events} dimmed={loading} selectedId={selectedId} onSelect={onSelect} />

      <Pane name="search-point" style={{ zIndex: 450 }}>
        {circle && (
          <CircleMarker
            center={[circle.lat, circle.lon]}
            radius={7}
            interactive={false}
            pathOptions={{ color: '#FFFFFF', weight: 3, fillColor: PRIMARY, fillOpacity: 1 }}
          />
        )}
      </Pane>

      {selected && selectedPos && (
        <Popup
          key={selected.id}
          position={selectedPos}
          offset={[0, -magRadius(selected.mag)]}
          closeButton={false}
          {...popupPadding()}
          minWidth={262}
          maxWidth={262}
          eventHandlers={{ remove: () => onSelect(null) }}
        >
          <EventPopup
            event={selected}
            origin={circle ? { lat: circle.lat, lon: circle.lon } : null}
            originIsMine={pointIsMine}
            onClose={() => onSelect(null)}
          />
        </Popup>
      )}
    </MapContainer>
  );
}

/**
 * OSM tiles as they come (C4): only the visible map is requested, no prefetching.
 * Reports failure when a round of tile loading produced errors and no tile at all.
 */
function OsmTiles({ onTilesFailedChange }: { onTilesFailedChange: (failed: boolean) => void }) {
  const counts = useRef({ loaded: 0, failed: 0 });
  const report = () => onTilesFailedChange(counts.current.failed > 0 && counts.current.loaded === 0);
  return (
    <TileLayer
      url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      attribution={COPY.attribution}
      maxZoom={19}
      eventHandlers={{
        loading: () => {
          counts.current = { loaded: 0, failed: 0 };
        },
        tileload: () => {
          counts.current.loaded += 1;
          report();
        },
        tileerror: () => {
          counts.current.failed += 1;
          report();
        },
      }}
    />
  );
}

/**
 * Auto-pan keeps the popup clear of the floating panel and the top-centre banner (≥ 1024 px),
 * or of the collapsed panel header and full-width banners below it; same insets as FitToArea.
 */
function popupPadding(): { autoPanPaddingTopLeft: L.PointTuple; autoPanPaddingBottomRight: L.PointTuple } {
  const wide = window.innerWidth >= 1024;
  return {
    autoPanPaddingTopLeft: wide ? [392, 96] : [16, 160],
    autoPanPaddingBottomRight: [64, 48],
  };
}

/** A single click waits this long so a double-click (zoom) can cancel it. */
export const CLICK_DELAY_MS = 250;

/**
 * Map clicks move the search point. While a popup is open, a click only closes it (Leaflet's
 * closePopupOnClick); the next click moves the point. Leaflet closes the popup on `preclick`, so
 * whether one was open is captured there, before `click`. Marker clicks do not bubble to the map,
 * and Leaflet fires no click after a drag, so panning never moves the point. Leaflet also fires
 * `click` for each click of a double-click, so a click is delayed and `dblclick` cancels it:
 * double-click zoom never moves the point or searches.
 */
export function MapClicks({ popupOpen, onMapClick }: { popupOpen: boolean; onMapClick: (lat: number, lon: number) => void }) {
  const popupOpenRef = useRef(popupOpen);
  const popupWasOpen = useRef(false);
  const onMapClickRef = useRef(onMapClick);
  const pending = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    popupOpenRef.current = popupOpen;
    onMapClickRef.current = onMapClick;
  });
  useEffect(() => () => clearTimeout(pending.current), []);

  useMapEvents({
    preclick: () => {
      popupWasOpen.current = popupOpenRef.current;
    },
    click: (e) => {
      if (popupWasOpen.current) {
        popupWasOpen.current = false;
        return;
      }
      // worldCopyJump lets the visitor click a copy of the world east or west of ±180°.
      const { lat, lng } = e.latlng.wrap();
      clearTimeout(pending.current);
      pending.current = setTimeout(() => onMapClickRef.current(lat, lng), CLICK_DELAY_MS);
    },
    dblclick: () => {
      clearTimeout(pending.current);
    },
  });
  return null;
}

/** Fits the circle into the part of the map the panel does not cover, after every change of point or radius. */
function FitToArea({ area }: { area: SearchArea | null }) {
  const map = useMap();
  const key = area?.kind === 'circle' ? `${area.lat},${area.lon},${area.radiusKm}` : 'world';

  useEffect(() => {
    if (area?.kind !== 'circle') {
      map.setView(WORLD_CENTER, WORLD_ZOOM);
      return;
    }
    const wide = map.getContainer().clientWidth >= 1024;
    const bounds = L.latLng(area.lat, area.lon).toBounds(area.radiusKm * 2000);
    map.fitBounds(bounds, {
      paddingTopLeft: wide ? [392, 16] : [16, 96],
      paddingBottomRight: [16, 48],
    });
    // Only the point and radius (the key) move the map; pan and zoom never search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);

  return null;
}
