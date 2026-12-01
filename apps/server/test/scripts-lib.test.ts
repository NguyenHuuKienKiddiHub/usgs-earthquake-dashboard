import { describe, expect, it } from 'vitest';
import { diffIds, formatBytes, formatMs, markdownTable, p95, queryString } from '../scripts/lib';

// Pure helpers of the hand-run scripts; no network here.

describe('p95', () => {
  it('takes the nearest-rank 95th percentile: the 10th of 10 values', () => {
    expect(p95([5, 1, 9, 3, 7, 2, 8, 4, 6, 10])).toBe(10);
  });

  it('is the 19th of 20 values', () => {
    expect(p95(Array.from({ length: 20 }, (_, i) => i + 1))).toBe(19);
  });

  it('is the value itself for one value and does not reorder the input', () => {
    const values = [3, 1, 2];
    expect(p95([42])).toBe(42);
    p95(values);
    expect(values).toEqual([3, 1, 2]);
  });

  it('refuses an empty list', () => {
    expect(() => p95([])).toThrow();
  });
});

describe('diffIds', () => {
  it('treats the lists as sets: order and duplicates do not matter', () => {
    expect(diffIds(['a', 'b', 'b'], ['b', 'a'])).toEqual({ equal: true, onlyA: [], onlyB: [] });
  });

  it('names the ids missing on either side, sorted', () => {
    expect(diffIds(['c', 'a', 'x'], ['a', 'z', 'y'])).toEqual({ equal: false, onlyA: ['c', 'x'], onlyB: ['y', 'z'] });
  });

  it('two empty sets are equal', () => {
    expect(diffIds([], []).equal).toBe(true);
  });
});

describe('markdownTable', () => {
  it('renders a header, a separator and one line per row, escaping pipes', () => {
    expect(markdownTable(['Query', 'p95'], [['a|b', '1 ms'], ['c', 2]])).toBe(
      ['| Query | p95 |', '| --- | --- |', '| a\\|b | 1 ms |', '| c | 2 |'].join('\n'),
    );
  });
});

describe('formatting', () => {
  it.each([
    [0.42, '0.4 ms'],
    [9.96, '10.0 ms'],
    [1234.6, '1,235 ms'],
  ])('formatMs(%s) → %s', (ms, text) => {
    expect(formatMs(ms)).toBe(text);
  });

  it.each([
    [310, '310 B'],
    [23_456, '23.5 KB'],
    [14_200_000, '14.20 MB'],
  ])('formatBytes(%s) → %s', (bytes, text) => {
    expect(formatBytes(bytes)).toBe(text);
  });

  it('builds a query string without undefined values', () => {
    expect(queryString({ mode: 'world', minMag: 2.5, lat: undefined })).toBe('mode=world&minMag=2.5');
  });
});
