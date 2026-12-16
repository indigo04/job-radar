import { observeCredentials } from './deployment/observe-credentials.js';
import { Module } from '@nestjs/common';
import { createObserveModule } from '@nestjs/observe';
import { AppModule } from './app.module.js';

// Deny unknown paths and authentication flows. No callback code, profile or arbitrary
// user-provided path belongs in an HTTP trace.
const tracedRoutes =
  /^\/api\/v1(?:\/jobs(?:\/[a-f0-9-]{36})?|\/internal\/(?:sources|scrape-runs\/(?:acquire|[a-f0-9-]{36}\/(?:heartbeat|complete))))?\/?(?:\?|$)/iu;

/** Match the raw request URL before Nest applies route parameters. */
export function ignoreRequest(request: {
  url: string;
  headers: Record<string, unknown>;
}): boolean {
  // Compose polls the registry every five seconds. Keep real source reads visible.
  if (
    request.url === '/api/v1/internal/sources' &&
    request.headers['user-agent'] === 'JobRadar-Health'
  )
    return true;
  return !tracedRoutes.test(request.url);
}

/**
 * Opt in only at the HTTP server entry point. Importing AppModule for validation,
 * migrations or diagnostics must never register a collector or install hooks.
 */
export function observeRuntime(env: NodeJS.ProcessEnv) {
  if (env.NODE_ENV === 'test' || env.OBSERVE_ENABLED !== 'true') {
    return { root: AppModule, instrument: undefined };
  }

  const { appKey, appSecret } = observeCredentials(env);

  const { ObserveModule, ObserveInstrument } = createObserveModule({
    sourceContext: false,
    attachTraceIdToLogs: false,
  });

  @Module({
    imports: [
      ObserveModule.forRoot({
        serviceId: 'jobradar-backend',
        appKey,
        appSecret,
        forwardLogs: false,
        outgoing: false,
        runtimeMetrics: true,
        http: {
          ignore: ignoreRequest,
          capture: false,
          // Mask both query keys and values, and identifiers in detail and lease paths.
          queryParamsObfuscateRegex: /[?#].*|[a-f0-9-]{36}/giu,
        },
      }),
      AppModule,
    ],
  })
  class ObservedApplication {}

  return { root: ObservedApplication, instrument: ObserveInstrument };
}
