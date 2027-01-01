import { parseTriggerDelivery } from '@neon/functions/triggers';

/** Wake the API independently of the GitHub dispatch timer and both scraper runners.
 * A cold start checks the durable deadline. A warm API already owns its timer.
 * Only the fixed schedule can issue a GET to the configured public Railway root.
 */
export default {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== 'POST' || new URL(request.url).pathname !== '/wake')
      return new Response(null, { status: 404 });

    const delivery = await parseTriggerDelivery(request);
    if (
      !delivery.ok ||
      delivery.invocation.type !== 'schedule' ||
      delivery.invocation.trigger.name !== 'jobradar-watchdog'
    )
      return new Response(null, { status: 403 });

    const url = process.env.JOBRADAR_PUBLIC_API_URL;
    if (!url || !/^https:\/\/[a-z0-9-]+\.up\.railway\.app\/api\/v1$/u.test(url))
      return new Response(null, { status: 503 });

    try {
      const result = await fetch(url, {
        method: 'GET',
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(30_000),
      });
      console.log('JobRadar watchdog API HTTP', result.status);
      return new Response(null, { status: result.status === 200 ? 204 : 502 });
    } catch {
      console.warn('JobRadar watchdog API unreachable');
      return new Response(null, { status: 502 });
    }
  },
};
