import { COPY, emptyBody, widenRadius } from '../copy';
import { formatCount } from '../format';

interface Props {
  /** The searched filters in words, e.g. "M2.5+ within 100 km in the last 7 days". */
  description: string;
  /** Next radius step, or null when hidden (at 1,000 km or worldwide). */
  nextRadiusKm: number | null;
  /** Offer "Last 30 days" (hidden at 30 days or Custom). */
  canWidenTime: boolean;
  onWidenRadius: (radiusKm: number) => void;
  onWidenTime: () => void;
}

/** Empty result (R6): names the active filters and offers one-click widenings. */
export function EmptyCard({ description, nextRadiusKm, canWidenTime, onWidenRadius, onWidenTime }: Props) {
  return (
    <section className="result-card" aria-labelledby="empty-title">
      <h2 id="empty-title">{COPY['empty.title']}</h2>
      <p>{emptyBody(description)}</p>
      {(nextRadiusKm !== null || canWidenTime) && (
        <div className="result-actions">
          {nextRadiusKm !== null && (
            <button type="button" className="btn btn-primary" onClick={() => onWidenRadius(nextRadiusKm)}>
              {widenRadius(formatCount(nextRadiusKm))}
            </button>
          )}
          {canWidenTime && (
            <button type="button" className="btn" onClick={onWidenTime}>
              {COPY['empty.widen-time']}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
