/**
 * KR-2 / KR-3 benchmark — hand-run only (`pnpm bench`); calls the live USGS API through the real
 * backend started in this process. Never part of `pnpm test`.
 *
 * Measures, at the browser-facing endpoint (`GET /api/earthquakes`):
 * - p95 over 10 uncached runs for the resident query and for 30 days worldwide M2.5+ (KR-2);
 * - the time of a repeated query served from the 60 s cache (KR-2 Excellent);
 * - the payload size of a capped (20,000-event) response (KR-3 Excellent, OQ-1).
 * Prints Markdown to paste into NOTES.md. Exits non-zero if any request fails.
 */
import type { SearchResult } from '@quake/shared';
import { formatBytes, formatMs, markdownTable, p95, queryString, startServer, timedGet, type TimedResponse } from './lib';

const RUNS = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

// Plan Design Notes: resident = 100 km around Tokyo, last 7 days, M2.5–10.
const RESIDENT = { mode: 'circle', lat: 35.68, lon: 139.69, radiusKm: 100, period: '7d', minMag: 2.5, maxMag: 10 };
const WORLDWIDE = { mode: 'world', period: '30d', minMag: 2.5, maxMag: 10 };

/** Worldwide, the last 365 days as a custom range ending at the current minute, M−1–10: over the cap. */
function cappedQuery(nowMs: number) {
  const end = Math.floor(nowMs / 60_000) * 60_000;
  return {
    mode: 'world',
    period: 'custom',
    start: new Date(end - 365 * DAY_MS).toISOString(),
    end: new Date(end).toISOString(),
    minMag: -1,
    maxMag: 10,
  };
}

class RequestFailed extends Error {}

async function get(baseUrl: string, params: Record<string, string | number>): Promise<TimedResponse> {
  const res = await timedGet(`${baseUrl}/api/earthquakes?${queryString(params)}`);
  if (res.status !== 200) {
    throw new RequestFailed(`HTTP ${res.status} for ${queryString(params)}: ${JSON.stringify(res.body)}`);
  }
  return res;
}

/** Writes one section to stdout at once, so a later failure cannot lose what was already measured. */
const print = (...lines: string[]) => process.stdout.write(`${lines.join('\n')}\n\n`);

async function main(): Promise<void> {
  print(`### Benchmark — ${new Date().toISOString()} (live USGS, ${RUNS} uncached runs each)`);

  // Uncached: a cache TTL of 0 sends every request to USGS.
  const uncached = await startServer({ cacheTtlMs: 0 });
  try {
    await measure(uncached.baseUrl);
  } finally {
    await uncached.close();
  }
}

async function measure(uncachedUrl: string): Promise<void> {
  {
    const latencyRows: (string | number)[][] = [];
    for (const [name, params, target] of [
      ['Resident: 100 km around Tokyo, 7 days, M2.5+', RESIDENT, 'Good < 2 s'],
      ['Worldwide, 30 days, M2.5+', WORLDWIDE, 'Good < 4 s'],
    ] as const) {
      const times: number[] = [];
      let last!: TimedResponse;
      for (let i = 0; i < RUNS; i += 1) {
        last = await get(uncachedUrl, params);
        times.push(last.ms);
        process.stderr.write(`${name}: run ${i + 1}/${RUNS} ${formatMs(last.ms)}\n`);
      }
      const result = last.body as SearchResult;
      latencyRows.push([
        name,
        formatMs(p95(times)),
        `${formatMs(Math.min(...times))} – ${formatMs(Math.max(...times))}`,
        result.total.toLocaleString('en-US'),
        formatBytes(last.bytes),
        target,
      ]);
    }
    print(
      '**KR-2 — uncached latency (`GET /api/earthquakes`)**',
      '',
      markdownTable(['Query', 'p95', 'Min – max', 'USGS total', 'Payload', 'KR-2 target'], latencyRows),
    );
  }

  // Cached repeat: the default 60 s TTL on an app with a frozen clock, so the pair cannot straddle a
  // minute boundary (presets round "now" to the minute). The first request fills the cache.
  const frozenNow = Date.now();
  const cachedServer = await startServer({ clock: () => frozenNow });
  let first: TimedResponse;
  let repeat: TimedResponse;
  try {
    first = await get(cachedServer.baseUrl, RESIDENT);
    repeat = await get(cachedServer.baseUrl, RESIDENT);
  } finally {
    await cachedServer.close();
  }
  const cacheHit = (first.body as SearchResult).fetchedAt === (repeat.body as SearchResult).fetchedAt;
  print(
    '**KR-2 — cached repeat (resident query, 60 s TTL)**',
    '',
    markdownTable(
      ['First (uncached)', 'Repeat', 'Served from cache (same fetchedAt)', 'KR-2 Excellent target'],
      [[formatMs(first.ms), formatMs(repeat.ms), cacheHit ? 'yes' : 'NO — FAIL', '< 300 ms']],
    ),
  );
  if (!cacheHit) process.exitCode = 1;

  process.stderr.write('Capped payload: worldwide, 365 days, M−1+ …\n');
  const capped = await get(uncachedUrl, cappedQuery(Date.now()));
  const c = capped.body as SearchResult;
  // OQ-1 is about a capped response; an uncapped one would measure the wrong thing.
  if (!c.capped) process.exitCode = 1;
  print(
    '**KR-3 / OQ-1 — capped payload (worldwide, last 365 days, M−1–10)**',
    '',
    markdownTable(
      ['USGS total', 'Events returned', 'Capped', 'Complete from', 'Payload', 'Time', 'OQ-1 target'],
      [
        [
          c.total.toLocaleString('en-US'),
          c.events.length.toLocaleString('en-US'),
          c.capped ? 'yes' : 'NO — FAIL: response not capped, size is not OQ-1',
          c.completeFromMag === null ? '—' : `M${c.completeFromMag.toFixed(1)}`,
          `${formatBytes(capped.bytes)} (${capped.bytes.toLocaleString('en-US')} B)`,
          formatMs(capped.ms),
          '≤ 3 MB',
        ],
      ],
    ),
  );
}

main().catch((err: unknown) => {
  process.stderr.write(`Benchmark failed: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});
