import { describe, expect, it } from 'vitest';
import { haversineKm } from './geo';

describe('haversineKm', () => {
  it('is zero for the same point', () => {
    expect(haversineKm({ lat: 35.68, lon: 139.69 }, { lat: 35.68, lon: 139.69 })).toBe(0);
  });

  it('gives one degree of latitude ≈ 111.2 km', () => {
    expect(haversineKm({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(111.19, 1);
  });

  it('measures Tokyo to Osaka ≈ 397 km', () => {
    const km = haversineKm({ lat: 35.6812, lon: 139.7671 }, { lat: 34.7025, lon: 135.4959 });
    expect(km).toBeGreaterThan(395);
    expect(km).toBeLessThan(405);
  });

  it('crosses the 180° meridian the short way', () => {
    expect(haversineKm({ lat: 0, lon: 179.5 }, { lat: 0, lon: -179.5 })).toBeCloseTo(111.19, 1);
  });
});
