import type { Period } from '@quake/shared';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { COPY } from '../copy';
import { MAG_MAX, MAG_MIN, MIN_DAY, RADIUS_MAX_KM, RADIUS_MIN_KM, type Filters } from '../filters';
import { formatCount } from '../format';

/** Debounce per control (EXPERIENCE.md#interaction-primitives); presets and buttons are immediate. */
export const SLIDER_DEBOUNCE_MS = 300;
export const TYPING_DEBOUNCE_MS = 450;

/** A backend validation message and the request field it belongs to. */
export interface FieldError {
  field: string;
  message: string;
}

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
  locating: boolean;
  onUseMyLocation: () => void;
  filters: Filters;
  /** Called with a settled change: after the control's debounce, or at once for presets and buttons. */
  onChange: (patch: Partial<Filters>) => void;
  /** Backend message for the last rejected search, shown under its field. */
  error: FieldError | null;
  /** Shown under the filters (the empty card). */
  children?: ReactNode;
}

const PERIOD_OPTIONS: { value: Period; label: string }[] = [
  { value: '24h', label: '24 h' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: 'custom', label: 'Custom' },
];

const QUICK_PICKS: { label: string; minMag: number }[] = [
  { label: 'All', minMag: -1 },
  { label: 'Felt (2.5+)', minMag: 2.5 },
  { label: 'Strong (4.5+)', minMag: 4.5 },
];

/** Which panel field shows a backend message for each request field. */
function errorSection(field: string): 'point' | 'radius' | 'time' | 'magnitude' {
  if (field === 'radiusKm') return 'radius';
  if (field === 'period' || field === 'start' || field === 'end') return 'time';
  if (field === 'minMag' || field === 'maxMag') return 'magnitude';
  return 'point';
}

/** Floating filter panel: the controls are controlled by `filters`; local state only holds unsettled input. */
export function FilterPanel(props: FilterPanelProps) {
  const { collapsed, error, world } = props;
  const section = error ? errorSection(error.field) : null;
  const errorFor = (s: typeof section) => (error && section === s ? error.message : null);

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
          <div className="hint">{world ? COPY['radius.world-hint'] : COPY['point.hint']}</div>
          <FieldMessage id="point-error" message={errorFor('point')} />
        </div>

        <RadiusField
          value={props.filters.radiusKm}
          disabled={world}
          invalid={error?.field === 'radiusKm'}
          message={errorFor('radius')}
          onChange={(radiusKm) => props.onChange({ radiusKm })}
        />

        <TimeField filters={props.filters} error={section === 'time' ? error : null} onChange={props.onChange} />

        <MagnitudeField
          minMag={props.filters.minMag}
          maxMag={props.filters.maxMag}
          error={section === 'magnitude' ? error : null}
          onChange={props.onChange}
        />

        {props.children}
      </div>
    </aside>
  );
}

function FieldMessage({ id, message }: { id: string; message: string | null }) {
  if (!message) return null;
  return (
    <div className="field-error" id={id} role="alert">
      <span aria-hidden="true">⚠</span>
      <span>{message}</span>
    </div>
  );
}

/**
 * Runs the latest `fn` `ms` after the last `schedule`; `cancel` drops a pending call and says
 * whether there was one. Cleared on unmount.
 */
function useDebounced<A extends unknown[]>(fn: (...args: A) => void, ms: number) {
  const fnRef = useRef(fn);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => {
    fnRef.current = fn;
  });
  useEffect(() => () => clearTimeout(timer.current), []);
  return useMemo(
    () => ({
      schedule: (...args: A) => {
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          timer.current = undefined;
          fnRef.current(...args);
        }, ms);
      },
      cancel: (): boolean => {
        const pending = timer.current !== undefined;
        clearTimeout(timer.current);
        timer.current = undefined;
        return pending;
      },
    }),
    [ms],
  );
}

