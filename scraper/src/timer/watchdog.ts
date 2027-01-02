import { parseTriggerDelivery } from '@neon/functions/triggers';

/** Wake the API independently of the GitHub dispatch timer and both scraper runners.
 * A cold start checks the durable deadline. A warm API already owns its timer.
 * Only the managed schedule may probe the configured Railway and Vercel origins.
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

    const web = process.env.JOBRADAR_PUBLIC_WEB_URL;
    if (web && !/^https:\/\/[a-z0-9-]+\.vercel\.app$/u.test(web))
      return new Response(null, { status: 503 });

    const checks = [probe('API', url, 200)];
    if (web) {
      // A private endpoint must reject anonymous access even when the root is healthy.
      checks.push(probe('Owner guard', url + '/auth/me', 401));
      checks.push(
        probe('Dashboard', web + '/account', 200, 'Sign in with Google'),
      );
    }
    const results = await Promise.all(checks);
    return new Response(null, { status: results.every(Boolean) ? 204 : 502 });
  },
};

/** Never send cookies, follow redirects or log a response body. */
async function probe(
  name: string,
  url: string,
  expected: number,
  marker?: string,
) {
  const start = performance.now();
  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(30_000),
    });
    const ok =
      response.status === expected &&
      (!marker || (await response.text()).includes(marker));
    console.log(
      'JobRadar watchdog ' + name + ' HTTP',
      response.status,
      ok ? 'pass' : 'fail',
      Math.round(performance.now() - start),
    );
    return ok;
  } catch {
    console.warn('JobRadar watchdog ' + name + ' unreachable');
    return false;
  }
}
