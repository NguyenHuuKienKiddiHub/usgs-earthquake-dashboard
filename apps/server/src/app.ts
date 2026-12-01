import Fastify, { LogController, type FastifyBaseLogger } from 'fastify';
import { searchRoute } from './search-route';
import { createUsgsClient, USGS_BASE_URL } from './usgs';

export interface AppOptions {
  /** Milliseconds since the epoch; injected so tests can move time. */
  clock?: () => number;
  usgsBaseUrl?: string;
  /** A pino-compatible logger instance, or `true`/`false` for Fastify's default logger. */
  logger?: FastifyBaseLogger | boolean;
  cacheTtlMs?: number;
  /** Per-request USGS timeout; defaults to USGS_TIMEOUT_MS (10 s). Tests shorten it. */
  usgsTimeoutMs?: number;
}

export function buildApp(opts: AppOptions = {}) {
  const logger = opts.logger ?? true;
  const app = Fastify({
    ...(typeof logger === 'object' ? { loggerInstance: logger } : { logger }),
    // R11: exactly one log line per search request, written by the route itself.
    logController: new LogController({ disableRequestLogging: true }),
  });

  app.register(searchRoute, {
    clock: opts.clock ?? Date.now,
    usgs: createUsgsClient(opts.usgsBaseUrl ?? USGS_BASE_URL, opts.usgsTimeoutMs),
    ...(opts.cacheTtlMs !== undefined ? { cacheTtlMs: opts.cacheTtlMs } : {}),
  });

  return app;
}
