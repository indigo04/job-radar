import type { INestApplicationContext, Logger } from '@nestjs/common';

import { AdapterRegistryService } from '../adapters/adapter-registry.service.js';

import { JobSource } from '../common/enums/job.enums.js';

import type { JobSourceAdapter } from '../common/interfaces/job-source-adapter.interface.js';

import type { DiagnosticSource } from './diagnostic-sources.js';

/** Common execution contract for live capture and offline replay. */
export interface DiagnosticsRunner {
  /** Process a single adapter using its native record type. */
  run<TRawJob>(adapter: JobSourceAdapter<TRawJob>): Promise<void>;
}

const DIAGNOSTIC_SOURCE_MAP: Record<DiagnosticSource, JobSource> = {
  djinni: JobSource.DJINNI,
  dou: JobSource.DOU,
  jobico: JobSource.JOBICO,
  robota_ua: JobSource.ROBOTA_UA,
  ashby_web3: JobSource.ASHBY_WEB3,
  lever_web3: JobSource.LEVER_WEB3,
  careers: JobSource.CAREERS,
  web3_career: JobSource.WEB3_CAREER,
  find_web3: JobSource.FIND_WEB3,
};

/** Attempt every selected source and report whether all runs succeeded. */
export async function runSelectedDiagnostics(
  app: INestApplicationContext,
  sources: readonly DiagnosticSource[],
  diagnostics: DiagnosticsRunner,
  logger: Logger,
): Promise<boolean> {
  const registry = app.get(AdapterRegistryService);

  let hasFailures = false;

  for (const source of sources) {
    try {
      await registry.withAdapter(DIAGNOSTIC_SOURCE_MAP[source], (adapter) =>
        diagnostics.run(adapter),
      );
    } catch (error) {
      hasFailures = true;

      logger.error(
        `${source.toUpperCase()} diagnostics failed`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  return !hasFailures;
}
