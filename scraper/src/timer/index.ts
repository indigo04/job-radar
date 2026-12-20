import { parseTriggerDelivery } from '@neon/functions/triggers';

const dispatchUrl =
  'https://api.github.com/repos/indigo04/job-radar/actions/workflows/scraper-fallback.yml/dispatches';

/** Only the managed Neon trigger may dispatch the fixed workflow on main.
 * Neon removes client-supplied x-neon-* headers before forwarding public requests.
 * Never forward an incoming URL, request body or credentials to GitHub.
 */
export default {
  async fetch(request: Request): Promise<Response> {
    if (
      request.method !== 'POST' ||
      new URL(request.url).pathname !== '/refresh'
    )
      return new Response(null, { status: 404 });

    const delivery = await parseTriggerDelivery(request);
    if (
      !delivery.ok ||
      delivery.invocation.type !== 'schedule' ||
      delivery.invocation.trigger.name !== 'jobradar-backup'
    ) {
      return new Response(null, { status: 403 });
    }

    const token = process.env.JOBRADAR_DISPATCH_TOKEN;
    if (!token) return new Response(null, { status: 503 });
    try {
      const result = await fetch(dispatchUrl, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
        headers: {
          'User-Agent': 'JobRadar-Timer',
          Accept: 'application/vnd.github+json',
          Authorization: 'Bearer ' + token,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ref: 'main' }),
      });
      // Do not log request or response content, including GitHub error bodies.
      console.log('JobRadar workflow dispatch HTTP', result.status);
      return new Response(null, { status: result.ok ? 204 : 502 });
    } catch {
      return new Response(null, { status: 502 });
    }
  },
};
