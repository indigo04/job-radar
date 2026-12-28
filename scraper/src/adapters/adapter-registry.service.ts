import { Web3CareerAdapter, FindWeb3Adapter } from './web3/boards.adapter.js';
import { CareersAdapter } from './careers/careers.adapter.js';
import { AshbyWeb3Adapter, LeverWeb3Adapter } from './web3/web3.adapter.js';
import { RobotaAdapter } from './robota/robota.adapter.js';
import { Injectable } from '@nestjs/common';

import { JobSource } from '../common/enums/job.enums.js';

import type { JobSourceAdapter } from '../common/interfaces/job-source-adapter.interface.js';

import { DjinniAdapter } from './djinni/djinni.adapter.js';
import { DouAdapter } from './dou/dou.adapter.js';
import { JobicoAdapter } from './jobico/jobico.adapter.js';

/**
 * Operate on any registered adapter while keeping its raw record type local to the
 * callback.
 */
export type AdapterVisitor<TResult> = <TRawJob>(
  adapter: JobSourceAdapter<TRawJob>,
) => TResult;

/** Type-safe dispatch entry for a single job provider. */
interface AdapterRegistration {
  /** Pass the concrete adapter to a visitor and return its result unchanged. */
  visit<TResult>(visitor: AdapterVisitor<TResult>): TResult;
}

/** Resolve installed providers independently of runtime enablement. */
@Injectable()
export class AdapterRegistryService {
  private readonly registrations = new Map<JobSource, AdapterRegistration>();

  constructor(
    djinniAdapter: DjinniAdapter,
    douAdapter: DouAdapter,
    jobicoAdapter: JobicoAdapter,
    robotaAdapter: RobotaAdapter,
    ashby: AshbyWeb3Adapter,
    lever: LeverWeb3Adapter,
    careers: CareersAdapter,
    web3: Web3CareerAdapter,
    find: FindWeb3Adapter,
  ) {
    this.register(djinniAdapter);
    this.register(douAdapter);
    this.register(jobicoAdapter);
    this.register(robotaAdapter);
    this.register(ashby);
    this.register(lever);
    this.register(careers);
    this.register(web3);
    this.register(find);
  }

  /** Store one dispatch entry per source and reject conflicting registrations. */
  private register<TRawJob>(adapter: JobSourceAdapter<TRawJob>): void {
    if (this.registrations.has(adapter.source)) {
      throw new Error(`Duplicate adapter registration: ${adapter.source}`);
    }

    this.registrations.set(adapter.source, {
      visit<TResult>(visitor: AdapterVisitor<TResult>): TResult {
        return visitor(adapter);
      },
    });
  }

  /** List registered sources in registration order. */
  getSources(): JobSource[] {
    return [...this.registrations.keys()];
  }

  /** Check whether an implementation exists for a source, regardless of configuration. */
  has(source: JobSource): boolean {
    return this.registrations.has(source);
  }

  /** Dispatch through the requested provider or reject an unregistered source. */
  withAdapter<TResult>(
    source: JobSource,
    visitor: AdapterVisitor<TResult>,
  ): TResult {
    const registration = this.registrations.get(source);

    if (registration === undefined) {
      throw new Error(`Adapter is not registered for source: ${source}`);
    }

    return registration.visit(visitor);
  }
}
