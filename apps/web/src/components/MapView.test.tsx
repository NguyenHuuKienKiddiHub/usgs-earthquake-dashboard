import { render } from '@testing-library/react';
import L from 'leaflet';
import { MapContainer, useMap } from 'react-leaflet';
import { describe, expect, it, vi } from 'vitest';
import { MapClicks } from './MapView';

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
  return { onMapClick, click, setPopupOpen: (open: boolean) => rerender(view(open)) };
}

describe('MapClicks', () => {
  it('reports the clicked point', () => {
    const { onMapClick, click } = renderClicks(false);
    click(35.5, 139.25);
    expect(onMapClick).toHaveBeenCalledWith(35.5, 139.25);
  });

  it('wraps a click on a world copy back into −180..180', () => {
    const { onMapClick, click } = renderClicks(false);
    click(10, 200);
    expect(onMapClick).toHaveBeenCalledWith(10, -160);
  });

  it('while a popup is open the click only closes it; the next click moves the point', () => {
    const { onMapClick, click, setPopupOpen } = renderClicks(true);
    click(1, 2);
    expect(onMapClick).not.toHaveBeenCalled();

    setPopupOpen(false); // Leaflet closed the popup; App cleared the selection
    click(3, 4);
    expect(onMapClick).toHaveBeenCalledOnce();
    expect(onMapClick).toHaveBeenCalledWith(3, 4);
  });
});