/**
 * Local copy of a controlled value for unsettled input. It follows `value` whenever `value` changes
 * from outside (a quick pick, a widen button), unless `same` says the local text already means it.
 */
function useLocal<T, L>(value: T, toLocal: (v: T) => L, same: (local: L, v: T) => boolean = () => false) {
  const [local, setLocal] = useState(() => toLocal(value));
  const [seen, setSeen] = useState(value);
  if (!Object.is(seen, value)) {
    setSeen(value);
    if (!same(local, value)) setLocal(toLocal(value));
  }
  return [local, setLocal] as const;
}

function RadiusField(props: {
  value: number;
  disabled: boolean;
  invalid: boolean;
  message: string | null;
  onChange: (radiusKm: number) => void;
}) {
  const [local, setLocal] = useLocal(props.value, (v) => v);
  const debounced = useDebounced(props.onChange, SLIDER_DEBOUNCE_MS);

  return (
    <div className="field">
      <label className="field-label" htmlFor="radius">
        <span>Radius</span>
        {/* A plain span, not <output>: its implicit live region would announce every slider step. */}
        <span className={`field-value${props.disabled ? ' value-disabled' : ''}`} aria-hidden="true">
          {props.disabled ? '—' : `${formatCount(local)} km`}
        </span>
      </label>
      <input
        id="radius"
        type="range"
        className={props.invalid ? 'input-invalid' : undefined}
        min={RADIUS_MIN_KM}
        max={RADIUS_MAX_KM}
        step={10}
        value={local}
        aria-valuetext={`${formatCount(local)} km`}
        disabled={props.disabled}
        aria-invalid={props.invalid || undefined}
        aria-describedby={props.message ? 'radius-error' : undefined}
        onChange={(e) => {
          const radiusKm = Number(e.target.value);
          setLocal(radiusKm);
          debounced.schedule(radiusKm);
        }}
      />
      <div className="range-ends" aria-hidden="true">
        <span>{formatCount(RADIUS_MIN_KM)} km</span>
        <span>{formatCount(RADIUS_MAX_KM)} km</span>
      </div>
      <FieldMessage id="radius-error" message={props.message} />
    </div>
  );
}

function TimeField(props: { filters: Filters; error: FieldError | null; onChange: (patch: Partial<Filters>) => void }) {
  const { period } = props.filters;
  const [dates, setDates] = useLocal(
    `${props.filters.from}|${props.filters.to}`,
    (v) => {
      const [from = '', to = ''] = v.split('|');
      return { from, to };
    },
  );
  const debounced = useDebounced((from: string, to: string) => props.onChange({ from, to }), TYPING_DEBOUNCE_MS);
  const custom = period === 'custom';
  // A date error marks both date fields (EXPERIENCE.md Flow 2); the message shows once under them.
  const datesInvalid = props.error?.field === 'start' || props.error?.field === 'end';
  const startInvalid = datesInvalid;
  const endInvalid = datesInvalid;

  const setDate = (key: 'from' | 'to', value: string) => {
    const next = { ...dates, [key]: value };
    setDates(next);
    // Always pushed as typed, so App never searches a range the inputs no longer show;
    // toSearchRequest sends nothing until both days are complete.
    debounced.schedule(next.from, next.to);
  };

  return (
    <div className="field">
      <div className="field-label" id="time-label">
        Time
      </div>
      <div className="seg" role="group" aria-labelledby="time-label">
        {PERIOD_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={period === option.value}
            onClick={() => {
              if (option.value === period) return;
              // A pending date edit travels with the period change instead of being dropped.
              debounced.cancel();
              props.onChange({ period: option.value, from: dates.from, to: dates.to });
            }}
          >
            {option.label}
          </button>
        ))}
      </div>
      {custom && (
        <div className="pair">
          <div>
            <label className="mini-label" htmlFor="date-from">
              From
            </label>
            <input
              id="date-from"
              type="date"
              min={MIN_DAY}
              className={`input${startInvalid ? ' input-invalid' : ''}`}
              value={dates.from}
              aria-invalid={startInvalid || undefined}
              aria-describedby={props.error ? 'time-error' : undefined}
              onChange={(e) => setDate('from', e.target.value)}
            />
          </div>
          <div>
            <label className="mini-label" htmlFor="date-to">
              To
            </label>
            <input
              id="date-to"
              type="date"
              min={MIN_DAY}
              className={`input${endInvalid ? ' input-invalid' : ''}`}
              value={dates.to}
              aria-invalid={endInvalid || undefined}
              aria-describedby={props.error ? 'time-error' : undefined}
              onChange={(e) => setDate('to', e.target.value)}
            />
          </div>
        </div>
      )}
      <FieldMessage id="time-error" message={props.error?.message ?? null} />
    </div>
  );
}

