import { Injectable } from '@nestjs/common';
import { Seniority } from '../../enums/job.enums.js';

import { extractTitleSeniorityLevels } from './seniority-title.js';

import { extractDescriptionSeniorityCandidates } from './seniority-description.js';

import {
  resolveSeniority,
  type SeniorityExtractionResult,
} from './seniority-conflict.js';

/** Resolve the career levels supported by a vacancy title and description. */
@Injectable()
export class SeniorityExtractor {
  /** Retain the original evidence and disagreements alongside the selected levels. */
  extractDetailed(
    title: string,
    description: string,
  ): SeniorityExtractionResult {
    const titleLevels = extractTitleSeniorityLevels(title);

    const descriptionCandidates =
      extractDescriptionSeniorityCandidates(description);

    return resolveSeniority(titleLevels, descriptionCandidates);
  }

  /** Return a copy of the resolved levels in career order. */
  extractLevels(title: string, description: string): Seniority[] {
    const result = this.extractDetailed(title, description);

    return [...result.levels];
  }

  /** Select the highest supported level for storage in the single seniority field. */
  extract(title: string, description: string): Seniority {
    return this.extractDetailed(title, description).seniority;
  }
}
