import type { JobSource, Prisma, Source } from '../generated/prisma/client.js';
import type { SourceExecution } from '../internal-api/schemas/source-execution.schema.js';
import type { NotificationQueue } from './notification-queue.js';

/** Count checks, not HTTP retries. The first two unsuccessful checks are silent. */
const failureThreshold = 3;

const names: Record<JobSource, string> = {
  DJINNI: 'Djinni',
  DOU: 'DOU',
  WORK_UA: 'Work.ua',
  ROBOTA_UA: 'Robota.ua',
  JOBICO: 'Jobico',
  ASHBY_WEB3: 'Ashby Web3',
  LEVER_WEB3: 'Lever Web3',
  CAREERS: 'Company careers',
  WEB3_CAREER: 'Web3.career',
  FIND_WEB3: 'FindWeb3',
};

/** The caller holds the source row lock through both state and outbox writes. */
export type SourceState = Pick<
  Source,
  | 'id'
  | 'name'
  | 'isEnabled'
  | 'failureCount'
  | 'failureSince'
  | 'lastSuccessAt'
>;
type Observation =
  Pick<SourceExecution, 'status' | 'issues' | 'counts'> | { status: 'EXPIRED' };

const time = new Intl.DateTimeFormat('uk-UA', {
  timeZone: 'Europe/Kyiv',
  dateStyle: 'short',
  timeStyle: 'short',
});

/** Use only validated codes and counters. Provider messages can contain private URLs. */
function reason(check: Observation) {
  if (check.status === 'EXPIRED') return 'LEASE_EXPIRED';
  const issue = check.issues[0];
  return issue.code + (issue.httpStatus ? ' · HTTP ' + issue.httpStatus : '');
}

/** Emit one alert at the threshold and one on recovery, never on a replay. */
export async function recordSourceCheck(
  tx: Prisma.TransactionClient,
  source: SourceState,
  runId: string,
  now: Date,
  check: Observation,
  queue: Pick<NotificationQueue, 'targets'>,
) {
  const chat = queue.targets.find((t) => t.channel === 'TELEGRAM');
  if (!chat || !source.isEnabled) return false;
  const restored = check.status === 'SUCCESS';
  if (restored && !source.failureCount) return false;
  const count = source.failureCount + Number(!restored);
  const since = source.failureSince ?? now;
  await tx.source.update({
    where: { id: source.id },
    data: restored
      ? { failureCount: 0, failureSince: null }
      : { failureCount: count, failureSince: since },
  });
  if (restored ? count < failureThreshold : count !== failureThreshold)
    return false;

  const name = names[source.name];
  const subject = restored
    ? '✅ ' + name + ' — збір відновлено'
    : check.status === 'PARTIAL'
      ? '⚠️ ' + name + ' — неповний збір'
      : '🔴 ' + name + ' — збій збору';
  const body = [
    subject,
    'Невдалих або неповних зборів поспіль: ' + count,
    'Початок збою: ' + time.format(since) + ' (Київ)',
    restored
      ? 'Відновлено: ' +
        time.format(now) +
        ' (Київ) · Оброблено вакансій: ' +
        check.counts.normalized
      : 'Причина: ' + reason(check),
    check.status === 'PARTIAL' &&
      'Оброблено: ' +
        check.counts.normalized +
        ' · Відхилено: ' +
        check.counts.rejected,
    !restored &&
      source.lastSuccessAt &&
      'Останній успіх: ' + time.format(source.lastSuccessAt) + ' (Київ)',
  ]
    .filter(Boolean)
    .join('\n');

  await tx.notification.create({
    data: {
      sourceRunId: runId,
      recipient: chat.recipient,
      channel: 'TELEGRAM',
      subject,
      body,
    },
  });
  return true;
}
