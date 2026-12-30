import { z } from 'zod';
import type { Notification } from '../generated/prisma/client.js';
import type { Destination } from './notification-queue.js';

const emailReceipt = z.object({ id: z.string().min(1) });
const telegramReceipt = z.object({
  ok: z.literal(true),
  result: z.object({ message_id: z.number().int() }),
});
const floodControl = z.object({
  parameters: z.object({ retry_after: z.number().int().positive() }),
});

export type DeliveryResult =
  | { kind: 'sent' }
  | { kind: 'failed' | 'uncertain'; reason: string }
  | { kind: 'retry'; reason: string; delay: number };

/** A lost acknowledgement is safe to retry only for the idempotent email transport. */
function uncertain(target: Destination, detail: string): DeliveryResult {
  const reason = 'Delivery unconfirmed: ' + detail;
  return target.channel === 'EMAIL'
    ? { kind: 'retry', reason, delay: 0 }
    : { kind: 'uncertain', reason };
}

/** Make one bounded request. Keep tokens, raw network errors and provider bodies out of storage. */
export async function deliver(
  target: Destination,
  row: Pick<Notification, 'id' | 'body' | 'subject'>,
): Promise<DeliveryResult> {
  if (!row.body) return { kind: 'failed', reason: 'Missing message snapshot' };
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  let url: string;
  let payload;
  if (target.channel === 'EMAIL') {
    url = 'https://api.resend.com/emails';
    headers.Authorization = 'Bearer ' + target.key;
    headers['Idempotency-Key'] = 'jobradar/' + row.id;
    payload = {
      from: target.from,
      to: [target.recipient],
      subject: row.subject,
      text: row.body,
    };
  } else {
    url = 'https://api.telegram.org/bot' + target.token + '/sendMessage';
    payload = {
      chat_id: target.recipient,
      text: row.body,
      link_preview_options: { is_disabled: true },
    };
    if (row.body.length > 4096) {
      const link = row.body.slice(row.body.lastIndexOf('\n') + 1);
      payload.text = link;
    }
  }
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    const receipt: unknown = await response.json().catch(() => null);
    if (response.status === 429) {
      const seconds =
        floodControl.safeParse(receipt).data?.parameters.retry_after ??
        Number(response.headers.get('retry-after'));
      return {
        kind: 'retry',
        reason: 'Rate limited',
        delay:
          Number.isSafeInteger(seconds) && seconds > 0
            ? Math.min(86400, seconds) * 1000
            : 0,
      };
    }
    if (response.status >= 500 || response.status === 408)
      return uncertain(target, 'HTTP ' + response.status);
    if (!response.ok)
      return {
        kind: 'failed',
        reason: 'Provider rejected request (HTTP ' + response.status + ')',
      };
    const schema = target.channel === 'EMAIL' ? emailReceipt : telegramReceipt;
    return schema.safeParse(receipt).success
      ? { kind: 'sent' }
      : uncertain(target, 'invalid acknowledgement');
  } catch (error) {
    // Only failures known to precede a connection are safe to replay for Telegram.
    // Never persist URLs, chat identifiers, raw exception messages or provider bodies.
    const cause = error instanceof TypeError ? error.cause : null;
    const connection = z
      .object({
        code: z.enum([
          'ENOTFOUND',
          'EAI_AGAIN',
          'ECONNREFUSED',
          'ENETUNREACH',
          'EHOSTUNREACH',
          'UND_ERR_CONNECT_TIMEOUT',
        ]),
      })
      .safeParse(cause);
    if (connection.success)
      return {
        kind: 'retry',
        reason: 'Connection failed: ' + connection.data.code,
        delay: 0,
      };
    return uncertain(
      target,
      error instanceof Error && error.name === 'TimeoutError'
        ? 'request timeout'
        : 'network error',
    );
  }
}
