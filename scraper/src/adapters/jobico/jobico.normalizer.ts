import { Injectable } from '@nestjs/common';
import { JobSource } from '../../common/enums/job.enums.js';
import { ListingNormalizer } from '../listing.normalizer.js';
import type { JobicoRawJob } from './jobico.schema.js';

/** Bind validated XML entries to the Jobico source. */
@Injectable()
export class JobicoNormalizer extends ListingNormalizer {
  /** Apply the shared text extractors to a parsed feed entry. */
  normalize(job: JobicoRawJob) {
    return this.normalizeListing(JobSource.JOBICO, job);
  }
}
