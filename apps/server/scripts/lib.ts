/**
 * Helpers for the hand-run scripts (`pnpm bench`, `pnpm contract`). The pure helpers are
 * unit-tested without network; `startServer` and `timedGet` are only used by the scripts, which
 * call the live USGS API and are never part of `pnpm test`.
 */
import { performance } from 'node:perf_hooks';
import { buildApp, type AppOptions } from '../src/app';

/** 95th percentile by the nearest-rank method: the smallest value with at least 95% of values at or below it. */
export function p95(values: number[]): number {
  if (values.length === 0) throw new Error('p95 of no values');
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(0.95 * sorted.length) - 1]!;
}

export interface IdDiff {
  equal: boolean;
  /** Ids only in the first set (e.g. the backend's). */
  onlyA: string[];
  /** Ids only in the second set (e.g. direct USGS). */
  onlyB: string[];
}

/** Compares two id lists as sets; duplicates and order do not matter. */
export function diffIds(a: Iterable<string>, b: Iterable<string>): IdDiff {
  const setA = new Set(a);
  const setB = new Set(b);
  const onlyA = [...setA].filter((id) => !setB.has(id)).sort();
  const onlyB = [...setB].filter((id) => !setA.has(id)).sort();
  return { equal: onlyA.length === 0 && onlyB.length === 0, onlyA, onlyB };
}

/** A GitHub-flavoured Markdown table; `|` inside cells is escaped. */
export function markdownTable(headers: string[], rows: (string | number)[][]): string {
  const cell = (v: string | number) => String(v).replace(/\|/g, '\\|');
  const line = (cells: (string | number)[]) => `| ${cells.map(cell).join(' | ')} |`;
  return [line(headers), line(headers.map(() => '---')), ...rows.map(line)].join('\n');
}

/** "1,234 ms" with one decimal under 10 ms. */
export function formatMs(ms: number): string {
  return ms < 10 ? `${ms.toFixed(1)} ms` : `${Math.round(ms).toLocaleString('en-US')} ms`;
}

/** Bytes as B, KB or MB (powers of 1,000, as in the PRD's measurements). */
export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(1)} KB`;
  return `${(bytes / 1_000_000).toFixed(2)} MB`;
}

/** Query string from a flat record, skipping undefined values. */
export function queryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value !== undefined) search.set(key, String(value));
  return search.toString();
}

/** Starts the real backend in this process on a random local port. */
export async function startServer(opts: AppOptions): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  const app = buildApp({ logger: false, ...opts });
  const address = await app.listen({ port: 0, host: '127.0.0.1' });
  return { baseUrl: address, close: () => app.close() };
}

export interface TimedResponse {
  status: number;
  ms: number;
  bytes: number;
  body: unknown;
}

/** GETs a URL and times it until the whole body has arrived. */
export async function timedGet(url: string): Promise<TimedResponse> {
  const started = performance.now();
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  const buffer = await res.arrayBuffer();
  const ms = performance.now() - started;
  const text = new TextDecoder().decode(buffer);
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    // Not JSON: keep the text for the error report.
  }
  return { status: res.status, ms, bytes: buffer.byteLength, body };
}