/** A typed magnitude is sent only when it is a number; the backend message decides validity. */
const parseMag = (text: string): number | null => (text.trim() !== '' && Number.isFinite(Number(text)) ? Number(text) : null);

function MagnitudeField(props: {
  minMag: number;
  maxMag: number;
  error: FieldError | null;
  onChange: (patch: Partial<Filters>) => void;
}) {
  const sameMag = (local: string, value: number) => parseMag(local) === value;
  const [min, setMin] = useLocal(props.minMag, String, sameMag);
  const [max, setMax] = useLocal(props.maxMag, String, sameMag);
  const debounced = useDebounced(
    (minMag: number, maxMag: number) => props.onChange({ minMag, maxMag }),
    TYPING_DEBOUNCE_MS,
  );
  const minInvalid = props.error?.field === 'minMag';
  const maxInvalid = props.error?.field === 'maxMag';
  // Min or Max set from outside (the cap banner's narrow action) wins over a typed value still
  // waiting: the pending call is dropped and both inputs show what was actually searched.
  const { cancel } = debounced;
  const { minMag, maxMag } = props;
  useEffect(() => {
    if (!cancel()) return;
    setMin(String(minMag));
    setMax(String(maxMag));
  }, [minMag, maxMag, cancel, setMin, setMax]);

  const typed = (nextMin: string, nextMax: string) => {
    setMin(nextMin);
    setMax(nextMax);
    const minMag = parseMag(nextMin);
    const maxMag = parseMag(nextMax);
    if (minMag !== null && maxMag !== null) debounced.schedule(minMag, maxMag);
    else debounced.cancel();
  };

  const input = (key: 'min' | 'max', label: string, invalid: boolean) => (
    <div>
      <label className="mini-label" htmlFor={`mag-${key}`}>
        {label}
      </label>
      <input
        id={`mag-${key}`}
        type="number"
        className={`input${invalid ? ' input-invalid' : ''}`}
        min={MAG_MIN}
        max={MAG_MAX}
        step={0.1}
        value={key === 'min' ? min : max}
        aria-invalid={invalid || undefined}
        aria-describedby={props.error ? 'magnitude-error' : undefined}
        onChange={(e) => (key === 'min' ? typed(e.target.value, max) : typed(min, e.target.value))}
      />
    </div>
  );

  return (
    <div className="field">
      <div className="field-label">Magnitude</div>
      <div className="pair">
        {input('min', 'Min', minInvalid)}
        {input('max', 'Max', maxInvalid)}
      </div>
      <div className="chips" role="group" aria-label="Quick magnitude picks">
        {QUICK_PICKS.map((pick) => (
          <button
            key={pick.label}
            type="button"
            className="chip"
            onClick={() => {
              debounced.cancel();
              setMin(String(pick.minMag));
              setMax(String(MAG_MAX));
              props.onChange({ minMag: pick.minMag, maxMag: MAG_MAX });
            }}
          >
            {pick.label}
          </button>
        ))}
      </div>
      <FieldMessage id="magnitude-error" message={props.error?.message ?? null} />
    </div>
  );
}
