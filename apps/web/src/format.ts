import { popupTime } from './copy';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/** Counts always in full with thousands separators (DESIGN.md: never "20k"). */
export function formatCount(n: number): string {
  return n.toLocaleString('en-US');
}

/** HH:MM:SS in the visitor's time zone. */
export function formatClock(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Offset east of UTC in minutes → "GMT+7", "GMT-3:30", "GMT+5:45", "GMT+0". */
export function formatGmtOffset(offsetMinutes: number): string {
  const sign = offsetMinutes < 0 ? '-' : '+';
  const abs = Math.abs(offsetMinutes);
  const minutes = abs % 60;
  return `GMT${sign}${Math.floor(abs / 60)}${minutes ? `:${pad(minutes)}` : ''}`;
}

/** Popup time: "29 Nov 2026, 23:12 (your time, GMT+7)" in the visitor's time zone. */
export function formatEventTime(timeMs: number): string {
  const d = new Date(timeMs);
  const dateTime = `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return popupTime(dateTime, formatGmtOffset(-d.getTimezoneOffset()));
}

/** Magnitudes always with one decimal: "M4.1", "M3.0". */
export function formatMag(mag: number): string {
  return `M${mag.toFixed(1)}`;
}

/** "10 km", "35.4 km". */
export function formatDepth(km: number): string {
  return `${Number(km.toFixed(1))} km`;
}

/** Whole kilometres with separators: "38", "1,204". */
export function formatKm(km: number): string {
  return formatCount(Math.round(km));
}

/** "35.68° N, 139.69° E" */
export function formatCoords(lat: number, lon: number): string {
  return `${Math.abs(lat).toFixed(2)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(2)}° ${lon < 0 ? 'W' : 'E'}`;
}
