import { describe, expect, it } from 'vitest';
import {
  formatClock,
  formatCoords,
  formatCount,
  formatDepth,
  formatEventTime,
  formatGmtOffset,
  formatKm,
  formatMag,
} from './format';

// vitest.config.ts pins TZ to Asia/Bangkok (GMT+7, no DST).

describe('formatters', () => {
  it('formats counts with thousands separators, never abbreviated', () => {
    expect(formatCount(12)).toBe('12');
    expect(formatCount(142264)).toBe('142,264');
  });

  it('formats the fetched-at clock in local time', () => {
    expect(formatClock(new Date('2026-12-01T14:04:10.000Z'))).toBe('21:04:10');
    expect(formatClock(new Date('2026-12-01T17:00:05.000Z'))).toBe('00:00:05');
  });

  it('formats GMT offsets including half and quarter hours', () => {
    expect(formatGmtOffset(420)).toBe('GMT+7');
    expect(formatGmtOffset(0)).toBe('GMT+0');
    expect(formatGmtOffset(330)).toBe('GMT+5:30');
    expect(formatGmtOffset(345)).toBe('GMT+5:45');
    expect(formatGmtOffset(-210)).toBe('GMT-3:30');
    expect(formatGmtOffset(-480)).toBe('GMT-8');
  });

  it('formats the popup time in the visitor zone with its offset', () => {
    expect(formatEventTime(Date.UTC(2026, 10, 29, 16, 12))).toBe('29 Nov 2026, 23:12 (your time, GMT+7)');
    expect(formatEventTime(Date.UTC(2026, 0, 1, 0, 5))).toBe('1 Jan 2026, 07:05 (your time, GMT+7)');
  });

  it('shows magnitudes with one decimal', () => {
    expect(formatMag(4.1)).toBe('M4.1');
    expect(formatMag(3)).toBe('M3.0');
    expect(formatMag(-0.45)).toBe('M-0.5');
  });

  it('formats depth, distance and coordinates', () => {
    expect(formatDepth(10)).toBe('10 km');
    expect(formatDepth(35.43)).toBe('35.4 km');
    expect(formatKm(37.6)).toBe('38');
    expect(formatKm(1204.2)).toBe('1,204');
    expect(formatCoords(35.6812, 139.6935)).toBe('35.68° N, 139.69° E');
    expect(formatCoords(-33.87, -70.65)).toBe('33.87° S, 70.65° W');
  });
});
