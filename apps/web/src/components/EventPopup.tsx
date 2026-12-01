import type { SlimEvent } from '@quake/shared';
import { useEffect, useRef } from 'react';
import { COPY, popupDistance } from '../copy';
import { formatDepth, formatEventTime, formatKm, formatMag } from '../format';
import { haversineKm, type LatLon } from '../geo';
import { magBadgeInk, magColor } from '../magnitude';

interface Props {
  event: SlimEvent;
  /** Search point; null in the worldwide view, which hides the distance row. */
  origin: LatLon | null;
  /** The search point is the visitor's own position. */
  originIsMine: boolean;
  onClose: () => void;
}

/** Content of the event popup (criterion 5); MapView anchors it above the marker. */
export function EventPopup({ event, origin, originIsMine, onClose }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, [event.id]);

  return (
    <div className="event-popup" role="dialog" aria-label="Earthquake details">
      <div className="pop-head">
        <span className="mag-badge" style={{ background: magColor(event.mag), color: magBadgeInk(event.mag) }}>
          {formatMag(event.mag)}
        </span>
        <div className="pop-place">{event.place ?? 'Unknown place'}</div>
        <button ref={closeRef} type="button" className="pop-close" aria-label="Close details" onClick={onClose}>
          ×
        </button>
      </div>
      <dl className="pop-rows">
        <dt>Time</dt>
        <dd>{formatEventTime(event.time)}</dd>
        <dt>Depth</dt>
        <dd>{formatDepth(event.depthKm)}</dd>
        {origin && (
          <>
            <dt>Distance</dt>
            <dd>{popupDistance(formatKm(haversineKm(origin, event)), originIsMine)}</dd>
          </>
        )}
      </dl>
      <a className="pop-link" href={event.url} target="_blank" rel="noopener noreferrer">
        {COPY['popup.link']}
      </a>
    </div>
  );
}
