import type { ReactNode } from 'react';
import { COPY } from '../copy';

export interface FilterPanelProps {
  title: string;
  /** Status line content (polite live region). */
  status: ReactNode;
  /** Loading bar under the header. */
  busy: boolean;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  point: { name: string; detail: string };
  /** Worldwide fallback: radius disabled with its hint. */
  world: boolean;
  radiusLabel: string;
  periodLabel: string;
  magnitudeLabel: string;
  locating: boolean;
  onUseMyLocation: () => void;
}

/**
 * Floating filter panel. In this story the filter values are read-only; story 2 turns them into
 * controls that change the search.
 */
export function FilterPanel(props: FilterPanelProps) {
  const { collapsed } = props;
  return (
    <aside className={`panel${collapsed ? ' collapsed' : ''}`} aria-label="Search filters and results">
      <div className="panel-head">
        <div className="panel-head-text">
          <h1>{props.title}</h1>
          <div className="status" aria-live="polite">
            {props.status}
          </div>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-expanded={!collapsed}
          aria-controls="panel-body"
          aria-label={collapsed ? 'Show filters' : 'Hide filters'}
          title={collapsed ? 'Show filters' : 'Hide filters'}
          onClick={props.onToggleCollapsed}
        >
          <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
            <path
              d={collapsed ? 'M3 5l4 4 4-4' : 'M3 9l4-4 4 4'}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
        <div className={`progress${props.busy ? ' on' : ''}`} data-testid="loading-bar" aria-hidden="true" />
      </div>

      <div className="panel-body" id="panel-body" hidden={collapsed}>
        <div className="field">
          <div className="field-label">Search point</div>
          <div className="point-row">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="point-icon">
              <circle cx="8" cy="8" r="5" fill="#1F5FAD" stroke="#FFFFFF" strokeWidth="2" />
            </svg>
            <div>
              <div className="point-name">{props.point.name}</div>
              <div className="point-coords">{props.point.detail}</div>
            </div>
            <button type="button" className="btn" onClick={props.onUseMyLocation} disabled={props.locating}>
              Use my location
            </button>
          </div>
          {props.world && <div className="hint">{COPY['radius.world-hint']}</div>}
        </div>

        <div className="field">
          <div className="field-label">
            <span>Radius</span>
            <span className={`field-value${props.world ? ' value-disabled' : ''}`} aria-disabled={props.world || undefined}>
              {props.world ? '—' : props.radiusLabel}
            </span>
          </div>
        </div>

        <div className="field">
          <div className="field-label">
            <span>Time</span>
            <span className="field-value">{props.periodLabel}</span>
          </div>
        </div>

        <div className="field">
          <div className="field-label">
            <span>Magnitude</span>
            <span className="field-value">{props.magnitudeLabel}</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
