import type { SlimEvent } from '@quake/shared';
import L from 'leaflet';
import { useEffect, useMemo, useRef } from 'react';
import { useMap } from 'react-leaflet';
import { formatMag } from '../format';
import { magColor, magRadius } from '../magnitude';

const INK = '#1B2430';
const FILL_OPACITY = 0.85;
const DIMMED = 0.35;

interface Props {
  events: SlimEvent[];
  /** Previous markers stay at 35 % opacity while a search is in flight. */
  dimmed: boolean;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/**
 * Quake markers drawn imperatively on one canvas renderer. Canvas paints in add order, so adding
 * markers in ascending magnitude puts the larger events on top; it also scales to 20,000 markers.
 */
export function QuakeLayer({ events, dimmed, selectedId, onSelect }: Props) {
  const map = useMap();
  const renderer = useMemo(() => L.canvas({ padding: 0.5 }), []);
  const groupRef = useRef<L.LayerGroup | null>(null);
  const markersRef = useRef(new Map<string, L.CircleMarker>());
  const onSelectRef = useRef(onSelect);
  const styleRef = useRef({ dimmed, selectedId });

  useEffect(() => {
    onSelectRef.current = onSelect;
    styleRef.current = { dimmed, selectedId };
  });

  useEffect(() => {
    const group = L.layerGroup().addTo(map);
    groupRef.current = group;
    return () => {
      group.remove();
      groupRef.current = null;
    };
  }, [map]);

  useEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    const markers = markersRef.current;
    group.clearLayers();
    markers.clear();

    const sorted = [...events].sort((a, b) => a.mag - b.mag);
    for (const event of sorted) {
      const marker = L.circleMarker([event.lat, event.lon], {
        renderer,
        radius: magRadius(event.mag),
        fillColor: magColor(event.mag),
        ...strokeStyle(false, styleRef.current.dimmed),
        bubblingMouseEvents: false,
      });
      marker.bindTooltip(formatMag(event.mag), { direction: 'top', offset: [0, -magRadius(event.mag)] });
      marker.on('click', () => onSelectRef.current(event.id));
      marker.on('mouseover', () => marker.setStyle({ color: INK, weight: 2 }));
      marker.on('mouseout', () =>
        marker.setStyle(strokeStyle(styleRef.current.selectedId === event.id, styleRef.current.dimmed)),
      );
      marker.addTo(group);
      markers.set(event.id, marker);
    }
  }, [events, renderer]);

  useEffect(() => {
    for (const [id, marker] of markersRef.current) {
      marker.setStyle(strokeStyle(id === selectedId, dimmed));
    }
    if (selectedId) markersRef.current.get(selectedId)?.bringToFront();
  }, [events, dimmed, selectedId]);

  return null;
}

function strokeStyle(selected: boolean, dimmed: boolean): L.PathOptions {
  const opacity = dimmed ? DIMMED : 1;
  return {
    color: selected ? INK : '#FFFFFF',
    weight: selected ? 2.5 : 1.2,
    opacity,
    fillOpacity: FILL_OPACITY * opacity,
  };
}
