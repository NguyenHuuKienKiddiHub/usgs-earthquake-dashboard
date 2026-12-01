import { describe, expect, it } from 'vitest';
import { magBadgeInk, magClass, magColor, magRadius } from './magnitude';

describe('magnitude scale (DESIGN.md)', () => {
  it.each([
    [-1, 'minor', '#8DA3B8'],
    [2.49, 'minor', '#8DA3B8'],
    [2.5, 'light', '#F2C14E'],
    [3.99, 'light', '#F2C14E'],
    [4, 'moderate', '#F08A3C'],
    [5, 'strong', '#D9483B'],
    [5.99, 'strong', '#D9483B'],
    [6, 'major', '#7A1F3D'],
    [9.1, 'major', '#7A1F3D'],
  ])('M%s is %s', (mag, key, color) => {
    expect(magClass(mag).key).toBe(key);
    expect(magColor(mag)).toBe(color);
  });

  it('sizes markers by max(3, 3 + (m + 1) × 1.6)', () => {
    expect(magRadius(2.5)).toBeCloseTo(8.6);
    expect(magRadius(6.5)).toBeCloseTo(15);
    expect(magRadius(-1)).toBe(3);
    expect(magRadius(5)).toBeGreaterThan(magRadius(4.9));
  });

  it('uses dark badge text below M4 and white from M4', () => {
    expect(magBadgeInk(3.9)).toBe('#1B2430');
    expect(magBadgeInk(4)).toBe('#FFFFFF');
  });
});
