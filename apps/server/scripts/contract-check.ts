/**
 * KR-1 contract check — hand-run only (`pnpm contract`); calls the live USGS API directly and
 * through the real backend started in this process. Never part of `pnpm test`.
 *
 * For each query in a fixed set, the backend's event-id set must equal the id set of a direct USGS
 * `/query` (ordered by time, so independent of the backend's magnitude ordering), and the backend
 * total must equal USGS `/count`. Both sides use the same frozen clock, so they send identical
 * time bounds. Prints Markdown to paste into NOTES.md. Exits non-zero on any mismatch or failure.
 */
import { MAX_EVENTS, parseSearchQuery, type SearchResult } from '@quake/shared';
import { buildUsgsParams, USGS_BASE_URL } from '../src/usgs';
import { diffIds, markdownTable, queryString, startServer, timedGet } from './lib';

// Plan Design Notes: all expected under the cap.
const QUERIES: { name: string; params: Record<string, string | number> }[] = [
  {
    name: 'Resident: 100 km around Tokyo, 7 days, M2.5+',
    params: { mode: 'circle', lat: 35.68, lon: 139.69, radiusKm: 100, period: '7d', minMag: 2.5, maxMag: 10 },
  },
  {
    name: '100 km around Los Angeles, 30 days, M2.5+',
    params: { mode: 'circle', lat: 34.05, lon: -118.24, radiusKm: 100, period: '30d', minMag: 2.5, maxMag: 10 },
  },
  { name: 'Worldwide, 24 h, M4.5+', params: { mode: 'world', period: '24h', minMag: 4.5, maxMag: 10 } },
  {
    name: '500 km around (−18, 179.9) across the 180° meridian, 30 days, M2.5+',
    params: { mode: 'circle', lat: -18, lon: 179.9, radiusKm: 500, period: '30d', minMag: 2.5, maxMag: 10 },
  },
];

const ids = (body: unknown): string[] =>
  ((body as { features?: { id: string }[] }).features ?? []).map((f) => f.id);

const sample = (list: string[]) => (list.length > 5 ? `${list.slice(0, 5).join(', ')} …` : list.join(', '));

async function main(): Promise<void> {
  const now = Date.now();
  const server = await startServer({ clock: () => now, cacheTtlMs: 0 });
  const rows: (string | number)[][] = [];
  let failures = 0;
  try {
    for (const { name, params } of QUERIES) {
      process.stderr.write(`${name} …\n`);
      const parsed = parseSearchQuery(Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), () => new Date(now));
      if (!parsed.ok) throw new Error(`Query "${name}" is invalid: ${parsed.error.error}`);
      const usgsParams = buildUsgsParams(parsed.query, now);
      const [backend, direct, count] = await Promise.all([
        timedGet(`${server.baseUrl}/api/earthquakes?${queryString(params)}`),
        timedGet(`${USGS_BASE_URL}/query?${queryString({ ...usgsParams, orderby: 'time', limit: MAX_EVENTS })}`),
        timedGet(`${USGS_BASE_URL}/count?${queryString(usgsParams)}`),
      ]);
      const problems: string[] = [];
      for (const [what, res] of [['backend', backend], ['USGS /query', direct], ['USGS /count', count]] as const) {
        if (res.status !== 200) problems.push(`${what} HTTP ${res.status}`);
      }
      if (problems.length > 0) {
        failures += 1;
        rows.push([name, '—', '—', '—', '—', `FAIL: ${problems.join('; ')}`]);
        continue;
      }
      const result = backend.body as SearchResult;
      const usgsCount = (count.body as { count: number }).count;
      const diff = diffIds(
        result.events.map((e) => e.id),
        ids(direct.body),
      );
      if (result.capped) problems.push('capped — id sets not comparable');
      if (result.total !== usgsCount) problems.push(`total ${result.total} ≠ /count ${usgsCount}`);
      if (!diff.equal) {
        if (diff.onlyA.length > 0) problems.push(`only in backend: ${sample(diff.onlyA)}`);
        if (diff.onlyB.length > 0) problems.push(`only in USGS: ${sample(diff.onlyB)}`);
      }
      if (problems.length > 0) failures += 1;
      rows.push([
        name,
        result.events.length.toLocaleString('en-US'),
        ids(direct.body).length.toLocaleString('en-US'),
        result.total.toLocaleString('en-US'),
        usgsCount.toLocaleString('en-US'),
        problems.length === 0 ? 'pass' : `FAIL: ${problems.join('; ')}`,
      ]);
    }
  } finally {
    await server.close();
  }

  const header = `### Contract check — ${new Date(now).toISOString()} (live USGS)`;
  const table = markdownTable(
    ['Query', 'Backend events', 'USGS /query events', 'Backend total', 'USGS /count', 'Result'],
    rows,
  );
  const summary = failures === 0 ? `All ${QUERIES.length} queries pass.` : `${failures} of ${QUERIES.length} queries FAIL.`;
  process.stdout.write(`${header}\n\n${table}\n\n${summary}\n`);
  if (failures > 0) process.exitCode = 1;
}

main().catch((err: unknown) => {
  process.stderr.write(`Contract check failed: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});
