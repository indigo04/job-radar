import { randomBytes, randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type { BackendApiClientService } from '../backend-api/backend-api-client.service.js';
import { BackendApiError } from '../backend-api/backend-api.errors.js';
import { JOBICO_CONFIG } from '../adapters/jobico/jobico.config.js';
import { JobSource } from '../common/enums/job.enums.js';
import type {
  CompletableSourceExecution,
  LeaseAcquisitionResult,
  SourcesResponse,
} from '../types/backend-api.types.js';
import type { ScrapeTrigger } from '../types/scrape-options.js';
import type { SourceSkipReason } from '../types/source-execution-result.js';
import { failedExecution } from './scrape-execution-error.js';

type Collect = (
  recentExternalIds?: readonly string[],
) => Promise<CompletableSourceExecution>;

/** Share the registry until a scheduled collection could have made its snapshot stale. */
export class BackendScrapeRun {
  private readonly logger = new Logger(BackendScrapeRun.name);
  private registry?: Promise<SourcesResponse>;

  constructor(
    private readonly client: BackendApiClientService,
    private readonly trigger: ScrapeTrigger,
    private readonly minimumAgeMinutes?: number,
  ) {}

  /** Acquire before fetching and report success only after a matching receipt. */
  async execute(
    source: JobSource,
    collect: Collect,
  ): Promise<CompletableSourceExecution | SourceSkipReason> {
    this.registry ??= this.client.getSources();
    const { sources } = await this.registry;
    const provider = sources.find((item) => item.name === source);
    if (!provider) return 'NOT_REGISTERED';
    if (!provider.isEnabled) return 'DISABLED';

    if (this.minimumAgeMinutes !== undefined) {
      const now = Date.now();
      // Both hosts share one freshness window for the daily Jobico XML snapshot.
      const minimum =
        source === JobSource.JOBICO
          ? Math.max(
              this.minimumAgeMinutes,
              JOBICO_CONFIG.suggestedIntervalMinutes,
            )
          : this.minimumAgeMinutes;
      if (
        provider.lastSuccessAt &&
        now - Date.parse(provider.lastSuccessAt) < minimum * 60_000
      ) {
        return 'FRESH';
      }
      // Sleep, a delayed runner or a failed fetch must not trigger an immediate retry.
      if (
        provider.lastAttemptAt &&
        (!provider.lastSuccessAt ||
          Date.parse(provider.lastAttemptAt) >
            Date.parse(provider.lastSuccessAt)) &&
        now - Date.parse(provider.lastAttemptAt) < 15 * 60_000
      ) {
        return 'RECENT_ATTEMPT';
      }
      // The next source may have completed on another host during this fetch.
      this.registry = undefined;
    }

    const requestId = randomUUID();
    const leaseToken = randomBytes(32).toString('hex');
    let lease: LeaseAcquisitionResult;
    try {
      lease = await this.client.acquire({
        source,
        trigger: this.trigger,
        requestId,
        leaseToken,
      });
    } catch (error) {
      // Another process or an operator can change availability after discovery.
      if (error instanceof BackendApiError && error.failure.kind === 'HTTP') {
        switch (error.failure.code) {
          case 'SOURCE_ALREADY_RUNNING':
            return 'OVERLAPPING_RUN';
          case 'SOURCE_DISABLED':
            return 'DISABLED';
          case 'SOURCE_NOT_FOUND':
            return 'NOT_REGISTERED';
        }
      }
      throw error;
    }

    let result = await this.collectWithHeartbeat(lease, leaseToken, collect);
    const { runId } = lease;
    let receipt;
    try {
      receipt = await this.client.complete(runId, { leaseToken, result });
    } catch (error) {
      // Only local rejections guarantee the original body never reached the server.
      // Release that lease with a bounded failure. Never replace an uncertain write.
      if (
        !(error instanceof BackendApiError) ||
        (error.failure.kind !== 'INVALID_REQUEST' &&
          error.failure.kind !== 'PAYLOAD_TOO_LARGE')
      ) {
        throw error;
      }
      result = failedExecution(source, result, error);
      receipt = await this.client.complete(runId, { leaseToken, result });
    }
    if (receipt.requestId !== requestId) {
      throw new BackendApiError({ kind: 'INVALID_RESPONSE' });
    }
    this.logger.log({
      event: 'scrape.source.committed',
      source,
      runId,
      replayed: receipt.replayed,
      persistence: receipt.persistence,
    });
    return result;
  }

  /**
   * Renew serially at the server's cadence. Drain a pending renewal before
   * completion and withhold the result if ownership could not be confirmed.
   */
  private async collectWithHeartbeat(
    lease: LeaseAcquisitionResult,
    leaseToken: string,
    collect: Collect,
  ): Promise<CompletableSourceExecution> {
    let stopped = false;
    let pending: Promise<void> | undefined;
    let failure: { error: unknown } | undefined;

    const renew = (): void => {
      pending = this.client.heartbeat(lease.runId, { leaseToken }).then(
        ({ heartbeatIntervalSeconds }) => {
          if (!stopped)
            timer = setTimeout(renew, heartbeatIntervalSeconds * 1000);
        },
        (error: unknown) => {
          failure = { error };
        },
      );
    };

    let timer = setTimeout(renew, lease.heartbeatIntervalSeconds * 1000);
    let result;
    try {
      result = await collect(lease.recentExternalIds);
    } finally {
      stopped = true;
      clearTimeout(timer);
      await pending;
    }
    if (failure) throw failure.error;
    return result;
  }
}
