import { describe, expect, it } from 'vitest';
import { TtlCache } from '../src/cache';
import { buildUsgsParams, paramsKey, resolveTimes } from '../src/usgs';

const NOW = Date.parse('2026-12-01T10:15:42.123Z');

describe('resolveTimes', () => {
  it('rounds now down to the minute for presets', () => {
    const { start, end } = resolveTimes(
      { mode: 'world', period: '7d', minMag: 2.5, maxMag: 10 },
      NOW,
    );
    expect(end.toISOString()).toBe('2026-12-01T10:15:00.000Z');
    expect(start.toISOString()).toBe('2026-11-24T10:15:00.000Z');
  });

  it('uses 24 hours and 30 days for the other presets', () => {
    const day = resolveTimes({ mode: 'world', period: '24h', minMag: 2.5, maxMag: 10 }, NOW);
    expect(day.start.toISOString()).toBe('2026-11-30T10:15:00.000Z');
    const month = resolveTimes({ mode: 'world', period: '30d', minMag: 2.5, maxMag: 10 }, NOW);
    expect(month.start.toISOString()).toBe('2026-11-01T10:15:00.000Z');
  });

  it('passes custom times through, converted to UTC', () => {
    const { start, end } = resolveTimes(
      {
        mode: 'world',
        period: 'custom',
        start: '2026-11-01T00:00:00+07:00',
        end: '2026-11-02T23:59:59+07:00',
        minMag: 2.5,
        maxMag: 10,
      },
      NOW,
    );
    expect(start.toISOString()).toBe('2026-10-31T17:00:00.000Z');
    expect(end.toISOString()).toBe('2026-11-02T16:59:59.000Z');
  });
});

describe('buildUsgsParams', () => {
  it('builds circle params with the magnitude range and zone-less UTC times', () => {
    expect(
      buildUsgsParams(
        { mode: 'circle', lat: 35.68, lon: 139.69, radiusKm: 100, period: '7d', minMag: 2.5, maxMag: 10 },
        NOW,
      ),
    ).toEqual({
      format: 'geojson',
      starttime: '2026-11-24T10:15:00',
      endtime: '2026-12-01T10:15:00',
      minmagnitude: '2.5',
      maxmagnitude: '10',
      latitude: '35.68',
      longitude: '139.69',
      maxradiuskm: '100',
    });
  });

  it('gives presets within the same minute the same key', () => {
    const q = { mode: 'world', period: '24h', minMag: 2.5, maxMag: 10 } as const;
    expect(paramsKey(buildUsgsParams(q, NOW))).toBe(paramsKey(buildUsgsParams(q, NOW + 17_000)));
    expect(paramsKey(buildUsgsParams(q, NOW))).not.toBe(
      paramsKey(buildUsgsParams(q, NOW + 60_000)),
    );
  });

  it('sorts keys so param order does not matter', () => {
    expect(paramsKey({ b: '2', a: '1' })).toBe(paramsKey({ a: '1', b: '2' }));
  });
});

describe('TtlCache', () => {
  it('expires entries at the TTL and evicts expired entries on write', () => {
    const cache = new TtlCache<string>(60_000);
    cache.set('k', 'v', 0);
    expect(cache.get('k', 59_999)).toBe('v');
    expect(cache.get('k', 60_000)).toBeUndefined();
    cache.set('a', 'x', 0);
    cache.set('b', 'y', 70_000);
    expect(cache.size).toBe(1);
  });
});
