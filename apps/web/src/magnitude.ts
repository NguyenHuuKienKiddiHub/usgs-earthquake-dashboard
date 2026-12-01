/** Magnitude colour classes from DESIGN.md#colors (the only loud colour on screen). */
export const MAG_CLASSES = [
  { key: 'minor', min: -Infinity, color: '#8DA3B8', label: '<2.5', sample: 1.5 },
  { key: 'light', min: 2.5, color: '#F2C14E', label: '2.5', sample: 2.5 },
  { key: 'moderate', min: 4, color: '#F08A3C', label: '4', sample: 4 },
  { key: 'strong', min: 5, color: '#D9483B', label: '5', sample: 5 },
  { key: 'major', min: 6, color: '#7A1F3D', label: '6+', sample: 6 },
] as const;

export function magClass(mag: number) {
  for (let i = MAG_CLASSES.length - 1; i >= 0; i--) {
    const cls = MAG_CLASSES[i]!;
    if (mag >= cls.min) return cls;
  }
  return MAG_CLASSES[0];
}

export function magColor(mag: number): string {
  return magClass(mag).color;
}

/** Marker radius in px: max(3, 3 + (magnitude + 1) × 1.6) — M2.5 ≈ 8.6 px, M6.5 = 15 px. */
export function magRadius(mag: number): number {
  return Math.max(3, 3 + (mag + 1) * 1.6);
}

/** Popup badge text colour: dark below M4, white from M4. */
export function magBadgeInk(mag: number): string {
  return mag < 4 ? '#1B2430' : '#FFFFFF';
}
