import { act, render } from '@testing-library/react';
import L from 'leaflet';
import { MapContainer, useMap } from 'react-leaflet';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sampleEvents } from '../../test/msw';
import { CLICK_DELAY_MS, MapClicks, MapView, type MapViewProps } from './MapView';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

/** Hands the Leaflet map to the test so it can fire map events as Leaflet would. */
function CaptureMap({ onMap }: { onMap: (map: L.Map) => void }) {
  onMap(useMap());
  return null;
}

function renderClicks(popupOpen: boolean) {
  const onMapClick = vi.fn();
  let map!: L.Map;
  const view = (open: boolean) => (
    <MapContainer center={[20, 0]} zoom={2} style={{ width: 800, height: 600 }}>
      <CaptureMap onMap={(m) => (map = m)} />
      <MapClicks popupOpen={open} onMapClick={onMapClick} />
    </MapContainer>
  );
  const { rerender } = render(view(popupOpen));
  /** Leaflet fires preclick then click for one map click. */
  const click = (lat: number, lng: number) => {
    const latlng = L.latLng(lat, lng);
    map.fire('preclick', { latlng });
    map.fire('click', { latlng });
  };
  /** A double-click: two clicks, then dblclick. */
  const dblclick = (lat: number, lng: number) => {
    click(lat, lng);
    click(lat, lng);
    map.fire('dblclick', { latlng: L.latLng(lat, lng), containerPoint: L.point(400, 300), originalEvent: new MouseEvent('dblclick') });
  };
  return { onMapClick, click, dblclick, setPopupOpen: (open: boolean) => rerender(view(open)) };
}

const wait = (ms = CLICK_DELAY_MS) => act(() => vi.advanceTimersByTime(ms));

describe('MapClicks', () => {
  it('reports the clicked point after the single-click delay', () => {
    const { onMapClick, click } = renderClicks(false);
    click(35.5, 139.25);
    wait(CLICK_DELAY_MS - 1);
    expect(onMapClick).not.toHaveBeenCalled();
    wait(1);
    expect(onMapClick).toHaveBeenCalledWith(35.5, 139.25);
  });

  it('a double-click (zoom) never moves the point', () => {
    const { onMapClick, dblclick } = renderClicks(false);
    dblclick(35.5, 139.25);
    wait(1000);
    expect(onMapClick).not.toHaveBeenCalled();
  });

  it('wraps a click on a world copy back into −180..180', () => {
    const { onMapClick, click } = renderClicks(false);
    click(10, 200);
    wait();
    expect(onMapClick).toHaveBeenCalledWith(10, -160);
  });

  it('while a popup is open the click only closes it; the next click moves the point', () => {
    const { onMapClick, click, setPopupOpen } = renderClicks(true);
    click(1, 2);
    wait();
    expect(onMapClick).not.toHaveBeenCalled();

    setPopupOpen(false); // Leaflet closed the popup; App cleared the selection
    click(3, 4);
    wait();
    expect(onMapClick).toHaveBeenCalledOnce();
    expect(onMapClick).toHaveBeenCalledWith(3, 4);
  });
});

describe('MapView', () => {
  beforeEach(() => {
    // jsdom has no canvas; the quake layer's canvas renderer only needs a context that accepts calls.
    const ctx = new Proxy({}, { get: (_t, key) => (key === 'canvas' ? document.createElement('canvas') : () => undefined) });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as CanvasRenderingContext2D);
  });

  it('with a popup open, a map click only closes it; with none open, it moves the point', () => {
    const onMapClick = vi.fn();
    const props = (selectedId: string | null): MapViewProps => ({
      area: { kind: 'circle', lat: 35.68, lon: 139.69, radiusKm: 100 },
      events: [sampleEvents[0]!],
      loading: false,
      selectedId,
      onSelect: () => {},
      pointIsMine: true,
      onTilesFailedChange: () => {},
      onMapClick,
    });
    const { container, rerender } = render(<MapView {...props('us1')} />);
    const mapEl = container.querySelector('.leaflet-container') as HTMLElement;
    expect(container.querySelector('.leaflet-popup')).not.toBeNull();

    // A DOM click on the map: Leaflet fires preclick (closing the popup) then click.
    mapEl.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }));
    wait();
    expect(onMapClick).not.toHaveBeenCalled();

    rerender(<MapView {...props(null)} />);
    mapEl.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 10, clientY: 10 }));
    wait();
    expect(onMapClick).toHaveBeenCalledOnce();
  });
});
