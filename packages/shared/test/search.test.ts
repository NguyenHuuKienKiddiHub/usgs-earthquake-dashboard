import { describe, expect, it } from 'vitest';
import { parseSearchQuery, SEARCH_MESSAGES } from '../src/search';

const NOW = () => new Date('2026-12-01T10:00:00Z');

describe('parseSearchQuery', () => {
  it('accepts numbers as well as numeric strings, so the web app can validate typed values', () => {
    const fromStrings = parseSearchQuery(
      { mode: 'circle', lat: '35.68', lon: '139.69', radiusKm: '100', period: '7d', minMag: '2.5', maxMag: '10' },
      NOW,
    );
    const fromNumbers = parseSearchQuery(
      { mode: 'circle', lat: 35.68, lon: 139.69, radiusKm: 100, period: '7d', minMag: 2.5, maxMag: 10 },
      NOW,
    );
    expect(fromStrings).toEqual(fromNumbers);
    expect(fromNumbers.ok).toBe(true);
  });

  it('accepts the range edges', () => {
    expect(
      parseSearchQuery(
        { mode: 'circle', lat: -90, lon: 180, radiusKm: 10, period: '24h', minMag: -1, maxMag: -1 },
        NOW,
      ).ok,
    ).toBe(true);
    expect(
      parseSearchQuery({ mode: 'circle', lat: 90, lon: -180, radiusKm: 1000, period: '30d', minMag: 10, maxMag: 10 }, NOW)
        .ok,
    ).toBe(true);
  });

  it('accepts a custom end exactly at now, rejects one millisecond later', () => {
    const q = { mode: 'world', period: 'custom', start: '2026-11-01T00:00:00Z', minMag: 2.5, maxMag: 10 };
    expect(parseSearchQuery({ ...q, end: '2026-12-01T10:00:00Z' }, NOW).ok).toBe(true);
    expect(parseSearchQuery({ ...q, end: '2026-12-01T10:00:00.001Z' }, NOW)).toEqual({
      ok: false,
      error: { error: SEARCH_MESSAGES.endInFuture, field: 'end' },
    });
  });

  it('rejects start/end on a preset period', () => {
    expect(
      parseSearchQuery(
        { mode: 'world', period: '7d', start: '2026-11-01T00:00:00Z', minMag: 2.5, maxMag: 10 },
        NOW,
      ),
    ).toEqual({ ok: false, error: { error: SEARCH_MESSAGES.datesOnlyCustom, field: 'start' } });
  });

  it('rejects infinite and NaN numbers', () => {
    for (const minMag of [Number.NaN, Number.POSITIVE_INFINITY, 'Infinity', '1e1']) {
      expect(parseSearchQuery({ mode: 'world', period: '7d', minMag, maxMag: 10 }, NOW).ok).toBe(false);
    }
  });
});
