import * as shared from '@quake/shared';
import { parseSearchQuery, SEARCH_MESSAGES } from '@quake/shared';
import { describe, expect, it } from 'vitest';
import {
  customBounds,
  DEFAULT_FILTERS,
  describeFilters,
  localDay,
  MAG_MAX,
  MAG_MIN,
  nextRadius,
  RADIUS_MAX_KM,
  RADIUS_MIN_KM,
  toSearchRequest,
  type View,
} from './filters';

// Tests run in Asia/Bangkok (GMT+7, no DST); see vitest.config.ts.
const NOW = new Date('2026-12-01T14:04:10.000Z'); // 21:04:10 local, 1 Dec 2026
const circle: View = { kind: 'circle', lat: 35.68, lon: 139.69, mine: false };
const world: View = { kind: 'world' };

describe('toSearchRequest', () => {
  it('builds a circle request with the default filters and no dates', () => {
    expect(toSearchRequest(circle, DEFAULT_FILTERS, NOW)).toEqual({
      mode: 'circle',
      lat: 35.68,
      lon: 139.69,
      radiusKm: 100,
      period: '7d',
      minMag: 2.5,
      maxMag: 10,
    });
  });

  it('builds a world request without point or radius', () => {
    expect(toSearchRequest(world, { ...DEFAULT_FILTERS, radiusKm: 300 }, NOW)).toEqual({
      mode: 'world',
      period: '7d',
      minMag: 2.5,
      maxMag: 10,
    });
  });

  it('sends nothing while locating', () => {
    expect(toSearchRequest({ kind: 'locating' }, DEFAULT_FILTERS, NOW)).toBeNull();
  });

  it('sends nothing until both custom days are complete', () => {
    const custom = { ...DEFAULT_FILTERS, period: 'custom' as const };
    expect(toSearchRequest(circle, custom, NOW)).toBeNull();
    expect(toSearchRequest(circle, { ...custom, from: '2026-11-01' }, NOW)).toBeNull();
    expect(toSearchRequest(circle, { ...custom, from: '2026-11-01', to: '2026-02-30' }, NOW)).toBeNull();
  });

  it('sends custom days as local 00:00 to 23:59:59, converted to ISO', () => {
    const req = toSearchRequest(circle, { ...DEFAULT_FILTERS, period: 'custom', from: '2026-11-01', to: '2026-11-20' }, NOW);
    expect(req).toMatchObject({ period: 'custom', start: '2026-10-31T17:00:00.000Z', end: '2026-11-20T16:59:59.000Z' });
  });

  it('accepted by the shared contract as is', () => {
    const req = toSearchRequest(circle, { ...DEFAULT_FILTERS, period: 'custom', from: '2026-11-01', to: '2026-11-20' }, NOW)!;
    const raw = Object.fromEntries(Object.entries(req).map(([k, v]) => [k, String(v)]));
    expect(parseSearchQuery(raw, () => NOW).ok).toBe(true);
  });
});

describe('customBounds', () => {
  it('clamps an end date of today to now, floored to the minute so searches share the backend cache', () => {
    expect(customBounds('2026-11-25', '2026-12-01', NOW)).toEqual({
      start: '2026-11-24T17:00:00.000Z',
      end: '2026-12-01T14:04:00.000Z',
    });
    expect(localDay(NOW)).toBe('2026-12-01');
  });

  it('rejects years before 1900 (Chrome emits 0002, 0020, 0202 while the year is typed)', () => {
    expect(customBounds('0202-11-01', '2026-11-20', NOW)).toBeNull();
    expect(customBounds('1899-12-31', '2026-11-20', NOW)).toBeNull();
    expect(customBounds('1900-01-01', '2026-11-20', NOW)).not.toBeNull();
  });

  it('keeps a future end date so the backend can reject it', () => {
    const bounds = customBounds('2026-11-25', '2026-12-02', NOW)!;
    expect(bounds.end).toBe('2026-12-02T16:59:59.000Z');
    const result = parseSearchQuery(
      { mode: 'world', period: 'custom', ...bounds, minMag: '2.5', maxMag: '10' },
      () => NOW,
    );
    expect(result).toEqual({ ok: false, error: { error: SEARCH_MESSAGES.endInFuture, field: 'end' } });
  });

  it('keeps From after To so the backend can reject it', () => {
    const bounds = customBounds('2026-11-20', '2026-11-10', NOW)!;
    const result = parseSearchQuery(
      { mode: 'world', period: 'custom', ...bounds, minMag: '2.5', maxMag: '10' },
      () => NOW,
    );
    expect(result).toEqual({ ok: false, error: { error: SEARCH_MESSAGES.startBeforeEnd, field: 'start' } });
  });
});

describe('describeFilters', () => {
  it('reads like the empty-card example', () => {
    expect(describeFilters(circle, DEFAULT_FILTERS)).toBe('M2.5+ within 100 km in the last 7 days');
  });

  it('names a radius with separators, a magnitude range and each period', () => {
    expect(describeFilters(circle, { ...DEFAULT_FILTERS, radiusKm: 1000, period: '24h', minMag: 3, maxMag: 6 })).toBe(
      'M3.0–6.0 within 1,000 km in the last 24 hours',
    );
    expect(describeFilters(world, { ...DEFAULT_FILTERS, period: '30d' })).toBe('M2.5+ worldwide in the last 30 days');
    expect(describeFilters(circle, { ...DEFAULT_FILTERS, period: 'custom', from: '2026-11-01', to: '2026-11-20' })).toBe(
      'M2.5+ within 100 km from 1 Nov 2026 to 20 Nov 2026',
    );
  });
});

describe('nextRadius', () => {
  it('steps 100 → 300 → 1,000 and stops there', () => {
    expect(nextRadius(10)).toBe(100);
    expect(nextRadius(100)).toBe(300);
    expect(nextRadius(250)).toBe(300);
    expect(nextRadius(300)).toBe(1000);
    expect(nextRadius(1000)).toBeNull();
  });
});

describe('control ranges', () => {
  it('match the shared contract', () => {
    expect({ RADIUS_MIN_KM, RADIUS_MAX_KM, MAG_MIN, MAG_MAX }).toEqual({
      RADIUS_MIN_KM: shared.RADIUS_MIN_KM,
      RADIUS_MAX_KM: shared.RADIUS_MAX_KM,
      MAG_MIN: shared.MAG_MIN,
      MAG_MAX: shared.MAG_MAX,
    });
  });
});
